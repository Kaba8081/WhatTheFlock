"""Main entrypoint for the 'WhatTheFlock' api."""

import logging

from fastapi import FastAPI

# before the api import, which loads the model and logs it
logging.basicConfig(level=logging.INFO, format="%(levelname)s:     %(name)s %(message)s")

from sheep_server.api import health, rounds, ws  # noqa: E402

app = FastAPI(title="Sheep Game Server")
app.include_router(health.router)
app.include_router(rounds.router)
app.include_router(ws.router)
