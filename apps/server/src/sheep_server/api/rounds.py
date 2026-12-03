"""`POST /rounds`: stores a finished live round as a `RoundUpload` file."""

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from sheep_protocol import (
    INPUT_STRIDE,
    STATE_STRIDE,
    ProtocolError,
    RoundUpload,
    decode_any,
)

from sheep_server import settings
from sheep_server.game.uploads import (
    UploadConflict,
    UploadInvalid,
    played_rounds,
    store,
)

router = APIRouter()

OVERHEAD = 64 * 1024  # room for the other fields and the guesses


def max_body() -> int:
    floats = settings.N_SHEEP * STATE_STRIDE + INPUT_STRIDE
    return settings.MAX_TICKS * floats * 4 + OVERHEAD


async def read_body(request: Request) -> bytes:
    """
    The whole body, read before any answer: an early answer resets the connection,
    and a proxy then shows its own 502 instead of our status.
    """
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > max_body():
            raise HTTPException(413, "round too large")
    return bytes(body)


@router.post("/rounds")
async def upload_round(request: Request, response: Response) -> dict[str, str]:
    """201 if stored, 200 if this exact round was already stored."""
    raw = await read_body(request)
    if request.headers.get("content-type") != "application/msgpack":
        raise HTTPException(415, "expected application/msgpack")
    try:
        msg = decode_any(raw)
    except ProtocolError as e:
        raise HTTPException(400, "not a valid round_upload") from e
    if not isinstance(msg, RoundUpload):
        raise HTTPException(400, f"expected round_upload, got {msg.type}")

    try:
        played_rounds.check(msg)
        created = await run_in_threadpool(store, msg, raw, settings.UPLOAD_DIR)
    except UploadInvalid as e:
        raise HTTPException(422, str(e)) from e
    except UploadConflict as e:
        raise HTTPException(409, str(e)) from e
    response.status_code = 201 if created else 200
    return {"status": "stored" if created else "already stored"}
