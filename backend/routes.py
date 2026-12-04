"""Crew-authenticated HTTP endpoints for one board on this Gateway."""

import asyncio
from dataclasses import dataclass
import json
from pathlib import Path
import re
import shutil
import subprocess
from typing import Any, Callable

from aiohttp import web
from kiro_crew.shared_crew.contracts import PrincipalKind, Provenance
from kiro_crew.shared_crew.identity import viewer_principal


_WORKER = Path(__file__).resolve().parent.parent / "src" / "server" / "worker.ts"
_COMMAND_ID = re.compile(r"[0-9a-f]{32}")
_MAX_BODY_BYTES = 8_192
_VERIFIED_TRANSPORTS = {
    Provenance.LOCAL_OPERATOR,
    Provenance.KIRO_RELAY,
    Provenance.SSM_INVITE,
    Provenance.TAILSCALE_LISTENER,
    Provenance.TAILSCALE_SERVE,
}
_NO_CACHE = {"Cache-Control": "no-store"}


@dataclass
class Route:
    method: str
    path: str
    handler: Callable


def register_routes(_ctx):
    return [Route("GET", "/board", board), Route("POST", "/board", board)]


async def board(request: web.Request, ctx: Any) -> web.Response:
    principal = viewer_principal(request)
    if principal.kind != PrincipalKind.HUMAN or principal.provenance not in _VERIFIED_TRANSPORTS:
        return web.json_response({"error": "Open the board as a signed-in Crew member."}, status=403, headers=_NO_CACHE)

    # Only a Crew-authenticated request names the person. The browser submits an action.
    payload = {"person": {"id": principal.id, "displayName": principal.display.name or "Crew member"}}
    if request.method == "POST":
        if request.content_type != "application/json":
            return web.json_response({"error": "Send the board action as JSON."}, status=415, headers=_NO_CACHE)
        body = bytearray()
        async for chunk in request.content.iter_chunked(_MAX_BODY_BYTES):
            body.extend(chunk)
            if len(body) > _MAX_BODY_BYTES:
                return web.json_response({"error": "This board action is too large."}, status=413, headers=_NO_CACHE)
        try:
            write = json.loads(body)
        except (ValueError, UnicodeDecodeError):
            write = None
        command_id = write.get("id") if isinstance(write, dict) else None
        if not isinstance(command_id, str) or _COMMAND_ID.fullmatch(command_id) is None:
            return web.json_response({"error": "Invalid board action."}, status=400, headers=_NO_CACHE)
        payload["write"] = {"id": command_id, "command": write.get("command")}

    node = shutil.which("node")
    if node is None:
        return web.json_response({"error": "The Crew Gateway needs Node.js 22.18 or later on PATH."}, status=503, headers=_NO_CACHE)
    database = ctx.data_dir / "board" / "switchboard.sqlite3"
    try:
        database.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        result = await asyncio.to_thread(
            subprocess.run,
            [node, str(_WORKER), str(database)],
            input=json.dumps(payload),
            encoding="utf-8",
            capture_output=True,
            timeout=8,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            check=True,
        )
        return web.json_response(json.loads(result.stdout), headers=_NO_CACHE)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        # Avoid logging the action payload or member names from the board.
        ctx.logger.warning("Switchboard storage request failed (%s)", type(error).__name__)
        return web.json_response({"error": "The board is unavailable. Check the Gateway and try again."}, status=503, headers=_NO_CACHE)
