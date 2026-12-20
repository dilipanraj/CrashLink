"""Optional browser tests against a real loopback API and disposable PostgreSQL."""

import os
import socket
import subprocess
import time
from pathlib import Path
from threading import Thread
from urllib.request import urlopen

import pytest
import uvicorn
from dotenv import dotenv_values
from fastapi import HTTPException, Request, Response
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.main import create_app
from app.services.ai_service import Settings as AISettings
from test_incident_location_upgrade import (
    IDENTITIES,
    NEW,
    engine,  # noqa: F401 - disposable PostgreSQL fixture
    migrate,
    seeded,  # noqa: F401 - seeded database fixture
)
from test_phase6c import AUDIENCE, ISSUER, SIGNING_FIXTURE, token


def listen():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    return sock


def wait_until_ready(url):
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        try:
            with urlopen(url, timeout=1) as response:
                if response.status == 200:
                    return
        except OSError:
            time.sleep(0.1)
    raise RuntimeError("Local integration server did not start")


def install_auth_fixture(app):
    @app.post("/auth/v1/token")
    async def sign_in(request: Request):
        body = await request.json()
        email = body.get("email")
        if body.get("password") != "local-browser-fixture" or email not in IDENTITIES:
            raise HTTPException(400, "Invalid synthetic login")
        user_id = IDENTITIES[email]
        return {
            "access_token": token(user_id, expires=900),
            "token_type": "bearer",
            "expires_in": 900,
            "refresh_token": "local-test-session",
            "user": {
                "id": str(user_id),
                "email": email,
                "aud": AUDIENCE,
                "role": AUDIENCE,
                "app_metadata": {},
                "user_metadata": {},
            },
        }

    @app.post("/auth/v1/logout")
    async def logout():
        return Response(status_code=204)


@pytest.mark.parametrize("scenario", ["workflow", "maps", "cutover"])
def test_browser_end_to_end(seeded, monkeypatch, tmp_path, scenario):  # noqa: F811
    playwright = os.getenv("CRASHLINK_PLAYWRIGHT_MODULE")
    if not playwright:
        pytest.skip(
            "Playwright path and Chrome required for optional browser integration"
        )
    local_maps_env = os.getenv("CRASHLINK_MAPS_ENV_FILE")
    maps_key = (
        dotenv_values(local_maps_env, interpolate=False).get("VITE_GOOGLE_MAPS_API_KEY")
        if local_maps_env
        else ""
    )
    if scenario == "maps" and not maps_key:
        pytest.skip("An existing restricted Maps key is required for the live map test")
    if scenario != "maps":
        maps_key = ""
    migrate(seeded, NEW)
    runtime = create_engine(
        seeded.url, connect_args={"options": "-c role=crashlink_runtime"}
    )
    sessions = sessionmaker(runtime, expire_on_commit=False, autoflush=False)
    with runtime.connect() as conn:
        assert conn.scalar(text("SELECT current_user")) == "crashlink_runtime"
    monkeypatch.setattr("app.database.SessionLocal", sessions)
    monkeypatch.setattr("app.services.ai_service.Settings.load", lambda: AISettings())
    monkeypatch.setattr("app.main._database_ready", lambda _: True)
    with seeded.connect() as conn:
        assert conn.scalar(text("SELECT count(*) FROM public.incidents")) == 150

    with listen() as api_socket, listen() as vite_socket:
        api_port = api_socket.getsockname()[1]
        vite_port = vite_socket.getsockname()[1]
        vite_socket.close()
        api_url = f"http://127.0.0.1:{api_port}"
        frontend_url = f"http://127.0.0.1:{vite_port}"
        config = Settings(
            _env_file=None,
            supabase_jwt_issuer=ISSUER,
            supabase_jwt_audience=AUDIENCE,
            supabase_jwt_secret=SIGNING_FIXTURE,
            allow_unknown_incident_location=scenario != "cutover",
            rate_limit_default="1000/minute",
            frontend_url=frontend_url,
        )
        app = create_app(config)
        install_auth_fixture(app)
        server = uvicorn.Server(
            uvicorn.Config(app, log_level="error", access_log=False)
        )
        api_socket.listen()
        thread = Thread(
            target=server.run, kwargs={"sockets": [api_socket]}, daemon=True
        )
        thread.start()
        frontend = Path(__file__).resolve().parents[2] / "frontend"
        env = {
            "PATH": os.environ["PATH"],
            "VITE_API_BASE_URL": api_url + "/api/v1",
            "VITE_WS_URL": f"ws://127.0.0.1:{api_port}/ws/incidents",
            "VITE_SUPABASE_URL": api_url,
            "VITE_SUPABASE_ANON_KEY": "local-synthetic-anon-fixture",
            "VITE_DEMO_MODE": "true",
            "VITE_UI_PREVIEW": "false",
            "VITE_INCIDENT_LOCATION_V2": "false" if scenario == "cutover" else "true",
            "VITE_GOOGLE_MAPS_API_KEY": maps_key or "",
        }
        try:
            with (tmp_path / "vite.log").open("w") as log:
                vite = subprocess.Popen(
                    [
                        "node",
                        "node_modules/vite/bin/vite.js",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        str(vite_port),
                        "--strictPort",
                        # The manual Phase 6F server may be using this checkout.
                        "--bypass-lock",
                    ],
                    cwd=frontend,
                    env=env,
                    stdout=log,
                    stderr=log,
                )
            try:
                wait_until_ready(frontend_url)
                result = subprocess.run(
                    ["node", str(frontend / "tests/phase6e-browser.mjs")],
                    env={
                        "PATH": os.environ["PATH"],
                        "PHASE6E_UI": frontend_url,
                        "PHASE6E_API": api_url,
                        "PHASE6E_MAPS": "1" if env["VITE_GOOGLE_MAPS_API_KEY"] else "",
                        "PHASE6E_PLAYWRIGHT": playwright,
                        "PHASE6E_SCENARIO": scenario,
                    },
                    capture_output=True,
                    text=True,
                    timeout=125,
                )
                print(result.stdout)
                assert result.returncode == 0, result.stderr
            finally:
                vite.terminate()
                vite.wait(timeout=10)
        finally:
            server.should_exit = True
            thread.join(timeout=10)
            runtime.dispose()
