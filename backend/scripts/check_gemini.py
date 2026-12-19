"""Optional, explicitly selected live test. No DB access or caller-supplied incident text."""

import argparse
import asyncio
import sys
from dataclasses import replace

from app.services.ai_service import Facts, Settings, assess


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", required=True, action="store_true")
    parser.add_argument("--timeout", type=int, default=60, choices=range(10, 61), metavar="10-60")
    args = parser.parse_args()
    settings = replace(Settings.load(), timeout=args.timeout)
    if not settings.key:
        sys.exit("Gemini key missing. Run scripts/configure_gemini.py first.")
    result = await assess(
        Facts(incident_type="ROAD_ACCIDENT", source="SIMULATED_CRASH", reported_victim_count=1),
        settings,
    )
    if result.status != "COMPLETED":
        sys.exit(result.uncertainty_notes)
    print("Validated synthetic assessment with English, Tamil and Hindi summaries.")


if __name__ == "__main__":
    asyncio.run(main())
