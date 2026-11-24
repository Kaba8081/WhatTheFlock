"""Main entrypoint for the 'WhatTheFlock' api."""

from fastapi import FastAPI

from sheep_server.api import health, rounds, ws

app = FastAPI(title="Sheep Game Server")
app.include_router(health.router)
app.include_router(rounds.router)
app.include_router(ws.router)
