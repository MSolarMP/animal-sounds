"""One small model per kind of animal, and a router that tells the kinds apart.

They run on BirdNET's embeddings, so they cost almost nothing. The files in models/ are made by
training on iNaturalist recordings; a kind whose own model didn't beat BirdNET has a mix of 0,
which leaves it on BirdNET's scores alone.
"""

from dataclasses import dataclass
from pathlib import Path

import numpy as np

MODELS = Path(__file__).parent / "models"
ROUTER = "router"


def log_softmax(x: np.ndarray) -> np.ndarray:
    x = x - x.max()
    return x - np.log(np.exp(x).sum())


def pool(segments: np.ndarray) -> np.ndarray:
    """Sums up a recording: the mean and maximum of its segment embeddings."""
    return np.concatenate([segments.mean(axis=0), segments.max(axis=0)])


@dataclass
class TypeModel:
    classes: list[str]
    mix: float  # 0 is only BirdNET, 1 is only this model
    calibration: np.ndarray  # turns (top score, lead) into the chance of being right
    weights: dict[str, np.ndarray]

    @classmethod
    def load(cls, path: Path) -> "TypeModel":
        with np.load(path, allow_pickle=False) as file:
            data = {key: file[key] for key in file.files}
        weights = {key: value.astype(np.float32) for key, value in data.items() if key in ("mean", "std", "w1", "b1", "w2", "b2")}
        return cls([str(c) for c in data["classes"]], float(data["mix"]), data["calibration"], weights)

    def scores(self, pooled: np.ndarray) -> dict[str, float]:
        """Log probability per class, averaged over the networks trained with different seeds."""
        w = self.weights
        x = np.clip((pooled - w["mean"]) / w["std"], -8, 8)
        runs = [
            log_softmax(np.maximum(x @ w["w1"][i] + w["b1"][i], 0) @ w["w2"][i] + w["b2"][i]) for i in range(len(w["w1"]))
        ]
        return dict(zip(self.classes, np.mean(runs, axis=0).tolist()))

    def chance(self, top: float, lead: float) -> float:
        """How often a result like this one is right."""
        z = self.calibration @ np.array([1, top, min(lead, 5)])
        return float(1 / (1 + np.exp(-z)))


def load_models(folder: Path = MODELS) -> dict[str, TypeModel]:
    return {path.stem: TypeModel.load(path) for path in sorted(folder.glob("*.npz"))}
