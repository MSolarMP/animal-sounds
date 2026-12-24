"""The recognition server. Start it with: python main.py

Installed apps can't be updated at once, so within /v1 fields and endpoints may be added but never
changed or removed. Anything else needs a /v2 next to it.
"""

import asyncio
import base64
import io
import re
import uuid
from contextlib import asynccontextmanager

import httpx
import numpy as np
import soundfile
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from audio import resample
from isolate import isolate_call
from species import SpeciesDirectory

MAX_BYTES = 6_000_000  # 30 s of 48 kHz stereo
MIN_SECONDS = 1
MAX_SECONDS = 30
USER_AGENT = "animal-sounds/1.0"

# The kinds of animal the app offers, in order. The ids match the rankings in /identify.
ANIMAL_TYPES = [
    {"id": "any", "label": "Any animal"},
    {"id": "bird", "label": "Bird"},
    {"id": "mammal", "label": "Mammal"},
    {"id": "amphibian", "label": "Frog or toad"},
    {"id": "insect", "label": "Insect"},
    {"id": "reptile", "label": "Reptile"},
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    from recognizer import Recognizer  # Slow to import, and the tests don't need it.

    app.state.recognizer = await asyncio.to_thread(Recognizer)
    async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}, timeout=10, follow_redirects=True) as client:
        app.state.species = SpeciesDirectory(client)
        yield


app = FastAPI(title="Animal Sounds", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
v1 = APIRouter(prefix="/v1")


async def read_audio(request: Request) -> tuple[np.ndarray, int]:
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BYTES:
            raise HTTPException(413, "That recording is too long.")
    try:
        audio, sample_rate = soundfile.read(io.BytesIO(bytes(body)), dtype="float32", always_2d=True)
    except soundfile.LibsndfileError:
        raise HTTPException(400, "That recording couldn't be read.") from None
    seconds = len(audio) / sample_rate
    if seconds < MIN_SECONDS:
        raise HTTPException(400, "That recording is too short. Try again for a few seconds longer.")
    if seconds > MAX_SECONDS:
        raise HTTPException(413, "That recording is too long.")
    return audio.mean(axis=1), int(sample_rate)


def to_mp3(audio: np.ndarray, sample_rate: int) -> bytes:
    if sample_rate > 48_000:  # The most that MP3 allows.
        audio, sample_rate = resample(audio, round(len(audio) / sample_rate * 48_000)), 48_000
    file = io.BytesIO()
    soundfile.write(file, audio, sample_rate, format="MP3")
    return file.getvalue()


def cache_for(hours: int) -> str:
    """Lets the host's network answer repeated requests without starting the server."""
    return f"public, max-age=3600, s-maxage={hours * 3600}"


@app.get("/health")
def health():
    return {"status": "ok"}


@v1.get("/ready")
def ready():
    """Called when the user starts to listen, which wakes a sleeping server before it is needed."""
    return {"status": "ok"}


@v1.get("/animal-types")
def animal_types(response: Response):
    response.headers["Cache-Control"] = cache_for(hours=1)
    return ANIMAL_TYPES


@v1.post("/identify")
async def identify(
    request: Request,
    lat: float | None = Query(None, ge=-90, le=90),
    lon: float | None = Query(None, ge=-180, le=180),
):
    audio, sample_rate = await read_audio(request)
    position = (lat, lon) if lat is not None and lon is not None else None
    recognizer = request.app.state.recognizer
    found = await asyncio.to_thread(recognizer.identify, audio, sample_rate, position)

    async def common_name(name: str) -> str:
        return recognizer.common_names.get(name) or await request.app.state.species.common_name(name) or name

    detections = [d for ranking in found.rankings.values() for d in ranking.detections]
    species = list({d.scientific_name for d in detections})
    names = dict(zip(species, await asyncio.gather(*map(common_name, species))))

    calls = {}
    for start, end in {(d.start, d.end) for d in detections}:
        call = await asyncio.to_thread(isolate_call, audio, sample_rate, start, end)
        calls[str(round(start * 1000))] = base64.b64encode(to_mp3(call, sample_rate)).decode()

    return {
        "id": uuid.uuid4().hex,
        "modelVersion": recognizer.version,
        "results": {
            group: {
                "confidence": ranking.confidence,
                "matches": [
                    {
                        "scientificName": d.scientific_name,
                        "commonName": names[d.scientific_name],
                        "expectedHere": d.expected_here,
                        "call": str(round(d.start * 1000)),
                    }
                    for d in ranking.detections
                ],
            }
            for group, ranking in found.rankings.items()
        },
        "otherSounds": found.other_sounds,
        "calls": calls,  # MP3 files. Nothing is kept here, so the app stores them.
    }


@v1.get("/species/{name}")
async def species(name: str, request: Request, response: Response):
    if not re.fullmatch(r"[A-Z][a-z-]+( [a-z-]+){1,2}", name):
        raise HTTPException(404, "Unknown species.")
    try:
        info = await request.app.state.species.info(name)
    except httpx.HTTPError:
        raise HTTPException(502, "Species information isn't available right now.") from None
    if info is None:
        raise HTTPException(404, "No information found for this species.")
    response.headers["Cache-Control"] = cache_for(hours=24 * 7)
    return info


app.include_router(v1)


if __name__ == "__main__":
    import uvicorn

    # 0.0.0.0 lets a phone on the same Wi-Fi connect.
    uvicorn.run(app, host="0.0.0.0", port=8000)
