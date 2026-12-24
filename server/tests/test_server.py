import base64
import io
import sys
from pathlib import Path

import numpy as np
import pytest
import soundfile
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[1]))

import main  # noqa: E402
from birdnet_model import cut_segments  # noqa: E402
from isolate import isolate_call  # noqa: E402
from recognizer import GROUPS, Detection, Ranking, Recognition, geo_week, load_groups, recognize  # noqa: E402
from type_models import TypeModel  # noqa: E402
from species import plain_text  # noqa: E402

RATE = 48000


def wav(seconds: float) -> bytes:
    buffer = io.BytesIO()
    soundfile.write(buffer, np.random.default_rng(0).normal(0, 0.05, int(seconds * RATE)), RATE, format="WAV")
    return buffer.getvalue()


SPECIES = {
    "Hirundo rustica": "bird", "Turdus merula": "bird", "Ardea alba": "bird",
    "Corvus corax": "bird", "Corvus albicollis": "bird", "Bos bison": "mammal",
}  # fmt: skip


def hear(*rows, local=None):
    return recognize([(f"{name}_{name} (common)", score, 0, 3) for name, score in rows], SPECIES, local)


def top(found, group="any"):
    return found.rankings[group].detections[0].scientific_name


def test_clear_winner_is_strong():
    found = hear(("Hirundo rustica", 0.9), ("Turdus merula", 0.3))
    assert top(found) == "Hirundo rustica"
    assert found.rankings["any"].confidence == "strong"


def test_close_race_is_only_possible():
    assert hear(("Hirundo rustica", 0.9), ("Turdus merula", 0.88)).rankings["any"].confidence == "possible"


def test_noise_is_no_match():
    found = hear(("Turdus merula", 0.04))
    assert all(r.confidence == "none" and not r.detections for r in found.rankings.values())


def test_quiet_mammal_is_found_behind_a_bird():
    found = hear(("Ardea alba", 0.6), ("Bos bison", 0.2))
    assert top(found) == "Ardea alba"
    assert top(found, "mammal") == "Bos bison"
    assert found.rankings["insect"].confidence == "none"


def test_people_and_machines_are_not_animals():
    found = recognize([("Homo sapiens_Human", 0.9, 0, 3), ("Engine_Engine", 0.5, 0, 3)], SPECIES, None)
    assert found.rankings["any"].detections == []
    assert found.other_sounds == ["Human", "Engine"]


def test_best_segment_is_kept():
    rows = [("Hirundo rustica_Barn Swallow", 0.4, 0, 3), ("Hirundo rustica_Barn Swallow", 0.9, 1.5, 4.5)]
    best = recognize(rows, SPECIES, None).rankings["any"].detections[0]
    assert (best.start, best.end) == (1.5, 4.5)


def test_location_breaks_near_ties_but_not_clear_wins():
    local = {"Corvus corax": 0.0, "Corvus albicollis": 0.9}
    assert top(hear(("Corvus corax", 0.6), ("Corvus albicollis", 0.5), local=local)) == "Corvus albicollis"
    clear = hear(("Corvus corax", 0.95), ("Corvus albicollis", 0.4), local=local)
    assert top(clear) == "Corvus corax"
    assert clear.rankings["any"].detections[0].expected_here is False


def fixed_model(scores, mix):
    """Always gives the same answer, whatever the sound."""
    weights = {
        "mean": np.zeros(2), "std": np.ones(2), "w1": np.zeros((1, 2, 1)), "b1": np.zeros((1, 1)),
        "w2": np.zeros((1, 1, len(scores))), "b2": np.array([list(scores.values())]),
    }  # fmt: skip
    return TypeModel(list(scores), mix, np.array([1.0, 0.1, 1.0]), weights)


def hear_with_models(kinds, *rows):
    rows = [(f"{name}_{name} (common)", score, 1.5, 4.5) for name, score in rows]
    models = {group: fixed_model({}, 0) for group in GROUPS}
    models["mammal"] = fixed_model({"Bos bison": 5.0, "Panthera leo": 0.0}, 0.5)
    models["router"] = fixed_model({"bird": 0.0, "mammal": 0.0, "amphibian": 0.0, "insect": 0.0, "reptile": 0.0, "none": 0.0} | kinds, 1)
    groups = SPECIES | {"Rana temporaria": "amphibian", "Gryllus campestris": "insect", "Gekko gecko": "reptile"}
    return recognize(rows, groups, None, models, np.zeros(2))


def test_router_puts_the_mammal_ahead_of_a_background_bird():
    found = hear_with_models({"mammal": 8.0}, ("Ardea alba", 0.6))
    assert top(found) == "Bos bison"
    assert top(found, "bird") == "Ardea alba"
    best = found.rankings["mammal"].detections[0]
    assert (best.start, best.end) == (1.5, 4.5)


def test_router_keeps_birds_as_birds():
    assert top(hear_with_models({"bird": 8.0}, ("Ardea alba", 0.6))) == "Ardea alba"


def test_router_can_say_there_is_no_animal():
    found = hear_with_models({"none": 12.0}, ("Ardea alba", 0.1))
    assert all(ranking.confidence == "none" for ranking in found.rankings.values())


def test_group_table():
    groups = load_groups()
    assert groups["Canis familiaris"] == groups["Bos bison"] == groups["Bos taurus"] == "mammal"
    assert groups["Hirundo rustica"] == "bird"
    assert "Homo sapiens" not in groups
    # Has no common name, and must still count as an animal. Sirens are a sound, not the amphibian.
    assert groups["Barbitistes kaltenbachi"] == "insect"
    assert not {"Siren", "Engine", "Music"} & groups.keys()


def test_geo_week():
    import datetime

    assert geo_week(datetime.date(2026, 5, 15)) == 19
    assert geo_week(datetime.date(2026, 12, 31)) == 48


def test_isolation_raises_call_above_background():
    t = np.arange(10 * RATE) / RATE
    calling = (t > 4) & (t < 5)
    audio = 0.1 * np.sin(2 * np.pi * 3000 * t) * calling + np.random.default_rng(0).normal(0, 0.02, len(t))
    call = isolate_call(audio, RATE, 2.5, 7.5)
    assert len(call) == 5 * RATE

    def ratio(x, start):
        s = lambda a, b: np.std(x[int((a - start) * RATE) : int((b - start) * RATE)])  # noqa: E731
        return s(4.2, 4.8) / s(6, 7)

    assert ratio(call, 2.5) > 3 * ratio(audio, 0)


def test_isolation_survives_silence():
    assert np.all(np.isfinite(isolate_call(np.zeros(5 * RATE), RATE, 0, 5)))


class FakeRecognizer:
    version = "test"
    common_names = {"Hirundo rustica": "Barn Swallow"}
    found = Recognition(
        {g: Ranking([], "none") for g in GROUPS}
        | {"any": Ranking([Detection("Hirundo rustica", 0.9, 1.5, 4.5, True)], "strong")},
        [],
    )

    def identify(self, audio, rate, position):
        self.position = position
        return self.found


class FakeSpecies:
    async def common_name(self, name):
        return None


@pytest.fixture
def client():
    main.app.state.recognizer = FakeRecognizer()
    main.app.state.species = FakeSpecies()
    return TestClient(main.app)  # without "with", so the real models aren't loaded


def test_identify(client):
    response = client.post("/v1/identify?lat=-33.9&lon=18.4", content=wav(6))
    body = response.json()
    assert response.status_code == 200
    match = body["results"]["any"]["matches"][0]
    assert match["commonName"] == "Barn Swallow"
    assert body["results"]["mammal"] == {"confidence": "none", "matches": []}
    assert main.app.state.recognizer.position == (-33.9, 18.4)
    call, rate = soundfile.read(io.BytesIO(base64.b64decode(body["calls"][match["call"]])))
    assert len(call) / rate == pytest.approx(3, abs=0.1)


@pytest.mark.parametrize("content,status", [(b"", 400), (b"not audio", 400), (wav(0.2), 400), (b"x" * 6_000_001, 413)])
def test_bad_recordings(client, content, status):
    assert client.post("/v1/identify", content=content).status_code == status


def test_plain_text():
    assert plain_text("The <b>swallow</b> &amp; <i>martin</i>") == "The swallow & martin"
    assert plain_text(None) is None


def test_odd_species_names_are_refused(client):
    assert client.get("/v1/species/..%2F..").status_code == 404


def test_animal_types_match_the_rankings(client):
    ids = [t["id"] for t in client.get("/v1/animal-types").json()]
    assert ids[0] == "any" and set(ids[1:]) == set(GROUPS)


def test_segments_overlap_and_are_padded():
    segments = cut_segments(np.ones(4 * RATE, dtype=np.float32), RATE)
    assert segments.shape == (3, 96_000)
    assert segments[0].min() > 0.9
    assert segments[2][32_000:].max() == 0  # Only one second was left.
