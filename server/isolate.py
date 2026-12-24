"""Pulls the call out of a recording by cutting to it and turning down the steady background."""

import numpy as np

from audio import high_pass, smooth, to_audio, to_spectrum

FRAME = 1024
LOW_CUT_HZ = 100
QUIETEST = 0.05  # keep a trace of background, as full silence sounds unnatural


def isolate_call(audio: np.ndarray, sample_rate: int, start: float, end: float) -> np.ndarray:
    """Wind, hum and hiss are reduced. Other animals calling at the same moment are not removed."""
    spectrum = to_spectrum(high_pass(audio, sample_rate, LOW_CUT_HZ), FRAME)
    power = np.abs(spectrum / (FRAME / 2)) ** 2

    # What each frequency sounds like in its quieter moments, over the whole recording.
    # Steady noise averages 2.8 times its own 30th percentile, so 4 clears its peaks too.
    noise = np.percentile(power, 30, axis=1, keepdims=True) * 4 + 1e-12
    smoothed = smooth(power, size=(3, 5))
    mask = np.clip(1 - noise / np.maximum(smoothed, 1e-12), 0, 1)
    mask = np.maximum(smooth(mask, size=(3, 3)), QUIETEST)
    cleaned = to_audio(spectrum * mask, FRAME, len(audio))

    call = cleaned[int(start * sample_rate) : int(end * sample_rate)]
    fade = min(int(0.02 * sample_rate), len(call) // 2)
    if fade:
        ramp = np.linspace(0, 1, fade)
        call[:fade] *= ramp
        call[-fade:] *= ramp[::-1]
    peak = np.max(np.abs(call), initial=0)
    return (call * (0.9 / peak) if peak > 1e-5 else call).astype(np.float32)
