# /// script
# requires-python = ">=3.11"
# dependencies = ["pylsl==1.20.1", "websockets==17.4", "numpy==2.5.5"]
# ///
"""The bridge's test. A night streamed by `npm run stream` through the bridge reaches Lab Streaming
Layer as the forehead band's EEG, named, labelled and timed as it should be, and as its motion, light
and battery. A cue asked for over
HTTP is played to the sleeper: the marker says what came of it, the same night made again with the
same sound by `npm run night` holds the cue with the same outcome, and every sample streamed, before
the cue and after it, is that night's to the bit. A browser from another address, a wrong pairing
code and a cue asked for by a web page are refused. With --names openmuse the band's streams are
named as OpenMuse names the real band's.

    npm run bridge:test
"""

from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
import pylsl
from websockets.exceptions import InvalidStatus
from websockets.sync.client import connect

ROOT = Path(__file__).resolve().parents[2]
BRIDGE = ROOT / "tools" / "bridge" / "bridge.py"
STREAM = ROOT / "packages" / "engine" / "src" / "cli" / "stream.ts"
NIGHT = ROOT / "packages" / "engine" / "src" / "cli" / "night.ts"
MAKING = ROOT / "packages" / "engine" / "src" / "cli" / "making.ts"
ARGUMENTS = ROOT / "packages" / "engine" / "src" / "cli" / "arguments.ts"
CODE = "246810"
SEED = "7"
LOUD = 95


def check(condition: bool, what: str) -> None:
    if not condition:
        raise AssertionError(what)
    print(f"ok  {what}", flush=True)


def free_port() -> int:
    with socket.socket() as one:
        one.bind(("127.0.0.1", 0))
        return one.getsockname()[1]


class Running:
    """A program run for the length of a `with`, its output kept, ended at the end."""

    def __init__(self, argv: list[str]) -> None:
        self.process = subprocess.Popen([str(part) for part in argv], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.lines: list[str] = []
        threading.Thread(target=self.read, daemon=True).start()

    def read(self) -> None:
        for line in self.process.stdout:
            self.lines.append(line.rstrip())

    def wait_for(self, words: str, seconds: float = 30) -> str:
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            found = next((line for line in self.lines if words in line), None)
            if found:
                return found
            if self.process.poll() is not None and not any(words in line for line in self.lines):
                break
            time.sleep(0.05)
        raise AssertionError(f"waited for {words!r}; the program said:\n" + "\n".join(self.lines))

    def __enter__(self) -> "Running":
        return self

    def __exit__(self, *_: object) -> None:
        if self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.process.kill()


def bridge(port: int, command: int, *more: str) -> Running:
    running = Running([sys.executable, BRIDGE, "--port", str(port), "--command-port", str(command), "--code", CODE, *more])
    running.wait_for("The pairing code")
    return running


def night_truth(folder: Path, name: str, *more: str) -> dict:
    """The truth of the night `npm run night` makes of the seed, with what more is given."""
    out = folder / f"{name}.edf"
    subprocess.run(["node", NIGHT, "--seed", SEED, "--device", "forehead-4", "--truth-only", "--out", out, *more], cwd=ROOT, check=True, capture_output=True)
    return json.loads(out.with_suffix(".truth.json").read_text())


# What the engine itself makes of the night `npm run stream` makes, by the same code: the band's
# samples from one second of the night up to another, channel after channel, as 32-bit floats.
SAMPLES = f"""
import {{ readArguments }} from '{ARGUMENTS.as_uri()}';
import {{ makeNight }} from '{MAKING.as_uri()}';
const [from, to] = [Number(process.env.FROM), Number(process.env.TO)];
const read = readArguments(['--seed', '{SEED}', ...JSON.parse(process.env.MORE)], 'stream');
const {{ night, devices, lensOf }} = makeNight(read);
const {{ data }} = night.signals(lensOf(devices[0]), {{ from: from - 0.5 / 256, to: to - 0.5 / 256 }}).streams[0];
const out = new Float32Array(data.length * data[0].length);
data.forEach((channel, c) => out.set(channel, c * channel.length));
process.stdout.write(new Uint8Array(out.buffer));
"""


def samples_of(start: int, end: int, *more: str) -> np.ndarray:
    made = subprocess.run(
        ["node", "--input-type=module", "-e", SAMPLES],
        cwd=ROOT,
        check=True,
        capture_output=True,
        env={**os.environ, "FROM": str(start), "TO": str(end), "MORE": json.dumps(list(more))},
    )
    return np.frombuffer(made.stdout, "<f4").reshape(4, -1)


def labels_of(info: pylsl.StreamInfo) -> list[str]:
    labels, channel = [], info.desc().child("channels").child("channel")
    while not channel.empty():
        labels.append(channel.child_value("label"))
        channel = channel.next_sibling()
    return labels


def ask_for_cue(port: int, body: object, headers: dict[str, str] | None = None) -> tuple[int, dict]:
    request = urllib.request.Request(
        f"http://127.0.0.1:{port}/cue",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", **(headers or {})},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as answer:
            return answer.status, json.loads(answer.read())
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read())


def main() -> None:
    with tempfile.TemporaryDirectory() as made:
        folder = Path(made)
        # Where to start: the first N2 that lasts three epochs, after the first hour, so that a sound has something to do.
        stages = night_truth(folder, "plain")["stages"]
        epoch = next(i for i in range(120, len(stages) - 3) if stages[i : i + 3] == ["N2", "N2", "N2"])
        start = epoch * 30 // 4 * 4
        port, command = free_port(), free_port()

        with bridge(port, command) as running:
            # Refused: a page from another address, and a wrong pairing code.
            try:
                connect(f"ws://127.0.0.1:{port}", origin="https://example.com").close()
                check(False, "a page from another address is refused")
            except InvalidStatus as refusal:
                check(refusal.response.status_code == 403, "a page from another address is refused")
            with connect(f"ws://127.0.0.1:{port}", origin="https://remulator.duetdreaming.com") as page:
                page.send(json.dumps({"type": "hello", "protocol": 1, "code": "000000", "device": {"id": "x", "name": "x"}, "streams": [{"name": "EEG", "type": "EEG", "rate": 256, "channels": [{"label": "A"}]}], "start": 0, "clock": "23:00:00"}))
                said = json.loads(page.recv(timeout=5))
                check(said == {"type": "refused", "message": "That is not the pairing code the bridge printed."}, "a wrong pairing code is refused")
            status, _ = ask_for_cue(command, {"loudnessDb": 60})
            check(status == 409, "a cue with nothing streaming is refused, and says why")

            stream = Running(["node", STREAM, "--seed", SEED, "--from", str(start), "--for", "20", "--code", CODE, "--bridge", f"ws://127.0.0.1:{port}"])
            with stream:
                found = pylsl.resolve_byprop("source_id", "remulator-forehead-4-eeg", minimum=1, timeout=15)
                check(len(found) == 1, "the bridge publishes the forehead band's EEG")
                info = found[0]
                check(info.name() == "Remulator-EEG (forehead-4)", f"named Remulator-EEG (forehead-4): {info.name()}")
                check(info.type() == "EEG" and info.channel_count() == 4 and info.nominal_srate() == 256, "of type EEG, four channels, 256 a second")
                check(info.channel_format() == pylsl.cf_float32, "as 32-bit floats")
                inlet = pylsl.StreamInlet(info, max_buflen=60, processing_flags=0)
                inlet.open_stream(timeout=10)
                # A stream's description comes with the stream itself, not with what finds it.
                check(labels_of(inlet.info(timeout=10)) == ["TP9", "AF7", "AF8", "TP10"], "labelled TP9, AF7, AF8 and TP10")
                # And the band's other sensors, each a stream of its own.
                for key, name, kind, count, rate in (("motion", "Motion", "Motion", 6, 52), ("optics", "Optics", "PPG", 16, 64), ("battery", "Battery", "Battery", 1, 1)):
                    other = pylsl.resolve_byprop("source_id", f"remulator-forehead-4-{key}", minimum=1, timeout=15)
                    check(
                        len(other) == 1 and other[0].name() == f"Remulator-{name} (forehead-4)" and other[0].type() == kind and other[0].channel_count() == count and other[0].nominal_srate() == rate,
                        f"and its {key}, as Remulator-{name}: {count} channel{'s' if count > 1 else ''} of type {kind}, {rate} a second",
                    )
                motion = pylsl.StreamInlet(pylsl.resolve_byprop("source_id", "remulator-forehead-4-motion", minimum=1, timeout=15)[0], max_buflen=60, processing_flags=0)
                motion.open_stream(timeout=10)
                check(labels_of(motion.info(timeout=10)) == ["ACC X", "ACC Y", "ACC Z", "GYRO X", "GYRO Y", "GYRO Z"], "the motion labelled ACC X to GYRO Z")
                markers = pylsl.StreamInlet(pylsl.resolve_byprop("name", "Remulator-Markers (forehead-4)", minimum=1, timeout=15)[0])
                markers.open_stream(timeout=10)

                samples, stamps = [], []
                began = time.monotonic()
                while time.monotonic() - began < 5:
                    chunk, times = inlet.pull_chunk(timeout=0.5)
                    samples += chunk
                    stamps += times
                check(abs(len(samples) / 5 - 256) < 256 * 0.05, f"at the band's own pace: {len(samples) / 5:.1f} samples a second")
                steps = np.diff(stamps)
                check(np.allclose(steps, 1 / 256, atol=1e-6), "each sample 1/256 s after the one before")
                moved, _ = motion.pull_chunk(timeout=1.0)
                gravity = np.linalg.norm(np.array(moved)[:, :3], axis=1) if moved else np.array([0.0])
                check(len(moved) > 150 and abs(float(np.median(gravity)) - 1) < 0.05, f"the motion holds the pull of the Earth: {float(np.median(gravity)):.3f} g")

                status, answer = ask_for_cue(command, {"loudnessDb": LOUD, "id": "test"})
                check(status == 200 and answer.get("outcome") in {"nothing", "k-complex", "arousal", "awakening", "awake"}, f"a cue asked for over HTTP is played: {answer}")
                marker, marker_time = markers.pull_sample(timeout=10)
                told = json.loads(marker[0])
                check({key: told[key] for key in ("cue", "id", "loudnessDb", "outcome")} == {"cue": "sound", "id": "test", "loudnessDb": LOUD, "outcome": answer["outcome"]}, f"the marker says what came of it: {marker[0]}")
                at = told["at"]
                stream.wait_for(f"a sound of {LOUD} dB", 10)

                while time.monotonic() - began < 14:
                    chunk, times = inlet.pull_chunk(timeout=0.5)
                    samples += chunk
                    stamps += times
                stream.process.wait(timeout=30)
                check(stream.process.returncode == 0, "npm run stream ends when it has streamed what was asked")

        # The night of the stream, made again with the same sound: its truth holds the cue, and its samples are the stream's.
        sounds = night_truth(folder, "cued", "--sounds", f"{at}:{LOUD}")["events"]["sounds"]
        row = next(dict(zip(sounds["columns"], row)) for row in sounds["rows"] if abs(row[sounds["columns"].index("at")] - at) < 1e-3)
        outcomes = ["nothing", "k-complex", "arousal", "awakening", "awake"]
        check(outcomes[int(row["outcome"])] == told["outcome"], f"the night made again with the sound says the same of it: {outcomes[int(row['outcome'])]}")
        # The stream's clock: the marker's time is that of the cue's second of the night.
        zero = marker_time - (at - start)
        index = np.rint((np.array(stamps) - zero) * 256).astype(int)
        streamed = np.array(samples, dtype=np.float64).T
        check(index.min() >= 0 and len(np.unique(index)) == len(index), "no sample streamed twice")
        cued = samples_of(start, start + 30, "--sounds", f"{at}:{LOUD}")
        check(bool(np.array_equal(cued[:, index].astype(np.float64), streamed)), f"every one of the {len(index)} samples streamed is the night's, to the bit, before the cue and after it")
        plain = samples_of(start, start + 30)
        after = index >= round((at - start) * 256)
        differs = float(np.abs(plain[:, index[after]] - streamed[:, after]).max())
        check(told["outcome"] == "nothing" or differs > 1, f"after the cue the stream is the night with the sound, not without it: {differs:.1f} microvolts apart at most")

        port, command = free_port(), free_port()
        with bridge(port, command, "--names", "openmuse"):
            with Running(["node", STREAM, "--seed", SEED, "--for", "12", "--code", CODE, "--bridge", f"ws://127.0.0.1:{port}"]):
                found = pylsl.resolve_byprop("source_id", "simulated_eeg", minimum=1, timeout=15)
                check(len(found) == 1 and found[0].name() == "Muse-EEG (simulated)", "with --names openmuse the EEG is named as OpenMuse names the real band's")
                check(labels_of(pylsl.StreamInlet(found[0]).info(timeout=10)) == ["EEG_TP9", "EEG_AF7", "EEG_AF8", "EEG_TP10"], "and labelled as it labels them")
                optics = [f"OPTICS_{place}_{light}" for pair in (("NIR", "IR"), ("RED", "AMB")) for row in (("LO", "RO"), ("LI", "RI")) for light in pair for place in row]
                for end, name, kind, labels in (
                    ("accgyro", "Muse-ACCGYRO (simulated)", "ACCGYRO", ["ACC_X", "ACC_Y", "ACC_Z", "GYRO_X", "GYRO_Y", "GYRO_Z"]),
                    ("optics", "Muse-OPTICS (simulated)", "PPG", optics),
                    ("battery", "Muse-BATTERY (simulated)", "Battery", ["BATTERY_PERCENT"]),
                ):
                    other = pylsl.resolve_byprop("source_id", f"simulated_{end}", minimum=1, timeout=15)
                    check(len(other) == 1 and other[0].name() == name and other[0].type() == kind, f"and its {end} as {name}, of type {kind}")
                    check(labels_of(pylsl.StreamInlet(other[0]).info(timeout=10)) == labels, f"labelled {labels[0]} and on, as it labels them")
                status, _ = ask_for_cue(command, {"loudnessDb": 60}, {"Origin": "https://example.com"})
                check(status == 403, "a cue asked for by a web page is refused")
    print("The bridge passes.")


if __name__ == "__main__":
    main()
