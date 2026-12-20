"""Generates the app's sounds (no samples, no licences): `.tools/bin/python scripts/make_sounds.py`.

ring.wav      bright marimba wake-up melody (notification + in-app ring)
morning.mp3   soft looping bed under the conversation
win.mp3       short jingle for the wake-up report
Needs `lameenc` for MP3 (pip install lameenc)."""

import math
import os
import struct
import wave

import lameenc

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "assets", "sounds")
RATE = 22050
NOTE = {"C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23, "G4": 392.0, "A4": 440.0, "B4": 493.88,
        "C5": 523.25, "D5": 587.33, "E5": 659.25, "G5": 783.99, "A5": 880.0, "C6": 1046.5,
        "A3": 220.0, "F3": 174.61, "G3": 196.0, "C3": 130.81, "E3": 164.81}


def silence(seconds: float) -> list[float]:
    return [0.0] * int(RATE * seconds)


def mix(track: list[float], sound: list[float], at: float) -> None:
    start = int(RATE * at)
    if len(track) < start + len(sound):
        track.extend([0.0] * (start + len(sound) - len(track)))
    for i, sample in enumerate(sound):
        track[start + i] += sample


def marimba(freq: float, length: float = 0.9, volume: float = 0.5) -> list[float]:
    """Wooden mallet: fundamental + 4th harmonic, fast attack, exponential decay."""
    samples = []
    for i in range(int(RATE * length)):
        t = i / RATE
        envelope = min(1.0, t / 0.004) * math.exp(-t * 5.5)
        tone = math.sin(2 * math.pi * freq * t) + 0.25 * math.sin(2 * math.pi * freq * 4 * t) * math.exp(-t * 18)
        samples.append(volume * envelope * tone)
    return samples


def pad(freqs: list[float], length: float, volume: float = 0.12) -> list[float]:
    """Warm chord with slow swell in and out."""
    samples = []
    for i in range(int(RATE * length)):
        t = i / RATE
        envelope = min(1.0, t / 0.8, (length - t) / 0.8)
        tone = sum(math.sin(2 * math.pi * f * t) + 0.3 * math.sin(2 * math.pi * f * 2.001 * t) for f in freqs)
        samples.append(volume * envelope * tone / len(freqs))
    return samples


def normalise(track: list[float], peak: float = 0.85) -> list[int]:
    loudest = max(abs(s) for s in track) or 1.0
    return [int(32767 * peak * s / loudest) for s in track]


def save_wav(name: str, track: list[float], rate: int = RATE) -> None:
    with wave.open(os.path.join(OUT, name), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(b"".join(struct.pack("<h", s) for s in normalise(track)))


def save_mp3(name: str, track: list[float], bitrate: int = 64) -> None:
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(bitrate)
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(1)
    encoder.set_quality(2)
    pcm = b"".join(struct.pack("<h", s) for s in normalise(track, 0.7))
    with open(os.path.join(OUT, name), "wb") as out:
        out.write(encoder.encode(pcm) + encoder.flush())


def ring() -> list[float]:
    """A cheerful 'good morning' phrase, played twice."""
    phrase = [("E5", 0.0), ("G5", 0.18), ("C6", 0.36), ("G5", 0.72), ("A5", 0.9), ("G5", 1.08), ("E5", 1.26),
              ("D5", 1.62), ("E5", 1.8), ("C5", 1.98)]
    track = silence(5.0)
    for repeat in (0.0, 2.5):
        for note, at in phrase:
            mix(track, marimba(NOTE[note], 0.8, 0.55), repeat + at)
        mix(track, marimba(NOTE["C4"], 1.2, 0.35), repeat)
        mix(track, marimba(NOTE["G3"], 1.2, 0.3), repeat + 1.26)
    return track[: int(RATE * 5.0)]


def morning() -> list[float]:
    """16 s seamless loop: gentle chord pads (C - Am - F - G) with a sparse bell melody, like a calm kitchen radio."""
    bar = 4.0
    chords = [["C4", "E4", "G4"], ["A3", "C4", "E4"], ["F3", "A3", "C4"], ["G3", "B4", "D4"]]
    bells = [("G5", 0.0), ("E5", 1.0), ("C5", 2.5), ("A4", 4.5), ("C5", 5.5), ("E5", 6.5), ("F4", 8.5),
             ("A4", 9.5), ("C5", 10.5), ("D5", 12.5), ("B4", 13.5), ("G4", 14.5)]
    track = silence(bar * 4)
    for index, chord in enumerate(chords):
        mix(track, pad([NOTE[n] for n in chord], bar + 0.6, 0.16), index * bar - (0.3 if index else 0))
    for note, at in bells:
        mix(track, marimba(NOTE[note], 1.6, 0.22), at)
    loop = track[: int(RATE * bar * 4)]
    fade = int(RATE * 0.25)
    for i in range(fade):  # tiny cross-fade at the seam so the loop never clicks
        loop[i] *= i / fade
        loop[-1 - i] *= i / fade
    return loop


def win() -> list[float]:
    track = silence(1.8)
    for note, at in [("C5", 0.0), ("E5", 0.12), ("G5", 0.24), ("C6", 0.42)]:
        mix(track, marimba(NOTE[note], 1.2, 0.5), at)
    mix(track, pad([NOTE["C4"], NOTE["E4"], NOTE["G4"]], 1.6, 0.2), 0.3)
    return track


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    save_wav("ring.wav", ring())
    save_mp3("morning.mp3", morning())
    save_mp3("win.mp3", win())
    for name in ("ring.wav", "morning.mp3", "win.mp3"):
        print(f"{name:12} {os.path.getsize(os.path.join(OUT, name)) // 1024} KB")
