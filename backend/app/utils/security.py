"""Supabase JWT verification.

The token establishes only the Auth identity (``sub``). Application role and
account status are deliberately resolved from PostgreSQL in dependencies.py.
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

from ..config import Settings, get_settings


ASYMMETRIC_ALGORITHMS = frozenset({"RS256", "RS384", "RS512", "ES256", "ES384", "ES512"})


class AuthenticationError(ValueError):
    """The bearer token could not be verified."""


class AuthConfigurationError(RuntimeError):
    """The server is missing the material needed to verify Supabase tokens."""


def _issuer(settings: Settings) -> str:
    issuer = settings.supabase_issuer
    if not issuer and settings.supabase_url:
        issuer = f"{settings.supabase_url.rstrip('/')}/auth/v1"
    if not issuer:
        raise AuthConfigurationError("Supabase issuer is not configured")
    return issuer.rstrip("/")


def _load_jwt_library() -> tuple[Any, Any]:
    try:
        import jwt
        from jwt import PyJWKClient
    except ImportError as exc:  # pragma: no cover - deployment dependency failure
        raise AuthConfigurationError("JWT verification dependency is unavailable") from exc
    return jwt, PyJWKClient


def verify_supabase_jwt(token: str, settings: Settings | None = None) -> dict[str, Any]:
    """Verify signature, issuer, audience, required claims, and expiry.

    HS256 is used only when an explicit JWT secret is configured. Otherwise the
    configured or derived Supabase JWKS endpoint is used for asymmetric keys.
    The returned claims are untrusted application data except for the verified
    ``sub`` identity; callers must load role and account state from PostgreSQL.
    """

    if not token or not token.strip():
        raise AuthenticationError("Missing bearer token")

    config = settings or get_settings()
    issuer = _issuer(config)
    audience = config.supabase_audience.strip()
    if not audience:
        raise AuthConfigurationError("Supabase audience is not configured")

    jwt, jwk_client_type = _load_jwt_library()
    try:
        header = jwt.get_unverified_header(token)
        algorithm = header.get("alg")
        if not isinstance(algorithm, str):
            raise AuthenticationError("Token algorithm is missing")

        secret = config.supabase_jwt_secret
        secret_value = secret.get_secret_value() if secret else ""
        endpoint = config.supabase_jwks_endpoint
        if algorithm == "HS256" and secret_value:
            key: Any = secret.get_secret_value()
            algorithms = ["HS256"]
        elif algorithm in ASYMMETRIC_ALGORITHMS and endpoint:
            client = jwk_client_type(endpoint, cache_jwk_set=True, lifespan=300, timeout=10)
            key = client.get_signing_key_from_jwt(token).key
            algorithms = [algorithm]
        elif not secret_value and not endpoint:
            raise AuthConfigurationError("Supabase JWT secret or JWKS URL is not configured")
        else:
            raise AuthenticationError("Unsupported token algorithm")

        claims = jwt.decode(
            token,
            key=key,
            algorithms=algorithms,
            audience=audience,
            issuer=issuer,
            options={
                "require": ["exp", "iss", "sub", "aud"],
                "verify_signature": True,
                "verify_exp": True,
                "verify_iss": True,
                "verify_aud": True,
            },
        )
    except AuthConfigurationError:
        raise
    except Exception as exc:
        # Do not expose whether signature, expiry, issuer, or audience failed.
        raise AuthenticationError("Invalid bearer token") from exc

    subject = claims.get("sub")
    try:
        claims["sub"] = str(UUID(str(subject)))
    except (TypeError, ValueError, AttributeError) as exc:
        raise AuthenticationError("Invalid bearer subject") from exc
    return dict(claims)

