"""Names the animals in a recording: BirdNET 3.0, a model per kind of animal, and where it was recorded."""

import datetime
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from birdnet_model import SAMPLE_RATE, SEGMENT_SECONDS, STEP_SECONDS, BirdNET
from type_models import MODELS, ROUTER, TypeModel, load_models, log_softmax, pool

MIN_HEARD = 0.001

# Tuned on 206 labelled recordings: birds, wild mammals, frogs, insects, pets and farm animals.
# Scores run from 0 to 1. Silence and noise stay at 0.1 or below.
MIN_SCORE = 0.12
MIN_SCORE_IN_GROUP = 0.05  # Lower, as the user has said that such an animal is there.
STRONG_SCORE = 0.7
LIKELY_SCORE = 0.35
CLEAR_LEAD = 1.0  # in logits
MAX_MATCHES = 4
MIN_SOUND_SCORE = 0.3

# The location only nudges the ranking: animals do turn up in unexpected places.
LOCATION_WEIGHT = 0.3
LOCATION_FLOOR = 0.01
UNKNOWN_LOCATION_SCORE = 0.03
# Low, because quiet or nocturnal animals are rarely reported even where they are common.
EXPECTED_HERE = 0.005

# With a model for the kind of animal, confidence is the measured chance of being right.
STRONG_CHANCE = 0.8
LIKELY_CHANCE = 0.55
MIN_CHANCE = 0.15
MIN_SHARE = 0.03  # of the probability, for the other suggestions
NOTHING_THERE = 0.9  # the router's probability that there is no animal at all
UNHEARD = -6.9  # BirdNET's score for a species it knows but didn't hear, in logits
# What a species gets from the side that doesn't know it. Mild, or only species both know could ever win.
UNKNOWN_TO_BIRDNET = -5.0
UNKNOWN_TO_MODEL = -6.0

ANY = "any"
GROUPS = ("bird", "mammal", "amphibian", "insect", "reptile")
HUMAN = "Homo sapiens"


@dataclass
class Detection:
    scientific_name: str
    score: float
    start: float
    end: float
    expected_here: bool | None


@dataclass
class Ranking:
    detections: list[Detection]
    confidence: str  # strong, likely, possible or none


@dataclass
class Recognition:
    rankings: dict[str, Ranking]  # for ANY and for each group
    other_sounds: list[str]


def load_groups() -> dict[str, str]:
    """Scientific name to group, from the iNaturalist taxonomy."""
    by_group = json.loads((Path(__file__).parent / "animal_groups.json").read_text(encoding="utf-8"))
    return {name: group for group, names in by_group.items() for name in names}


def model_version() -> str:
    """Changes with the models in use, so that a wrong answer can be traced to them."""
    digest = hashlib.sha256()
    for path in sorted(MODELS.glob("*.npz")):
        digest.update(path.name.encode() + path.read_bytes())
    return f"birdnet-3.0+{digest.hexdigest()[:8]}"


def geo_week(date: datetime.date) -> int:
    """The location model counts four weeks to a month, 48 to a year."""
    return (date.month - 1) * 4 + min((date.day - 1) // 7, 3) + 1


def logit(score: float) -> float:
    score = min(max(score, 1e-3), 1 - 1e-3)
    return float(np.log(score / (1 - score)))


def rank(candidates: list[tuple[float, Detection]], min_score: float) -> Ranking:
    """candidates: (score adjusted for the location, detection)."""
    ranked = sorted((c for c in candidates if c[1].score >= min_score), key=lambda c: -c[0])
    if not ranked:
        return Ranking([], "none")
    top = ranked[0][1].score
    clear = len(ranked) == 1 or ranked[0][0] - ranked[1][0] >= CLEAR_LEAD
    confidence = "possible"
    if clear and top >= STRONG_SCORE:
        confidence = "strong"
    elif clear and top >= LIKELY_SCORE:
        confidence = "likely"
    return Ranking([detection for _, detection in ranked[:MAX_MATCHES]], confidence)


def blend(group: str, heard: dict[str, float], groups: dict[str, str], model: TypeModel, pooled: np.ndarray) -> dict[str, float]:
    """Combines BirdNET's logits with the model for this kind of animal."""
    known = [name for name, g in groups.items() if g == group]
    if not model.mix:
        return {name: heard.get(name, UNHEARD) for name in known}
    own = model.scores(pooled)
    birdnet = {name: heard.get(name, UNHEARD) for name in known}
    return {
        name: (1 - model.mix) * birdnet.get(name, UNKNOWN_TO_BIRDNET) + model.mix * own.get(name, UNKNOWN_TO_MODEL)
        for name in birdnet.keys() | own.keys()
    }


def rank_by_chance(scores: dict[str, float], detections: dict[str, Detection], model: TypeModel) -> Ranking:
    ranked = sorted(scores, key=scores.get, reverse=True)[: MAX_MATCHES + 1]
    top = scores[ranked[0]]
    chance = model.chance(top, top - scores[ranked[1]] if len(ranked) > 1 else np.inf)
    if chance < MIN_CHANCE:
        return Ranking([], "none")
    confidence = "strong" if chance >= STRONG_CHANCE else "likely" if chance >= LIKELY_CHANCE else "possible"
    others = [name for name in ranked[1:MAX_MATCHES] if scores[name] - top >= np.log(MIN_SHARE)]
    return Ranking([detections[name] for name in [ranked[0], *others]], confidence)


def rank_with_models(
    heard: dict[str, tuple[float, float, float]],
    groups: dict[str, str],
    local_scores: dict[str, float] | None,
    models: dict[str, TypeModel],
    pooled: np.ndarray,
) -> dict[str, Ranking]:
    """heard: name to BirdNET's (score, start, end)."""
    router = models.get(ROUTER)
    kinds = router.scores(pooled) if router else {}
    nothing = kinds.get("none", -np.inf) > np.log(NOTHING_THERE)
    logits = {name: logit(score) for name, (score, _, _) in heard.items()}

    rankings, anywhere, detections = {}, {}, {}
    for group in GROUPS:
        if group not in models:
            continue
        scores = blend(group, logits, groups, models[group], pooled)
        # A species BirdNET missed is placed where it heard this kind of animal best.
        nearest = max(
            (heard[name] for name in heard if groups.get(name) == group), default=max(heard.values(), default=(0, 0, 3))
        )
        for name in scores:
            local = None if local_scores is None else local_scores.get(name)
            if local_scores is not None:
                scores[name] += location_bonus(local)
            score, start, end = heard.get(name, (0.0, *nearest[1:]))
            detections[name] = Detection(name, score, start, end, None if local is None else local >= EXPECTED_HERE)
        rankings[group] = Ranking([], "none") if nothing else rank_by_chance(scores, detections, models[group])
        if group in kinds:
            shares = log_softmax(np.array(list(scores.values())))
            anywhere |= {name: router.mix * kinds[group] + share for name, share in zip(scores, shares.tolist())}
    if router and all(group in models for group in GROUPS):
        rankings[ANY] = Ranking([], "none") if nothing else rank_by_chance(anywhere, detections, router)
    return rankings


def location_bonus(local: float | None) -> float:
    return LOCATION_WEIGHT * float(np.log(max(UNKNOWN_LOCATION_SCORE if local is None else local, LOCATION_FLOOR)))


def recognize(
    rows,
    groups: dict[str, str],
    local_scores: dict[str, float] | None,
    models: dict[str, TypeModel] | None = None,
    pooled: np.ndarray | None = None,
) -> Recognition:
    """rows: (label, score, start, end) for every segment, with labels like "Hirundo rustica_Barn Swallow"."""
    best: dict[str, tuple[float, float, float]] = {}
    for label, score, start, end in rows:
        if label not in best or score > best[label][0]:
            best[label] = (score, start, end)

    candidates: list[tuple[float, Detection]] = []
    sounds: list[tuple[float, str]] = []
    for label, (score, start, end) in best.items():
        name, common_name = label.split("_", 1)
        if name not in groups:
            sounds.append((score, "Human" if name == HUMAN else common_name))
            continue
        adjusted, expected = logit(score), None
        if local_scores is not None:
            local = local_scores.get(name)
            adjusted += location_bonus(local)
            expected = None if local is None else local >= EXPECTED_HERE
        candidates.append((adjusted, Detection(name, score, start, end, expected)))

    rankings = {ANY: rank(candidates, MIN_SCORE)}
    for group in GROUPS:
        rankings[group] = rank([c for c in candidates if groups[c[1].scientific_name] == group], MIN_SCORE_IN_GROUP)
    if models and pooled is not None:
        heard = {label.split("_", 1)[0]: found for label, found in best.items() if label.split("_", 1)[0] in groups}
        rankings |= rank_with_models(heard, groups, local_scores, models, pooled)
    return Recognition(rankings, [name for score, name in sorted(sounds, reverse=True)[:3] if score >= MIN_SOUND_SCORE])


class Recognizer:
    def __init__(self) -> None:
        self._groups = load_groups()
        self._models = load_models()
        self.version = model_version()
        self._birdnet = BirdNET()
        # Species without a common name repeat the scientific one, so those are looked up elsewhere.
        pairs = [label.split("_", 1) for label in self._birdnet.labels]
        self.common_names = {name: common for name, common in pairs if common != name}
        # The first run is slower. Do that before anyone is waiting.
        self._birdnet.listen(np.zeros(SAMPLE_RATE * 5, dtype=np.float32), SAMPLE_RATE)

    def identify(self, audio: np.ndarray, sample_rate: int, position: tuple[float, float] | None) -> Recognition:
        scores, embeddings = self._birdnet.listen(audio, sample_rate)
        best = scores.argmax(axis=0)
        rows = []
        for i in np.flatnonzero(scores.max(axis=0) >= MIN_HEARD):
            start = float(best[i]) * STEP_SECONDS
            rows.append((self._birdnet.labels[i], float(scores[best[i], i]), start, start + SEGMENT_SECONDS))
        local = self._birdnet.expected(*position, geo_week(datetime.date.today())) if position else None
        return recognize(rows, self._groups, local, self._models, pool(embeddings))
