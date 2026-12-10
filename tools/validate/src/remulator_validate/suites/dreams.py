"""Rows of the dreams suite: what a sleeper lives through in sleep, and the trace it leaves.

At each moment of sleep the engine holds one of three things, which no recording shows outright:
nothing, an experience whose content would be lost on waking, or one that would be recalled. It is
drawn from the stage of the moment, the hour of the night and the sleeper's readiness to recall.

First, the class of report by the stage a scorer gives the moment, against the DREAM database's table
of 1,550 awakenings: each share must fall inside the interval the table itself is known to, its share
and 1.96 standard errors to either side. Sleepers of 25, 45 and 70 are asked every five minutes, from
the first half hour on, without being woken.

Then the hour: in N2 and N3 more is recalled later in the night, and in REM the hour makes no sure
difference. And a sleeper who recalls dreams readily recalls more.

Then the sleeper is called awake every twenty minutes and asked, as in a study of serial awakenings,
and the night changes with each call: what is told from N2 and from REM must still match the table,
and a dream told from REM must more often be long and lived through than one told from N2.

A dream in REM can turn lucid, mostly late in the night, and a sleeper who was asked to signal it moves
the eyes left, right, left, right: a simple detector must find those signals on a frontal band, and find
almost nothing where none was given.

A question put while the dream is lucid is answered rightly, wrongly, not clearly or not at all, as
often as in the four laboratories that first did it: over many questions, each share inside the interval
of the study's own 158.

Clicks aimed at each slow oscillation of deep sleep: in phase with its up state they call up more slow
oscillations, and with them more of the spindles that ride them; out of phase they change nothing.

Last, the trace: less power under 4 Hz at the back of the head while something is lived. A simple rule
(that power at the hindmost channel over that at the foremost) must tell a moment with an experience from
one without well above chance on a sleep laboratory's montage, and must not on a forehead band, which
has nothing at the back of the head.
"""

from .. import dreams
from .registry import REGISTRY, RunContext

suite = REGISTRY.suite("dreams")

for _stage, _name in (("N1", "n1"), ("N2", "n2"), ("N3", "n3"), ("R", "rem")):
    for _lived, _what, _said in ((dreams.RECALLED, "recalled", "an experience recalled"), (dreams.NONE, "none", "no experience")):

        def _measure(context: RunContext, stage: str = _stage, lived: int = _lived) -> float:
            return dreams.share(context.quick, stage, lived)

        suite.row(f"dreams.report.{_name}.{_what}", f"Of moments scored {_stage}: the share that report {_said}")(_measure)


@suite.row("dreams.later.nrem", "In N2 and N3: the share recalled in the second half of the night over that in the first")
def _later_nrem(context: RunContext) -> float:
    return dreams.later(context.quick, ("N2", "N3"))


@suite.row("dreams.later.rem", "In REM: the share recalled in the second half of the night over that in the first")
def _later_rem(context: RunContext) -> float:
    return dreams.later(context.quick, ("R",))


@suite.row("dreams.readiness", "In N2: the share recalled by sleepers who nearly always recall a dream, over that by sleepers who hardly ever do")
def _readiness(context: RunContext) -> float:
    return dreams.readiness(context.quick)


for _stage, _name in (("N2", "n2"), ("R", "rem")):

    def _woken(context: RunContext, stage: str = _stage) -> float:
        return dreams.woken_share(context.quick, stage, dreams.RECALLED)

    suite.row(f"dreams.woken.{_name}.recalled", f"Called awake every 20 minutes, from {_stage}: the share that tell a dream")(_woken)


@suite.row("dreams.woken.story", "Of dreams told: the share told as lived through, seen and heard, from REM over that from N2")
def _woken_story(context: RunContext) -> float:
    return dreams.woken_shape(context.quick, "story")


@suite.row("dreams.woken.long", "Of dreams told: the share told as long, from REM over that from N2")
def _woken_long(context: RunContext) -> float:
    return dreams.woken_shape(context.quick, "long")


for _outcome, _said in (("correct", "answered rightly"), ("incorrect", "answered wrongly"), ("unclear", "answered not clearly"), ("none", "not answered")):

    def _answer(context: RunContext, outcome: str = _outcome) -> float:
        return dreams.answer_share(context.quick, outcome)

    suite.row(f"dreams.answer.{_outcome}", f"Of questions put while a dream is lucid: the share {_said}")(_answer)


for _loop, _phase in (("up", "in phase"), ("down", "out of phase")):
    for _what, _said in (("slowWaves", "slow waves"), ("spindles", "spindles")):

        def _looped(context: RunContext, loop: str = _loop, what: str = _what) -> float:
            return dreams.looped(context.quick, loop, what)

        suite.row(
            f"dreams.loop.{_loop}.{_what.lower()}",
            f"With clicks {_phase} with the slow oscillation: {_said} by the hour of NREM sleep, over the same nights without",
        )(_looped)


@suite.row("dreams.lucid.later", "Of lucid dreams: the share that begin in the second half of the night")
def _lucid_later(context: RunContext) -> float:
    return dreams.lucid_signals(context.quick)["late"]


@suite.row("dreams.lucid.found", "Of the left-right signals of lucid dreamers: the share a simple detector finds on the frontal band")
def _lucid_found(context: RunContext) -> float:
    return dreams.lucid_signals(context.quick)["found"]


@suite.row("dreams.lucid.false", "Detections of the signal where none was given, by the hour of REM sleep, on the frontal band")
def _lucid_false(context: RunContext) -> float:
    return dreams.lucid_signals(context.quick)["false"]


for _device, _place in (("psg", "a sleep laboratory, O2 over F4"), ("forehead-4", "a forehead band, TP10 over AF8")):
    for _kind in ("NREM", "REM"):

        def _zone(context: RunContext, device: str = _device, kind: str = _kind) -> float:
            return dreams.hot_zone(context.quick)[(device, kind)]

        _key = "lab" if _device == "psg" else "forehead"
        suite.row(
            f"dreams.hot_zone.{_key}_{_kind.lower()}",
            f"In {_kind}: how well power under 4 Hz at the back over the front tells an experience from none, on {_place} (area under the curve)",
        )(_zone)
