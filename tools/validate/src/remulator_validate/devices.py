"""Measure what a device at home records: its contact, its hardware and what it can see.

Every figure here is read from files the night command writes: the recording itself, and beside
it the device's report, which says how each electrode touched the head and what became of the
samples on their way to the file.
"""

import functools
import hashlib
import time
import warnings
from pathlib import Path
from typing import Any

import numpy as np

from . import engine

# The night every device row is measured on, and the sleeper with the most hair of the six.
SEED = 7
HAIRY = "maya"
MAINS_HZ = 50.0


def read(path: Path) -> tuple[dict[str, np.ndarray], float]:
    """The channels of a recording in microvolts, by label, and their rate."""
    import mne

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        reader = mne.io.read_raw_bdf if path.suffix == ".bdf" else mne.io.read_raw_edf
        raw = reader(path, preload=True, verbose="error")
    data = raw.get_data() * 1e6
    return {name.removeprefix("EEG "): data[i] for i, name in enumerate(raw.ch_names)}, float(raw.info["sfreq"])


def band_power(signal: np.ndarray, rate: float, low: float, high: float) -> float:
    """Mean power of a signal between two frequencies, in its units squared per hertz."""
    from scipy.signal import welch

    frequencies, density = welch(signal, fs=rate, nperseg=int(4 * rate))
    return float(density[(frequencies >= low) & (frequencies <= high)].mean())


def hum(signal: np.ndarray, rate: float, seconds: float = 30.0) -> np.ndarray:
    """The mains hum in each stretch of a signal, as a complex number: its size and its place in the cycle."""
    length = int(seconds * rate)
    count = len(signal) // length
    stretches = signal[: count * length].reshape(count, length)
    window = np.hanning(length)
    turning = np.exp(-2j * np.pi * MAINS_HZ * np.arange(length) / rate)
    return 2 * (stretches * window * turning).sum(axis=1) / window.sum()


def sleeping(truth: dict[str, Any], stages: tuple[str, ...] = ("N3", "R")) -> np.ndarray:
    """For each 30-second epoch of the night, whether it is one of these stages."""
    return np.isin(np.array(truth["stages"]), stages)


def quiet(signal: np.ndarray, rate: float, truth: dict[str, Any]) -> np.ndarray:
    """The part of a signal recorded in N3 and REM, where the muscles of the head are at their stillest."""
    epoch = int(30 * rate)
    count = min(len(signal) // epoch, len(truth["stages"]))
    return signal[: count * epoch].reshape(count, epoch)[sleeping(truth)[:count]].ravel()


def impedance(report: dict[str, Any], place: str) -> np.ndarray:
    """The impedance of the electrode at a place, in kilohms, minute by minute."""
    return np.array(report["contact"]["kohm"][report["contact"]["places"].index(place)])


# ---------------------------------------------------------------- contact

NOISE_BAND = (95.0, 120.0)
NOISE_KOHM = 300.0


@functools.cache
def loose_band() -> dict[str, Any]:
    """The forehead band on the sleeper with the most hair, worn as designed and then loose."""
    out: dict[str, Any] = {}
    for name, fit in (("designed", ""), ("loose", "tension=0.05")):
        with engine.recorded_device(SEED, "forehead-4", sleeper=HAIRY, fit=fit) as (path, truth, report):
            channels, rate = read(path)
            out[name] = {"channels": channels, "rate": rate, "truth": truth, "report": report}
    return out


def noise_against_impedance() -> float:
    """How much more noise a loose band has than one worn as designed, over what their impedances give.

    A channel's noise is that of its two electrodes, each growing as 1 + impedance / 300 kilohms.
    """
    worn = loose_band()
    ratios = []
    for label in ("AF7", "AF8", "TP9", "TP10"):
        powers = {}
        expected = {}
        for name in ("designed", "loose"):
            one = worn[name]
            powers[name] = band_power(quiet(one["channels"][label], one["rate"], one["truth"]), one["rate"], *NOISE_BAND)
            asleep = np.repeat(sleeping(one["truth"]), 30)[::60][: len(impedance(one["report"], label))]
            both = [impedance(one["report"], place)[: len(asleep)][asleep] for place in (label, "Fpz")]
            expected[name] = float(np.mean([(1 + kohm / NOISE_KOHM).mean() for kohm in both]))
        ratios.append((powers["loose"] / powers["designed"]) / (expected["loose"] / expected["designed"]))
    return float(np.median(ratios))


def hum_against_imbalance() -> float:
    """How much the mains hum of a channel grows for each kilohm its two contacts differ by, over what the rule gives.

    The rule: the 30 millivolts the body carries, times the difference of the two impedances, over
    the input impedance of the amplifier.
    """
    one = loose_band()["loose"]
    expected = 30000.0 / (one["report"]["contact"]["inputMohm"] * 1000.0)
    slopes = []
    for label in ("AF7", "AF8", "TP9", "TP10"):
        size = np.abs(hum(one["channels"][label], one["rate"], 60.0))
        unequal = np.abs(impedance(one["report"], label) - impedance(one["report"], "Fpz"))[: len(size)]
        size = size[: len(unequal)]
        # A straight line through the minutes of the night: its slope is the hum for each kilohm.
        slopes.append(np.polyfit(unequal, size, 1)[0])
    return float(np.median(slopes) / expected)


@functools.cache
def tilted_band() -> dict[str, Any]:
    """The forehead band on the sleeper with the most hair, tilted back: its front rides into the hair, its sides stay."""
    with engine.recorded_device(SEED, "forehead-4", sleeper=HAIRY, fit="tilt=12") as (path, truth, report):
        channels, rate = read(path)
        return {"channels": channels, "rate": rate, "truth": truth, "report": report}


def bad_reference() -> float:
    """The share of a band's channels that grow noisier when only the electrode they are all measured against is worse.

    Tilted back, the band's reference on the forehead rides into the hair while the electrodes
    behind the ears stay on bare skin, or come a little lower on it. The channels from behind the
    ears are then noisier, though their own electrodes touch as well as before, or better.
    """
    designed, tilted = loose_band()["designed"], tilted_band()
    for place in ("TP9", "TP10"):
        # At no minute of the night more than a tenth worse than as designed.
        if np.any(impedance(tilted["report"], place) > 1.1 * impedance(designed["report"], place)):
            raise ValueError(f"the electrode at {place} touches worse than it did")
    if np.median(impedance(tilted["report"], "Fpz") / impedance(designed["report"], "Fpz")) < 1.5:
        raise ValueError("the reference did not get worse")
    noisier = 0
    for label in ("AF7", "AF8", "TP9", "TP10"):
        before = band_power(quiet(designed["channels"][label], designed["rate"], designed["truth"]), designed["rate"], *NOISE_BAND)
        after = band_power(quiet(tilted["channels"][label], tilted["rate"], tilted["truth"]), tilted["rate"], *NOISE_BAND)
        noisier += after > 1.05 * before
    return noisier / 4


# ---------------------------------------------------------------- hardware

# A channel of each device, to measure its hardware on.
CHANNEL = {"psg": "F4-M1", "forehead-4": "AF7", "frontal-2": "F7-Fpz", "dry-headband": "F7-F8", "saline-14": "F3"}

def described(device: str) -> dict[str, Any]:
    """A device's own file, with the settings of the channel it is measured on."""
    import json

    file = json.loads((engine.REPOSITORY / "packages" / "engine" / "src" / "devices" / f"{device}.json").read_text(encoding="utf-8"))
    channel = next(one for one in file["channels"] if one["label"] == CHANNEL[device])
    settings = {**file.get("defaults", {}), **file.get("groups", {}).get(channel.get("group", ""), {}), **channel}
    return {"file": file, "channel": channel, "settings": settings}


def step_error() -> float:
    """The largest difference between the step a device's file shows and the step it is described with, as a share."""
    worst = 0.0
    for device, label in CHANNEL.items():
        step = described(device)["settings"].get("step")
        if step is None:
            continue
        # In the 24-bit form, whose own steps are far finer than any device's.
        with engine.recorded_device(SEED, device, channels=[label], bdf=True) as (path, _, _):
            channels, _ = read(path)
        values = np.unique(np.round(channels[label][: 256 * 600], 6))
        worst = max(worst, abs(float(np.diff(values).min()) / step - 1))
    return worst


def _crossing(frequencies: np.ndarray, response: np.ndarray, rising: bool) -> float:
    """The frequency at which a response first passes one half, going up or going down."""
    above = response >= 0.5
    for i in range(1, len(response)):
        if above[i] != above[i - 1] and above[i] == rising:
            share = (0.5 - response[i - 1]) / (response[i] - response[i - 1])
            return float(frequencies[i - 1] + share * (frequencies[i] - frequencies[i - 1]))
    raise ValueError("the response never passes one half")


def band_error(devices: tuple[str, ...] = tuple(CHANNEL)) -> float:
    """The largest difference between an edge of the band a device lets through and the edge it is described with, as a share.

    The same night is recorded twice with each device: once as it is, and once with its filters
    taken out of its file. The power of the first over that of the second, frequency by frequency,
    is what the filters let through; where it passes one half is an edge of the band.
    """
    import json
    import tempfile
    from pathlib import Path

    from scipy.signal import welch

    worst = 0.0
    for device in devices:
        label = CHANNEL[device]
        about = described(device)
        low, high = about["settings"].get("highPassHz"), about["settings"].get("lowPassHz")
        spectra = {}
        for name in ("as-is", "open"):
            # One channel, a clock that keeps the night's time and a link that loses nothing: only the filters differ.
            file = {**about["file"], "id": f"{device}-{name}", "clockPpm": None, "link": None}
            channel = dict(about["settings"])
            channel.pop("group", None)
            if name == "open":
                channel.pop("highPassHz", None)
                channel.pop("lowPassHz", None)
            file["channels"] = [channel]
            file.pop("defaults", None)
            file.pop("groups", None)
            with tempfile.TemporaryDirectory(prefix="remulator-device-file-") as folder:
                described_at = Path(folder) / "device.json"
                described_at.write_text(json.dumps(file), encoding="utf-8")
                with engine.recorded_device(SEED, "", device_file=str(described_at)) as (path, _, _):
                    channels, rate = read(path)
            frequencies, density = welch(channels[label], fs=rate, nperseg=int(64 * rate))
            spectra[name] = density
        response = spectra["as-is"] / spectra["open"]
        if low is not None:
            below = frequencies <= 4
            worst = max(worst, abs(_crossing(frequencies[below][1:], response[below][1:], rising=True) / low - 1))
        if high is not None and high < rate / 2:
            above = frequencies >= 4
            worst = max(worst, abs(_crossing(frequencies[above], response[above], rising=False) / high - 1))
    return worst


@functools.cache
def every_device() -> dict[str, Any]:
    """One night through every device of the catalogue: what each file holds, and how long it took."""
    import json

    began = time.perf_counter()
    with engine.recorded_devices(SEED) as (folder, truth):
        seconds = time.perf_counter() - began
        out: dict[str, Any] = {"truth": truth, "seconds": seconds, "devices": {}}
        for path in sorted(folder.glob("*.edf")):
            channels, rate = read(path)
            out["devices"][path.stem] = {
                "channels": channels,
                "rate": rate,
                "report": json.loads(path.with_suffix(".device.json").read_text(encoding="utf-8")),
                "digest": hashlib.sha256(path.read_bytes()).hexdigest(),
                "stages": _stages(path),
            }
        return out


def _stages(path: Path) -> list[str]:
    """The stages a recording's annotations give, one for each epoch."""
    import mne

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        annotations = mne.read_annotations(path)
    named = {"Sleep stage W": "W", "Sleep stage N1": "N1", "Sleep stage N2": "N2", "Sleep stage N3": "N3", "Sleep stage R": "R"}
    return [named[text] for text in annotations.description if text in named]


def clock_error() -> float:
    """A band's clock as the mains hum in its file gives it, over what its report says.

    The mains keeps the time of the night. Counted by a clock that runs fast, its hum is a little
    slow: how far it has turned by morning says how fast the clock ran.
    """
    one = every_device()["devices"]["frontal-2"]
    label = "F7-Fpz"
    turns = np.unwrap(np.angle(hum(one["channels"][label], one["rate"], 30.0))) / (2 * np.pi)
    # Turns of the hum for each second, over its 50 turns a second: the share by which the clock is off.
    slope = np.polyfit(30.0 * np.arange(len(turns)), turns, 1)[0]
    measured = -slope / MAINS_HZ * 1e6
    return float(measured / one["report"]["clockPpm"])


def battery_hours() -> float:
    """Hours a headset records on a night longer than its battery lasts, over the hours of its battery."""
    with engine.recorded_device(SEED, "saline-14", channels=["F3"], bedtime="22:00", alarm="07:30") as (path, _, report):
        channels, rate = read(path)
    return float(len(channels["F3"]) / rate / 3600 / report["batteryHours"])


# ---------------------------------------------------------------- what each device can see

def spindles_seen() -> float:
    """Spindles a detector finds through the forehead band, at the channel where it finds most, over those it finds at the centre of the head."""
    import yasa

    night = every_device()
    truth = night["truth"]
    counts = {}
    for device, labels in (("psg", ("C4-M1",)), ("forehead-4", ("AF7", "AF8", "TP9", "TP10"))):
        one = night["devices"][device]
        rate = one["rate"]
        numbers = np.array([{"W": 0, "N1": 1, "N2": 2, "N3": 3, "R": 4}[stage] for stage in truth["stages"]])
        for label in labels:
            signal = one["channels"][label]
            hypno = np.repeat(numbers, int(30 * rate))
            hypno = np.pad(hypno, (0, max(0, len(signal) - len(hypno))))[: len(signal)]
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                found = yasa.spindles_detect(signal, rate, hypno=hypno, include=(2,), verbose="error")
            counts[(device, label)] = 0 if found is None else len(found.summary())
    lab = counts[("psg", "C4-M1")]
    if lab == 0:
        raise ValueError("no spindle was found at the centre of the head")
    return max(count for (device, _), count in counts.items() if device == "forehead-4") / lab


def saline_minutes() -> float:
    """Minutes until half the felts of a saline headset no longer touch well."""
    report = every_device()["devices"]["saline-14"]["report"]
    good = np.array([[state == "good" for state in states] for states in report["contact"]["state"]])
    share = good.mean(axis=0)
    gone = np.flatnonzero(share < 0.5)
    return float(gone[0] * report["contact"]["everySeconds"] / 60) if len(gone) else float("inf")


def stages_wrong() -> float:
    """Devices whose file gives another stage for some epoch than the truth of the night."""
    night = every_device()
    wrong = 0
    for one in night["devices"].values():
        stages = one["stages"]
        wrong += stages != night["truth"]["stages"][: len(stages)] or len(stages) < len(night["truth"]["stages"]) - 1
    return float(wrong)


def same_again() -> float:
    """1 if the same night recorded again through every device gives the same five files."""
    first = {name: one["digest"] for name, one in every_device()["devices"].items()}
    with engine.recorded_devices(SEED) as (folder, _):
        again = {path.stem: hashlib.sha256(path.read_bytes()).hexdigest() for path in sorted(folder.glob("*.edf"))}
    return float(first == again)
