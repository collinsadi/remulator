"""The scoring rules, applied a second time.

The engine gives every 30-second epoch of a night a stage (W, N1, N2, N3 or R) and the number of the
rule that decided it, and marks which arousals a scorer would count. This module does the same again,
in other code, from the rules as docs/science/scoring-rules.md states them, to what the engine says
the rules read of the night: the alpha rhythm, the eyes, the tone of the chin muscle, slow waves,
spindles, vertex waves, eye movements and arousals. Where the two agree on every epoch, the engine
applies the rules as the page describes them.

    stages, rules, scored = score(evidence)

`evidence` is the parsed JSON that the night command writes with --evidence. Its own `stages`,
`rules` and `arousalScored` are the engine's answers and are not read here. The numbers that say
what a scorer can see are the page's, written out below; the one the evidence also carries, how
much larger a slow wave reads on the trace, must be the same as the page's.

The work is in three steps: read the night as a scorer would (what shows in each second, and the
events that count), cut it into epochs, and apply the rules: first the stages an epoch shows by
itself, then the rest in order of time, then R reaching back.
"""

import math
from dataclasses import dataclass
from typing import Any

import numpy as np

EPOCH_SECONDS = 30
HALF = EPOCH_SECONDS / 2

# What a scorer can see.
ALPHA_SEEN = 0.3  # alpha shows from this strength, against what the usual sleeper shows in relaxed wake
K_COMPLEX_MICROVOLTS = 60.0  # as the wave was drawn
SPINDLE_SECONDS = 0.5
SPINDLE_MICROVOLTS = 6.0
SLOW_WAVE_MICROVOLTS = 75.0  # as the wave reads on the trace
SLOW_WAVE_READS_LARGER = 30.0  # what the trace adds to the size a wave was drawn with
SLOW_WAVE_SHARE = 0.2
QUICK_DEGREES = 3.0
LOW_TONE_TIMES = 1.7  # chin tone is low up to this many times the level it falls to when slack
AROUSAL_SECONDS = 3.0
SLEEP_BEFORE_AROUSAL = 10  # seconds with no sign of wake and no other arousal
TIED_SECONDS = 1.0
ROLLING_FOLLOWS_WITHIN = 20.0  # seconds from the start of an arousal

# The kinds of eye movement, as the engine numbers them.
RAPID, ROLL, BLINK, GLANCE = 0, 1, 2, 3

# The events the rules walk through. Two at the same instant are taken in this order.
_MARKER, _QUICK, _AROUSAL = 1, 2, 3

_Verdict = tuple[str, int]  # a stage, and the number of the rule that decided it


# ---------------------------------------------------------------- what a scorer sees


@dataclass(frozen=True)
class _Seen:
    """What a scorer can see in one night: signs for each second, and the events that count."""

    wake: np.ndarray  # for each second: a sign of wake
    low_tone: np.ndarray  # for each second: chin tone is low
    rolling: np.ndarray  # for each second: the eyes are rolling slowly
    roll_start: np.ndarray  # when each slow eye movement begins
    roll_end: np.ndarray  # and ends
    slow_share: np.ndarray  # for each epoch: the share of it that large slow waves fill
    markers: np.ndarray  # when each K-complex or spindle that counts begins, in order
    quick: np.ndarray  # when each quick eye movement that counts toward R begins
    arousals: np.ndarray  # when each scored arousal begins
    scored: list[int]  # for each arousal of the night: 1 if it is scored

    @property
    def seconds(self) -> int:
        return len(self.wake)

    @property
    def epochs(self) -> int:
        return self.seconds // EPOCH_SECONDS


def _columns(evidence: dict[str, Any], name: str) -> dict[str, np.ndarray]:
    """The columns of one table of events."""
    table = evidence[name]
    count = int(table["count"])
    return {key: np.asarray(table["columns"][key], dtype=float)[:count] for key in table["names"]}


def _seconds_of(times: np.ndarray, seconds: int) -> np.ndarray:
    """The whole second each moment falls in, kept inside the night."""
    return np.clip(np.floor(times).astype(int), 0, seconds - 1)


def _look(evidence: dict[str, Any]) -> _Seen:
    """Read a night as a scorer would."""
    tone = np.asarray(evidence["tone"], dtype=float)
    eyes_open = np.asarray(evidence["eyesOpen"], dtype=float) > 0
    seconds = len(tone)
    epochs = seconds // EPOCH_SECONDS

    # Chin tone is low up to a little above the level this chin falls to when it is slack. That
    # level comes with the evidence, and is not measured over the night: what a night holds later
    # must not change what is scored before it.
    low_tone = tone <= float(evidence["slackTone"]) * LOW_TONE_TIMES

    # The eyes. A slow eye movement counts from its start to its end. A quick one, a glance or a
    # rapid eye movement, shows from 3 degrees; it speaks for R where chin tone is low in the second
    # it starts in, and for wake where it is not.
    eyes = _columns(evidence, "eyeMovements")
    rolls = eyes["kind"] == ROLL
    roll_start = eyes["start"][rolls]
    roll_end = roll_start + eyes["duration"][rolls]
    rolling = np.zeros(seconds, dtype=bool)
    for first, last in zip(_seconds_of(roll_start, seconds), _seconds_of(roll_end, seconds), strict=True):
        rolling[first : last + 1] = True
    size_squared = eyes["dx"] * eyes["dx"] + eyes["dy"] * eyes["dy"]
    shows = ((eyes["kind"] == RAPID) | (eyes["kind"] == GLANCE)) & (size_squared >= QUICK_DEGREES * QUICK_DEGREES)
    quick_all = eyes["start"][shows]
    slack = low_tone[_seconds_of(quick_all, seconds)] if seconds else np.zeros(0, dtype=bool)
    quick = quick_all[slack]

    # K-complexes and spindles, before any is tied to an arousal.
    waves = _columns(evidence, "slowWaves")
    wave_end = waves["start"] + waves["duration"]
    k_complex = waves["amplitude"] >= K_COMPLEX_MICROVOLTS
    spindles = _columns(evidence, "spindles")
    spindle_start = spindles["start"][(spindles["duration"] >= SPINDLE_SECONDS) & (spindles["amplitude"] >= SPINDLE_MICROVOLTS)]

    # The signs of wake. With alpha: open eyes, or alpha that shows. Without, wake is read from the
    # eyes. The night begins awake. A quick eye movement while the chin is not slack says wake. The
    # start of a slow rolling, a vertex wave, a spindle, a slow wave of 60 microvolts (tied to an
    # arousal or not) or a quick eye movement with the chin slack says sleep. The signs are taken in
    # the order of their own times, and a second shows what the last sign up to its end says; open
    # eyes make it wake whatever else comes in it.
    strength = float(evidence["alphaStrength"])
    if strength >= ALPHA_SEEN:
        wake = eyes_open | (np.asarray(evidence["alpha"], dtype=float) * strength >= ALPHA_SEEN)
    else:
        asleep_at = [roll_start, _columns(evidence, "vertexWaves")["start"], spindle_start, waves["start"][k_complex], quick]
        signs = [(float(time), True) for time in quick_all[~slack]]
        signs += [(float(time), False) for times in asleep_at for time in times]
        signs.sort()  # by time; of two at the same instant, the one that says wake comes last
        wake = np.zeros(seconds, dtype=bool)
        awake = True
        following = 0
        for second in range(seconds):
            while following < len(signs) and signs[following][0] < second + 1:
                awake = signs[following][1]
                following += 1
            awake = awake or bool(eyes_open[second])
            wake[second] = awake

    # An arousal is scored if it lasts 3 seconds, no sign of wake shows in the 10 seconds before
    # it, and 10 seconds have passed since the last arousal ended, scored or not.
    arousals = _columns(evidence, "arousals")
    scored = []
    last_end = -math.inf
    for start, duration in zip(arousals["start"], arousals["duration"], strict=True):
        second = math.floor(start)
        asleep = (
            start >= SLEEP_BEFORE_AROUSAL
            and start - last_end >= SLEEP_BEFORE_AROUSAL
            and not wake[second - SLEEP_BEFORE_AROUSAL : second].any()
        )
        last_end = max(last_end, start + duration)
        scored.append(1 if duration >= AROUSAL_SECONDS and asleep else 0)
    counted = arousals["start"][np.asarray(scored, dtype=bool)]

    # A K-complex is tied to an arousal that begins while it lasts or less than a second after its
    # end, and then counts for nothing. A spindle is never tied.
    untied = [
        start
        for start, end in zip(waves["start"][k_complex], wave_end[k_complex], strict=True)
        if not ((counted >= start) & (counted < end + TIED_SECONDS)).any()
    ]
    markers = np.sort(np.concatenate([np.array(untied, dtype=float), spindle_start]))

    # How much of each epoch slow waves fill: those of 75 microvolts as read, each for the part of
    # it that lies in the epoch. The shares are added up wave by wave in the order of the table, as
    # the engine adds them, so that an epoch on the edge of a fifth falls the same way.
    slow_share = np.zeros(epochs)
    large = waves["amplitude"] + SLOW_WAVE_READS_LARGER >= SLOW_WAVE_MICROVOLTS
    for start, end in zip(waves["start"][large], wave_end[large], strict=True):
        for epoch in range(math.floor(start / EPOCH_SECONDS), min(math.floor(end / EPOCH_SECONDS), epochs - 1) + 1):
            overlap = min(end, (epoch + 1) * EPOCH_SECONDS) - max(start, epoch * EPOCH_SECONDS)
            if overlap > 0:
                slow_share[epoch] += overlap / EPOCH_SECONDS

    return _Seen(
        wake=wake,
        low_tone=low_tone,
        rolling=rolling,
        roll_start=roll_start,
        roll_end=roll_end,
        slow_share=slow_share,
        markers=markers,
        quick=quick,
        arousals=counted,
        scored=scored,
    )


# ---------------------------------------------------------------- epoch by epoch


@dataclass(frozen=True)
class _Epoch:
    """One epoch of a night, as the rules need it."""

    start: float
    wake_seconds: int
    last_wake: int | None  # the last second of the night's seconds in it that shows wake
    low_tone: bool  # chin tone is low for more than half of it
    slow_share: float
    events: tuple[tuple[float, int], ...]  # (time, kind) of each K-complex or spindle, quick eye movement and arousal that begins in it, in order
    eyes_roll: bool  # the eyes roll in some second of it
    roused_then_rolling: tuple[float, ...]  # when each arousal of it begins that is followed by rolling eyes

    @property
    def middle(self) -> float:
        return self.start + HALF

    @property
    def end(self) -> float:
        return self.start + EPOCH_SECONDS

    def times(self, kind: int) -> list[float]:
        return [time for time, what in self.events if what == kind]


def _split(seen: _Seen) -> list[_Epoch]:
    """Cut a night into its epochs."""
    events: list[list[tuple[float, int]]] = [[] for _ in range(seen.epochs)]
    for times, kind in ((seen.markers, _MARKER), (seen.quick, _QUICK), (seen.arousals, _AROUSAL)):
        for time in times:
            epoch = math.floor(time / EPOCH_SECONDS)
            if 0 <= epoch < seen.epochs:
                events[epoch].append((float(time), kind))

    def rolling_follows(arousal: float) -> bool:
        """The eyes roll at some time from the start of an arousal until 20 seconds after that start."""
        return bool(((seen.roll_end > arousal) & (seen.roll_start < arousal + ROLLING_FOLLOWS_WITHIN)).any())

    epochs = []
    for index, found in enumerate(events):
        first, last = index * EPOCH_SECONDS, (index + 1) * EPOCH_SECONDS
        found.sort()
        shown = np.flatnonzero(seen.wake[first:last])
        epochs.append(
            _Epoch(
                start=float(first),
                wake_seconds=len(shown),
                last_wake=first + int(shown[-1]) if len(shown) else None,
                low_tone=int(seen.low_tone[first:last].sum()) > HALF,
                slow_share=float(seen.slow_share[index]),
                events=tuple(found),
                eyes_roll=bool(seen.rolling[first:last].any()),
                roused_then_rolling=tuple(time for time, kind in found if kind == _AROUSAL and rolling_follows(time)),
            )
        )
    return epochs


# ---------------------------------------------------------------- the rules


def _between_markers(epoch: _Epoch) -> float:
    """The seconds of an epoch between two K-complexes or spindles that follow each other with no eye movement between them."""
    total = 0.0
    last: float | None = None
    for time, kind in epoch.events:
        if kind == _QUICK:
            last = None
        elif kind == _MARKER:
            if last is not None:
                total += time - last
            last = time
    return total


def _alone(epoch: _Epoch) -> _Verdict | None:
    """The stage an epoch shows by itself, if it shows one: W, N3, definite R, or the N2 of rule 12."""
    if epoch.wake_seconds > HALF:
        return "W", 0
    if epoch.slow_share >= SLOW_WAVE_SHARE:
        return "N3", 6
    if epoch.low_tone and epoch.times(_QUICK):
        if not epoch.times(_MARKER):
            return "R", 7
        # Quick eye movements beside K-complexes or spindles: N2 if the time between those is more
        # than half the epoch, and R if not.
        return ("N2", 12) if _between_markers(epoch) > HALF else ("R", 13)
    return None


@dataclass(frozen=True)
class _Carried:
    """What an epoch hands to the next.

    `stage` is what sleep is as the epoch ends: N1, N2, N3 (N2 that goes on straight after N3) or R;
    W only before the first epoch. `n1_rule` is the rule an N1 epoch carries: 1 at sleep onset,
    after a W epoch and once an epoch has ended in N2; 2 once an arousal has interrupted N2 or N3;
    11 once R has ended without a K-complex or spindle. `n2_rule` is the rule an epoch carries that
    N2 comes into and that stays N2: 4 after an N2 epoch, 10 after R, and 3 after an epoch of N1 or
    W, or of N3 with an arousal in it, in which a K-complex or spindle began N2.
    """

    stage: str = "W"
    n1_rule: int = 1
    n2_rule: int = 4


def _past(epoch: _Epoch, verdict: _Verdict, carried: _Carried) -> _Carried:
    """What an epoch that showed its stage by itself hands on."""
    stage, rule = verdict
    if stage == "W":
        # Sleep after wake starts as N1. A K-complex or spindle in the second half of the epoch,
        # after its last second of wake, has already begun N2.
        awake_until = epoch.start if epoch.last_wake is None else epoch.last_wake + 1
        late = any(time >= epoch.middle and time >= awake_until for time in epoch.times(_MARKER))
        return _Carried("N2", 1, 3) if late else _Carried("N1", 1)
    if stage == "N3":
        # Sleep goes on as N2. An arousal leaves N1 behind it, until a K-complex or spindle begins N2 again.
        after = _Carried("N3", 1)
        for _, kind in epoch.events:
            if kind == _AROUSAL:
                after = _Carried("N1", 2)
            elif kind == _MARKER and after.stage == "N1":
                after = _Carried("N2", 1, 3)
        return after
    if stage == "R":
        # Definite R hands on R. After its last eye movement, a K-complex or spindle hands on N2,
        # and an arousal after that interrupts it as anywhere. An arousal that finds R still
        # going, and is followed by rolling eyes, hands on N1 by rule 11.
        last_quick = max(epoch.times(_QUICK))
        after = _Carried("R", carried.n1_rule)
        for time, kind in epoch.events:
            if time <= last_quick:
                continue
            if kind == _MARKER:
                after = _Carried("N2", 1, 10)
            elif kind == _AROUSAL and after.stage == "N2":
                after = _Carried("N1", 2)
            elif kind == _AROUSAL and after.stage == "R" and time in epoch.roused_then_rolling:
                after = _Carried("N1", 11)
        return after
    return _Carried("N2", 1)  # the N2 of rule 12


def _out_of_r(epoch: _Epoch, carried: _Carried) -> tuple[_Verdict, _Carried]:
    """An epoch that R runs into, and that showed no stage by itself: does R end in it?"""
    markers = epoch.times(_MARKER)
    if any(time < epoch.middle for time in markers):
        # Rule 10: a K-complex or spindle in the first half ends R in N2.
        return ("N2", 10), _Carried("N2", 1)
    # A K-complex or spindle anywhere else in the epoch hands on N2.
    if not epoch.low_tone or epoch.roused_then_rolling:
        # Rule 11: chin tone is low for half the epoch or less, or the eyes roll after an arousal.
        return ("N1", 11), _Carried("N2", 1, 3) if markers else _Carried("N1", 11)
    # Rule 8: R runs on. An arousal alone does not end it.
    return ("R", 8), _Carried("N2", 1, 10) if markers else _Carried("R", carried.n1_rule)


def _light(epoch: _Epoch, carried: _Carried) -> tuple[_Verdict, _Carried]:
    """N1 or N2: an arousal turns N2 into N1, a K-complex or spindle turns N1 into N2, and the epoch takes whichever fills more of it."""
    in_n2 = came_in_n2 = carried.stage in ("N2", "N3")
    n1_rule = carried.n1_rule
    seconds_in_n2 = 0.0
    at = epoch.start
    begun = False
    for time, kind in epoch.events:
        if kind == _QUICK:
            continue
        if in_n2:
            seconds_in_n2 += time - at
        at = time
        if kind == _AROUSAL:
            if in_n2:
                n1_rule = 2  # an arousal has interrupted N2 or N3
            in_n2 = False
        else:
            begun = begun or not in_n2
            in_n2 = True
    if in_n2:
        seconds_in_n2 += epoch.end - at

    verdict: _Verdict
    if seconds_in_n2 > HALF:
        if begun or not came_in_n2:
            verdict = ("N2", 3)  # N2 began inside the epoch
        else:
            verdict = ("N2", 5 if carried.stage == "N3" else carried.n2_rule)
    else:
        verdict = ("N1", n1_rule)
    if in_n2:
        # N2 goes on into the next epoch: by rule 4 out of an N2 epoch, by rule 3 out of an N1 epoch.
        return verdict, _Carried("N2", 1, 4 if verdict[0] == "N2" else 3)
    return verdict, _Carried("N1", n1_rule)


def _reach_back(epochs: list[_Epoch], verdicts: list[_Verdict]) -> None:
    """Rule 9: R reaches back from each definite R epoch over the light sleep just before it, one whole epoch at a time."""
    for index in range(1, len(epochs)):
        if verdicts[index] not in (("R", 7), ("R", 13)):
            continue
        # It does not start if the first event of the definite R epoch is a K-complex, a spindle or an arousal.
        if epochs[index].events and epochs[index].events[0][1] != _QUICK:
            continue
        for before in range(index - 1, -1, -1):
            epoch = epochs[before]
            if verdicts[before][0] not in ("N1", "N2") or not epoch.low_tone:
                break
            if epoch.times(_MARKER) or epoch.times(_AROUSAL) or epoch.eyes_roll:
                break
            # An epoch that follows one with a K-complex or spindle in its second half stays as it is.
            if before > 0 and any(time >= epochs[before - 1].middle for time in epochs[before - 1].times(_MARKER)):
                break
            verdicts[before] = ("R", 9)


def _decide(seen: _Seen) -> tuple[list[str], list[int]]:
    """Apply the rules to what a scorer sees."""
    epochs = _split(seen)
    verdicts: list[_Verdict] = []
    carried = _Carried()
    for epoch in epochs:
        shown = _alone(epoch)
        if shown is not None:
            verdict, carried = shown, _past(epoch, shown, carried)
        elif carried.stage == "R":
            verdict, carried = _out_of_r(epoch, carried)
        else:
            verdict, carried = _light(epoch, carried)
        verdicts.append(verdict)
    _reach_back(epochs, verdicts)
    return [stage for stage, _ in verdicts], [rule for _, rule in verdicts]


def score(evidence: dict[str, Any]) -> tuple[list[str], list[int], list[int]]:
    """Score a night from what the rules read of it.

    Returns the stage of every epoch, the number of the rule that decided each, and for each arousal
    of the night's table 1 if a scorer would count it and 0 if not. Raises ValueError if the
    evidence was made with another allowance for the size of a slow wave than the page states.
    """
    reads_larger = evidence.get("slowWaveReadsLarger")
    if reads_larger is not None and reads_larger != SLOW_WAVE_READS_LARGER:
        raise ValueError(
            f"the evidence adds {reads_larger:g} microvolts to the size of a slow wave; the rules as written add {SLOW_WAVE_READS_LARGER:g}"
        )
    seen = _look(evidence)
    stages, rules = _decide(seen)
    return stages, rules, seen.scored
