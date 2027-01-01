"""Where this folder's API and web app run: from the environment, else the ports in the .env of this folder."""

import os
import re
from pathlib import Path

OWN = Path(__file__).resolve().parents[2] / ".env"


def port(name: str, normal: int) -> str:
    said = (
        re.findall(rf"^\s*{name}\s*=\s*(\d+)\s*$", OWN.read_text(encoding="utf-8"), re.MULTILINE)
        if OWN.exists()
        else []
    )
    return os.environ.get(name) or (said[-1] if said else str(normal))


API_URL = (
    os.environ.get("RECALL_API_URL") or "http://localhost:" + port("RECALL_API_PORT", 25080)
).rstrip("/")
WEB_ORIGIN = os.environ.get("RECALL_WEB_ORIGIN") or "http://localhost:" + port(
    "RECALL_WEB_PORT", 25173
)
