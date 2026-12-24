"""The little signal processing the server needs, in NumPy. SciPy alone would take a quarter of the host's size limit."""

import numpy as np


def resample(audio: np.ndarray, length: int) -> np.ndarray:
    """Stretches the audio to another number of samples, as scipy.signal.resample does."""
    if length == len(audio):
        return audio
    spectrum = np.fft.rfft(audio)
    shared = min(length, len(audio))
    spectrum = spectrum[: shared // 2 + 1]
    if shared % 2 == 0:  # The highest frequency is stored once instead of as a pair.
        spectrum[-1] *= 2 if length < len(audio) else 0.5
    return (np.fft.irfft(spectrum, length) * (length / len(audio))).astype(audio.dtype)


def high_pass(audio: np.ndarray, sample_rate: int, cut_hz: float) -> np.ndarray:
    """Removes low rumble without shifting the sound in time."""
    padding = min(sample_rate // 4, len(audio) - 1)  # So that the end doesn't leak into the start.
    padded = np.pad(audio, padding, mode="reflect")
    frequencies = np.fft.rfftfreq(len(padded), 1 / sample_rate)
    ratio = (frequencies / cut_hz) ** 8
    return np.fft.irfft(np.fft.rfft(padded) * ratio / (1 + ratio), len(padded))[padding : padding + len(audio)]


def _window(frame: int) -> np.ndarray:
    return np.hanning(frame + 1)[:-1]


def to_spectrum(audio: np.ndarray, frame: int) -> np.ndarray:
    """Frequencies by time, in frames that overlap by half."""
    hop = frame // 2
    padded = np.pad(audio, (hop, hop + -len(audio) % hop))
    frames = np.lib.stride_tricks.sliding_window_view(padded, frame)[::hop]
    return np.fft.rfft(frames * _window(frame), axis=1).T


def to_audio(spectrum: np.ndarray, frame: int, length: int) -> np.ndarray:
    hop = frame // 2
    window = _window(frame)
    frames = np.fft.irfft(spectrum.T, frame, axis=1) * window
    audio = np.zeros((len(frames) + 1) * hop)
    weight = np.zeros_like(audio)
    for i, piece in enumerate(frames):
        audio[i * hop : i * hop + frame] += piece
        weight[i * hop : i * hop + frame] += window**2
    return (audio / np.maximum(weight, 1e-10))[hop : hop + length]


def smooth(values: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    """The average of each point and its neighbours. Sizes must be odd."""
    for axis, width in enumerate(size):
        edges = [(0, 0), (0, 0)]
        edges[axis] = (width // 2, width // 2)
        padded = np.pad(values, edges, mode="symmetric")
        values = np.lib.stride_tricks.sliding_window_view(padded, width, axis=axis).mean(axis=-1)
    return values
