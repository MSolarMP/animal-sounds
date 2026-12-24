"""Downloads the BirdNET models. Vercel runs this while building; run it once before starting the server."""

import hashlib
import urllib.request
from pathlib import Path

FOLDER = Path(__file__).parent / "birdnet_files"
# The half precision versions: half the size, and they still compute in full precision.
MODELS = {
    "acoustic.onnx": (
        "https://zenodo.org/records/24362980/files/BirdNET+_V3.0_Global_12K_FP16.onnx",
        "ae9c42ae50e39f4d70fb1e5a90549456f8357a183450b60afb88d3f1061f8928",
    ),
    "places.onnx": (
        "https://github.com/birdnet-team/geomodel/releases/download/v4.0/BirdNET+_Geomodel_V4.0_Global_17K_FP16.onnx",
        "ba77c7e49da88e8aa9874edd9e414e10917e250073b1870d989fa50969be5496",
    ),
}


def fetch(name: str, url: str, sha256: str) -> None:
    path = FOLDER / name
    if path.exists():
        return
    print(f"Downloading {name}", flush=True)
    digest = hashlib.sha256()
    part = path.with_suffix(".part")
    request = urllib.request.Request(url, headers={"User-Agent": "animal-sounds"})
    with urllib.request.urlopen(request, timeout=60) as response, part.open("wb") as file:
        while chunk := response.read(1 << 20):
            digest.update(chunk)
            file.write(chunk)
    if digest.hexdigest() != sha256:
        part.unlink()
        raise SystemExit(f"{name} is damaged or has changed. Try again.")
    part.replace(path)


if __name__ == "__main__":
    for name, (url, sha256) in MODELS.items():
        fetch(name, url, sha256)
