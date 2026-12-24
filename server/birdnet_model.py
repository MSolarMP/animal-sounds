"""Runs BirdNET 3.0 and its location model with ONNX Runtime alone.

The birdnet package would do the same, but brings hundreds of megabytes and several processes.
Segments are cut and resampled as it does (MIT licence, https://github.com/birdnet-team/birdnet).
"""

import os
from pathlib import Path

import numpy as np
import onnxruntime

from audio import resample

FILES = Path(__file__).parent / "birdnet_files"
SAMPLE_RATE = 32_000
# Overlapping, so that no call is cut in half in every segment.
SEGMENT_SECONDS = 3.0
STEP_SECONDS = 1.5


def open_session(name: str) -> onnxruntime.InferenceSession:
    path = FILES / name
    if not path.exists():
        raise SystemExit("The BirdNET models are missing. Run: python fetch_models.py")
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = min(os.cpu_count() or 1, 4)  # More hardly helps.
    return onnxruntime.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def read_lines(name: str) -> list[str]:
    return (FILES / name).read_text(encoding="utf-8").splitlines()


def cut_segments(audio: np.ndarray, sample_rate: int) -> np.ndarray:
    length = round(SEGMENT_SECONDS * SAMPLE_RATE)
    size = round(SEGMENT_SECONDS * sample_rate)
    segments = []
    while (start := round(len(segments) * STEP_SECONDS * sample_rate)) < len(audio):
        segment = audio[start : start + size]
        wanted = length if len(segment) == size else round(len(segment) / sample_rate * SAMPLE_RATE)
        if wanted != len(segment):
            segment = resample(segment, wanted)
        segments.append(np.pad(segment, (0, length - len(segment))))
    return np.stack(segments).astype(np.float32)


class BirdNET:
    def __init__(self) -> None:
        self.labels = read_lines("labels.txt")  # "Hirundo rustica_Barn Swallow"
        self._place_names = read_lines("places_labels.txt")
        self._acoustic = open_session("acoustic.onnx")
        self._places = open_session("places.onnx")

    def listen(self, audio: np.ndarray, sample_rate: int) -> tuple[np.ndarray, np.ndarray]:
        """Scores and embeddings, with a row for every segment."""
        batch = cut_segments(audio, sample_rate)
        return tuple(self._acoustic.run(["predictions", "embeddings"], {"input": batch}))

    def expected(self, latitude: float, longitude: float, week: int) -> dict[str, float]:
        """How likely each species is at a place and time of year."""
        place = np.array([[latitude, longitude, week]], dtype=np.float32)
        return dict(zip(self._place_names, self._places.run(None, {"input": place})[0][0].tolist()))
