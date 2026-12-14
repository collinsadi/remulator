# Decisions

What was decided while building Remulator, why, and what else was considered. Each entry stands alone. The newest are at the bottom.

## Node 24, and nothing older than 22.18

6 December 2026

**Decided.** Node 24.20.0 is the pinned version (`.node-version`, and the `volta` field of `package.json`). `engines` accepts 22.18 or newer.

**Why.** The test runner needs Node 22.12 or newer. The engine's command line is TypeScript that Node runs directly, with the types
stripped, which needs 22.18. Node 24 is a long-term-support line, kept up until April 2028, and static hosts build on it.

**Also considered.** Node 22 as the pin: it is already in maintenance. Node 26: it became the newest long-term-support line a few weeks
before this was written. `engines` allows it, and it can become the pin once the toolchain has settled on it.

## Exact versions, and TypeScript 6

6 December 2026

**Decided.** Every dependency is pinned to an exact version, with no ranges. `.npmrc` sets it for new installs and a unit test fails if a
range slips in. TypeScript stays at 6.0.3.

**Why.** A build made next month should be the build made today. TypeScript 7 is out, but the lint tooling in use
(`typescript-eslint` 8.74) supports TypeScript below 6.1 only, and lint that understands types is worth more here than the newer compiler.

**Also considered.** TypeScript 7 with lint that does not read types. It will be taken up when the lint tooling supports it.

## The engine's core gives the same bits on every machine

6 December 2026

**Decided.** A lint rule covers `packages/engine/src`, the command line apart. It refuses the clock, `Math.random`, formatting by locale,
the `**` operator, anything from a browser or from Node, and these functions of `Math`: `sin`, `cos`, `tan`, `asin`, `acos`, `atan`,
`atan2`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`, `exp`, `expm1`, `log`, `log1p`, `log2`, `log10`, `pow`, `cbrt`, `hypot`. A unit
test proves the rule on a sample that breaks it in every way. The engine will carry its own versions of the functions it needs, built from
addition, subtraction, multiplication, division and square root.

**Why.** A night is meant to be the same file, byte for byte, on every machine: that is what lets a link reopen the same night, and what
lets a jump into the middle of a night be tested against playing through to it. The language defines `+ − × ÷` on doubles exactly, and
square root is correctly rounded by every processor. It leaves the functions listed above to each implementation, and browsers differ in
the last bit.

**Also considered.** Using `Math` as it is and testing across browsers: that finds the problem late and leaves no fix short of rewriting.
A WebAssembly kernel: it also gives exact results, and it is kept in reserve for speed, not needed for correctness.

## The stage draws only when something has changed

6 December 2026

**Decided.** The 3D stage is a plain module with a small handle (`invalidate`, `setMotion`, `onFrame`, `capture`, `dispose`). The page hands
it a canvas; nothing in it decides what to show. It is drawn with three.js r187 and its WebGPU renderer, which falls back to WebGL 2. A
frame is drawn only when something asks for one, and never while the scene is at rest. The library loads apart from the page. The page
shows a still at once, and the live scene fades in over it.

The still is drawn by the live scene itself (`npm run poster`), 2.4 times as wide as it is tall. The camera keeps its vertical field of
view in any window narrower than that and its horizontal one in any window wider, so the still, cropped to cover a window, is what the
camera sees in it. The end-to-end run compares the two.

Where a browser has no WebGPU, the renderer is told to use WebGL 2 from the start. Asking for WebGPU first and falling back logs a warning,
and the page is held to an empty console.

**Why.** A laptop without a fan throttles under a scene that redraws for no reason. A still that is taken from the scene cannot drift away
from it. A page that is usable before a megabyte of 3D code arrives is a faster page.

**Also considered.** A React renderer for three.js: it puts a second reconciler on the path of every frame, for a scene the interface does
not need to describe. A poster painted by hand: it would have to be kept in step with the scene by eye.

## Controls are built with Liquid Glass UI

6 December 2026

**Decided.** The controls (buttons, groups of buttons, tabs, sliders, switches, menus, the slide control) are built with Liquid Glass UI.
The kit is not a package: its folder is copied into `app/src/components/liquid-glass` at a pinned commit and is never edited. It is left
out of lint and formatting, and checked for types only. To update it, the whole folder is copied again at a new commit. With it come
Tailwind CSS v4, in place of hand-written stylesheets, and the UI SDK library for keyboard, focus and ARIA, at the exact version the kit
pins.

Panels that hold data (traces, tables, readouts) are not glass. They are plain elements on an opaque or frosted ground, which is also the
kit's own rule.

**Why.** The kit draws real refracting glass with spring physics, puts real buttons, sliders and dialogs underneath it, follows reduced
motion throughout, and stops drawing completely when nothing moves. Its look lives in exact shader constants and spring values, which is
why it is copied verbatim and customised only through props and classes.

**What it costs.** Every module of the kit, with the part of the behaviour library it uses, is 73 kB gzipped, loaded as it is needed. The
kit and its behaviour library are both young, so the keyboard and the accessibility checks are run on every screen with the glass on and
with it off.

**Also considered.** Glass made with CSS `backdrop-filter`: cheaper, with blur but no refraction. It remains as the plain look, below.

## The glass reads a copy of the scene

6 December 2026

**Decided.** Under the 3D scene lies a plain 2D canvas. Each finished frame is copied into it, in the same task that drew the frame, at one
copy pixel for each CSS pixel. The glass kit reads that copy; the scene's own canvas is marked for the kit to skip. Glass that floats over
the scene repaints while the scene is moving and is left alone while it rests. With the plain look on, no copy is made.

**Why.** The kit bends a picture of the page that it paints itself, canvases included. A canvas drawn with WebGPU holds its picture only
until the frame has been shown: read at any other moment, it is empty. The copy is always readable.

**Measured.** An Apple M4 laptop without a fan, Chrome 157, WebGPU, a window of 1440 × 900 at two device pixels for each CSS pixel, six
glass surfaces (a dock, a transport bar, four round buttons) over a scene that never stops moving, 30 seconds each:

| Controls                      | Frames a second | Frame time, 95th centile | Script time a frame, mean (95th centile) |
| ----------------------------- | --------------- | ------------------------ | ---------------------------------------- |
| None                          | 60.0            | 17.7 ms                  | 0.70 ms (1.00)                           |
| Plain look                    | 60.0            | 17.7 ms                  | 0.66 ms (0.90)                           |
| Glass, not repainting         | 60.0            | 17.6 ms                  | 0.61 ms (0.80)                           |
| Glass, repainting every frame | 60.0            | 17.6 ms                  | 1.29 ms (2.20)                           |

`npm run bench:glass` repeats the measurement.

**Also considered.** Tinted glass, which reads no backdrop: it is the fallback for a machine that cannot afford the repaint. Drawing the
glass inside the 3D renderer: that is a second implementation of the glass to keep in step with the kit.

## A plain look for anyone who asks for less glass

6 December 2026

**Decided.** Before anything is drawn, the site looks at three settings of the visitor's system (`prefers-reduced-transparency: reduce`,
`prefers-contrast: more`, `forced-colors: active`) and at the visitor's own choice, kept in the browser. If any asks for it, the glass kit
is kept from getting a drawing context. Each of its components then keeps the plain CSS look it was written to fall back to, and the site's
own styles make every such surface opaque, with an edge. The visitor's choice wins over the system in both directions.

**Why.** The kit follows reduced motion, but it takes no notice of those three settings, and once its glass draws it hides the element's
own background and border. A control could lose its edge exactly where an edge was asked for.

**Also considered.** Editing the kit to read the settings: that breaks the rule that the copy is verbatim, and every update would undo it.
Switching the glass off control by control: only the kit's lowest layer has such a switch, and the packaged components do not pass it on.

## One policy for the page, sent as headers and written into it

6 December 2026

**Decided.** What the built site may load and talk to is one list in `app/policy.ts`. It is sent as response headers by the host
(`vercel.json` is written from it) and by the local preview, and it is written into each built page. Scripts come from the site itself
and nowhere else, with nothing inline and nothing evaluated. The page may send requests only to itself; an origin is added when a feature
needs it, with a test. A unit test compares the host's configuration with the list, and the end-to-end run checks the header and the page.

The glass kit adds its styles to the page as inline blocks. Each is allowed by the hash of its exact contents, collected from the built
pages by `npm run policy`. The end-to-end run fails if a page holds a style block that the policy does not name.

**Why.** A policy written into a page governs the page, but a Worker takes its policy from the response that delivered its script. The
engine will run in a Worker, so the header is the copy that counts there; the copy in the page keeps a build on any other static host
covered. The kit's style blocks are constants, so a hash names each one exactly.

**Also considered.** Allowing all inline styles: it is simpler, and it gives away the protection for the one kind of injection the kit
makes easy to rule out. A nonce: a static host cannot mint one for each response.

## Inter Tight, served by the site

6 December 2026

**Decided.** The typeface is Inter Tight, as a variable font served from the site itself. No font, script or style is requested from
another origin.

**Why.** It is the typeface of the Duet site, and a page that asks no third party for anything leaks nothing about its visitors.

**Also considered.** Onest, the typeface of the Duet app.

## A night is a score first, and its signals are made from the score block by block

6 December 2026

**Decided.** The engine works in two steps. The score is the whole night as data: the slow drivers, one value a second, and every
event with its time, size and place. It takes a fraction of a second. The signals are made from the score on demand, four seconds at a
time. Each source of ongoing activity has white noise keyed by the night's seed and by the sample's place in the night. For a block,
eight seconds of that noise are transformed, shaped to the spectrum of the sleeper's state, and brought back; events are then drawn on
top in the time domain at their exact moments. A shaping is tapered so that it reaches no further than a second and a half each way,
which makes two neighbouring blocks agree exactly where they overlap, and the first half second of a block is cross-faded with the
block before it.

**Why.** Three promises follow from it without any bookkeeping: the same night always gives the same samples, a stretch reached by a
jump is identical to the same stretch reached by playing, and nothing is carried from block to block that could differ. All three are
tested by comparing hashes of samples made in different orders.

**Also considered.** Noise through filters that keep their state: it needs either playing through from the start or a lead-in before
every stretch, and the lead-in would have to be long for the slowest activity. Independent chunks overlapped and added: the seams show
in the spectrum.

## Nothing in a night looks ahead

6 December 2026

**Decided.** Every event is settled at its own moment, from the night up to that moment and nothing after it. The state of a second
is reached over that second, from the state of the second before. A device's filters look only backward, and each block is filtered
from rest over a lead-in of the eight seconds before it. Where an earlier draft looked ahead (a slow wave judged to stand alone by what
followed it, sawtooth waves placed before a burst of eye movements that was decided later, eyes opening by the length of an awakening
still to come), the rule was turned round so that it reads the past only.

**Why.** A visitor can drop an event on the night: a sound, a wake-up call. The night is then taken up from the second of the event
and what follows is made again. If anything looked ahead, the event could change what had already been seen. A test adds a loud
sound at several moments and compares every event and every sample of every channel before it: none changes. Events added in any
order give the same night as all of them given at once. The stages are a scorer's reading of the night, and one rule of scoring
reads on: what that leaves open is in "What a later event may change of the stages already scored" below.

**Also considered.** Recomputing a margin before each event: it hides the problem and shows the visitor a past that flickers.

## Sources in the head, heard through a lens

6 December 2026

**Decided.** The engine makes sources, not channels: fifteen patches of cortex under the usual sites (two at the frontal pole, three
frontal, three central, three parietal, two occipital, two temporal), the direction of the eyes, eight muscles, the heart, the breath.
A device is a description: where its electrodes are and what its amplifier does. The lens works out, once for a device, how much of
each source each channel hears, through a head of four concentric shells whose series is summed exactly (checked against MNE-Python to
0.5% and against brute force to 1e-13). The eyes are two dipoles in the same head, taken as one conductor. A muscle is heard by how
near it is. Sizes of events are given as a lab reads them (a slow wave at F4 against M1, a spindle at C4 against M1) and worked back
through the head to the strength of the source.

**Why.** Changing the device, or moving it on the head, must not make a new night. With sources and a lens it cannot: the night is
the same, and only the listening changes. Giving sizes at the lab's own derivations keeps every published amplitude usable as it is.

**Also considered.** Making channels directly: every device would need its own model of the night. More patches: the lab montage and
the real nights it is compared with cannot tell more apart, and each patch costs time in every block.

## The scoring rules judge a slow wave as it reads on the trace

6 December 2026

**Decided.** The rule for N3 counts slow waves of 75 microvolts or more. The engine adds 30 microvolts to the size a wave was drawn
with before it applies the rule.

**Why.** A scorer measures the trace, and on the trace the background adds to the wave. Measured on the frontal channel of the lab
montage, a wave reads 29 microvolts larger than drawn in light sleep and more in deep sleep. With the drawn size, a third of the
epochs the rules called N2 were called N3 by an automatic stager trained on human scoring, and its agreement with the truth was 0.74
(Cohen's kappa). With the trace size the same stager agrees at 0.78 to 0.82 on the same nights, and its hits and misses by stage are
those it has on real nights: nearly all of wake, N3 and REM, three quarters of N2, half of N1.

**Also considered.** Measuring every wave on the synthesized trace before scoring: exact, but the score would then need the signals,
and it is made before them. A larger allowance in deep sleep: there the rule is met many times over either way.

## The model is set against real nights measured the same way

6 December 2026

**Decided.** The numbers of the cortical background, where each rhythm and event shows on the head, the tone of the chin muscle and
the amplifier's noise are set by comparing simulated nights with real ones through one pipeline: the same spectra, the same stager, the
same detectors. The real nights are from the Bitbrain Open Access Sleep dataset (OpenNeuro ds005555, version 1.1.3, CC0). Only
measurements are kept; the recordings are deleted once measured. Where a first target for a detector had been taken from a paper that
used another detector, it is replaced by the range the same detector gives on the real nights: spindles a minute of N2 (0.5 to 4.1,
in place of 1.2 to 3.6), their peak-to-peak size as the detector reports it (35 to 70 microvolts, in place of 16 to 45), rapid eye
movements a minute of REM (0.5 to 3.0, in place of 3 to 20), chin tone in REM over N2 (0.4 to 0.85, in place of at most 0.5), and the
alpha rhythm in wake at the back over the front, against a mastoid (0.5 to 2.5, in place of at least 1.5).

**Why.** Counts belong to the detector: the same real night gives 0.9 or 4 spindles a minute depending on who counts. A simulated
night can only be compared with a real one when both are measured alike. The replaced targets were first guesses and were marked as
such; none had been met and then moved.

**Also considered.** Tuning each number to its own paper: the papers disagree with each other by more than the model is off. Keeping
a real recording in the repository for comparison: the measurements are enough, and they are small.

## A cheaper noise where many values are summed

6 December 2026

**Decided.** The white noise behind the cortex, the muscles and the amplifiers is even over its range instead of bell-shaped: four
values from each block of the keyed generator, with no further work.

**Why.** It is the largest single cost of a block, and it goes into a transform or a filter, whose sums are bell-shaped whatever
each value is. Events and the slow drivers keep the bell-shaped numbers, where the shape of a single draw matters.

**Also considered.** Fewer rounds of the generator: it would change every number of every night for a smaller gain.

## What the compass found first, and what was done about it

6 December 2026

**Decided.** A classifier is trained to tell simulated epochs from real ones, on some 320 features measured the same way on both
(`docs/validation/compass/`). Its first reading leaned almost wholly on one thing: real channels are far more alike than the
simulated ones were. Between F3 and F4, real nights show a coherence of 0.56 to 0.78 in every band; the simulation showed 0.22 to
0.52. Four things were changed, each for a physical reason and not to move the number:

- The alpha rhythm is mostly common to both sides of the head, more of every rhythm is shared between patches, and the background
  stays alike over a longer reach at high frequencies.
- Noise belongs to electrodes, not to channels. Two channels measured against the same mastoid share that electrode's noise.
- Each electrode's potential wanders slowly, as sweat and the settling of skin and gel make it. Real recordings below 1 Hz were
  three times as busy as the simulated ones.
- Slow waves and the slow background are largest at the frontal pole, where two patches were added, so the eye channels carry
  them as they do in real recordings.

The levels of the background were then set again against the real spectra, since channels that are more alike add up to more.

**Why.** An automatic stager forgives all of this: it agreed with the truth before and after. The compass does not, which is what
it is for. After the changes the classifier still tells the two apart (it would tell two laboratories apart), but what it leans on
moved from four or five spreads of the real nights to one or two, and it points at new things: coherence from the front of the head
to the back is now too high where it had been too low between the sides, the amplifier's noise is too high above 30 Hz, and real
wake has eye movements and fidgeting that the model lacks. Those are the next round.

**Also considered.** Adding one common signal to every channel: it would have raised the coherence between any two channels by the
same amount and fixed nothing about why they differed. Dropping coherence from the features: it is exactly what a reader of a sleep
record sees when two channels move together.

## The second round: alike from side to side, and spindles on the rise of a slow wave

6 December 2026

**Decided.** Three more changes to the engine, each from a measurement of real nights.

- **Rhythms are shared by zone, not by side.** After the first round the simulated channels were too alike from the front of the
  head to the back (coherence of the alpha band between C4 and O2: 0.5 to 0.7, against 0.3 in real nights) and still not alike enough
  from side to side (F3 and F4: 0.5, against 0.8). A shared rhythm is now common in small part to the whole head and for the rest to
  one zone of it (front, middle or back), which both sides share. The background counts two patches as nearer when they lie across
  the midline from each other than when they lie along it.
- **A slow wave has no corners.** It was drawn as two half-sines, which meet and end at an angle. An angle is a burst of fast
  activity. A detector that asks where in a slow wave the spindle band is fullest found it at the end of the wave, where the corner
  was. The wave is now two smooth humps eased to rest.
- **A K-complex is large, and usually carries a spindle.** K-complexes were drawn at 60 microvolts, where real ones measure 100
  to 200, so a detector found a third of the slow waves in N2 that it finds in real nights. They are now as large as the slow waves
  of deep sleep and half as large again. A fast spindle begins at the trough of a slow wave, so that it is fullest on the rise to the
  up state, and a K-complex carries one 72% of the time (Kokkinos and Kostopoulos 2011).

The amplifier's noise came down from 1.6 to 0.9 microvolts: real recordings fall away steeply above 30 Hz, and the simulated ones
were flat there.

**Why.** Two rows were added to the validation: the phase of a slow wave at which the spindle band peaks, and how tightly it keeps
to that phase. Real nights give -13 degrees (just before the positive peak) and 0.29. The simulation gave +57 degrees and 0.12, and
after these changes -9 degrees and 0.21. The stager's agreement with the truth rose with the lower noise (0.80, from 0.77).

**Also considered.** Making coupled spindles larger than others so that the detector finds them: there is no measurement behind
it. Leaving the corners and filtering the output: the corners are wrong at the source.

## The third round: one process for each patch, and a night that is less tidy

6 December 2026

**Decided.** Six changes, each from a table of the real nights' own measurements beside the simulation's.

- **One process for each patch of cortex.** The rhythms had noise of their own, shared across the head, so that channels were
  alike in the alpha band in a way they were not in the others. Real channels are about as alike in one band as in another: F4
  and C4 at 0.75, F3 and F4 at 0.73, C4 and O2 at 0.33, F4 and O2 at 0.19, from delta to beta. That is what the head and a shared
  reference do to any activity, whatever its frequency. So a patch now has one spectrum, its background with its rhythms on it,
  and patches are alike by nearness alone, with one reach at every frequency. The simulated channels come out at 0.70, 0.73, 0.43
  and 0.21. It also halves the noise to be made, and a night is recorded a fifth faster.
- **The lightest sleep looks like drowsy wake.** Epochs scored N1 had the steep spectrum of settled sleep. Now the background is
  flat until sleep settles, and spindles and K-complexes begin as it does, so that the label and the look of an epoch change
  together. Between settled N2 and N3 the background holds still and the slow waves do the changing.
- **The level of the background swells and ebbs** over seconds, partly over the whole head and partly in each patch. Half a
  minute of real trace has heavier tails than steady noise (excess kurtosis 0.6 to 2); the simulation had none.
- **K-complexes come about once a minute** (1.06 a minute in good sleepers, Forget and others 2011). Every slow wave that stood
  alone in light sleep had been made one, so the deeper part of N2 held five large waves a minute and a stager called it N3.
- **A slow wave leans to one side of the head,** by a share that differs from wave to wave. The two eye channels of real
  recordings agree less with each other in deep sleep than the simulated ones did.
- **The eyes of someone awake move behind closed lids.** The real eye channels are busiest in wake (18 microvolts between them,
  against 2.5 simulated). Quick, small, mostly sideways movements now come about fourteen times a minute until drowsiness settles
  them.

The background of deep sleep also follows the size of the sleeper's slow waves, so an older sleeper has less of both.

**Why.** After the second round a classifier still told real from simulated on the coherence of F4 and C4 alone. Reading all the
coherences in one table showed that the fault was in the idea (rhythms shared by zone), not in a number. With these changes an
automatic stager agrees with the truth as well as before (kappa 0.80 on three nights) on a signal that is harder to tell from a
recording.

**What a first try got wrong.** The swell was first set to match the kurtosis of real epochs in full (a spread of 0.34). A stager
then lost one REM epoch in ten to N2: a broadband swell of that size is not how real traces come by their tails. It is set at 0.24,
and the simulation still has lighter tails than a recording (0.3 against 0.6 to 2). The rest belongs to events the model does not
make yet.

**Also considered.** Fitting a separate reach to each band: the real nights do not ask for it. Two more patches under the frontal
lobes, to carry more of the slow waves to the eye channels: left for when a forehead band is compared with its real counterpart.

## A recording is made by several threads

6 December 2026

**Decided.** The command that writes a night to a file hands stretches of five minutes to as many threads as the machine has
cores (up to eight), and writes each at its own place in the file.

**Why.** A record depends only on the night and on its own place in it, so the bytes are the same whoever makes them, and in
whatever order. A row of the validation records one night both ways and compares the files. On one thread an 8-hour recording of
the lab's 19 channels takes about 20 seconds; the target is 15.

**Also considered.** Faster single-thread synthesis alone: the third round took a fifth off, and more is possible, but not a half.

## The scoring rules are applied twice

6 December 2026

**Decided.** The stage of every epoch is worked out a second time, in Python, by code written from the page of rules
(`docs/science/scoring-rules.md`) before the engine's own code was read. The validation scores 200 nights both ways and requires the
same stage and the same rule number for every epoch.

**Why.** One implementation of a rule cannot show that it is the rule. The first comparison agreed on 98% of stages and 68% of rule
numbers, and every difference was traced to its cause. Most were the page saying less than the code did: the order in which the
rules are tried, what happens inside an epoch of light sleep, what an epoch hands on to the next. The page now says all of it. Some
were the engine being wrong, and were mended:

- For a sleeper who shows no alpha rhythm, wake was read from the state of the simulation, which no recording holds. It is now read
  from the eyes, as the rule for such a sleeper has it: awake while the eyes are open or move quickly with the chin not slack, and
  asleep from the first slow rolling of the eyes, vertex wave, spindle or large slow wave. A stretch of wake with the eyes closed
  and still is now missed in such a sleeper, as a scorer would miss it; the stages still agree with the sleeper's true state in
  97.5% of epochs, against 99% in a sleeper with alpha.
- A K-complex or spindle anywhere in an epoch of wake made the next epoch N2, even one that came before the awakening. Only one
  late in the epoch, after its last second of wake, does.
- An arousal that a scorer would not count (less than 10 seconds of sleep before it) still ended N2. Only a scored arousal acts.
- The eyes counted as rolling for three seconds before and after a slow movement, so that a movement that had ended before an
  arousal could count as following it.
- Several epochs carried the number of a rule that did not describe them. An epoch of R that holds a K-complex or spindle now has a
  rule of its own.

A second round, on the engine as mended, found three more:

- A spindle or a K-complex could begin later in the very second an arousal started, and so end at once the N1 the arousal should
  have left: one scored arousal in 27. The night is now made so that none begins once an arousal has.
- An arousal counted as sleep for the next one: in a sleeper who shows no alpha, two arousals seven seconds apart were both scored.
  An arousal is now scored only if ten seconds have passed since the last one ended.
- After a K-complex or spindle late in an epoch of R, an arousal did nothing unless the eyes rolled. It now interrupts the N2 that
  had begun, as it does anywhere.

The second reading agrees with the engine on every one of 192,000 epochs and 23,500 arousals, a quarter of the nights with sounds
in them.

**Also considered.** Keeping the hidden state for sleepers without alpha, and saying so on the page: it breaks the one promise the
labels make, that they come from what a recording shows.

## The share of spindles a detector finds is counted where a detector can look

6 December 2026

**Decided.** The row that asks what share of the engine's spindles a detector finds counts fast spindles in N2 of half a second and
10 microvolts or more that do not ride a slow wave of 60 microvolts or more. Its floor stays at one half.

**Why.** K-complexes were made as large as real ones, and most then carry a spindle on their rise. The detector asks for the spindle
band to hold a fifth of the power around a spindle, which it cannot on a wave of 130 microvolts. Counted over every spindle the row
fell from 0.60 to 0.48: not because fewer spindles could be seen, but because more of them now sat where the detector does not
look. It has the same blind spot on real nights.

**Also considered.** Lowering the floor: it would hide a real loss of the spindles that can be seen.

## How well an electrode touches the head is read from the night, and a band only listens

7 December 2026

**Decided.** Each electrode of a device has an impedance for every second of the night, worked out from the night's score, the
device and how it is worn, and from nothing else. It is a plain function: any second can be asked for without the seconds before,
and the page reads it without asking the engine for a signal.

What goes into it:

- **The kind of electrode.** A cup of gel sits near 4 kΩ all night. A patch of solid gel, a wet felt, dry fabric and dry pins each
  have a settled value, a value as they are put on, and a time to settle between the two. A felt also dries: its impedance grows
  by e every hour and a half.
- **The spot.** The skin differs from one place on the head to the next, by a factor drawn once for each place and night.
- **Hair.** How much lies under an electrode comes from how the sleeper's hair is worn, its kind, its density and its length. Sites
  on the forehead and behind the ears are bare, sites at the hairline are under the first of the hair, and the rest are in it. Each
  kind of electrode says how much a full head of hair costs it: nothing for a cup of gel, twice for pins, six times for fabric.
- **How the band sits.** A band is taken as a stiff ring. Worn higher, tilted or turned, all its electrodes move together, and one
  that rides up from the forehead comes into the hair. How hard it presses is what the wearer set, shifted by the band's size
  against the head's: loose is three times worse, tight a little better.
- **The sleeper.** An electrode that is lain on is pressed to the head; one on the side that is up is pulled away. Each time the
  sleeper turns over, a worn device rides a little up or down, and its electrodes have part of their settling to do again.

What a contact does to a channel:

- The device's own figures for noise and drift are taken to hold for electrodes that have settled on bare skin. Above that, an
  electrode's noise grows with the square root of its impedance and its slow wander in step with it.
- Mains hum is let in by the two contacts of a channel being unequal: the voltage the body carries, times the difference of the
  two impedances, over the amplifier's input impedance. A channel with a notch filter shows none of it.
- Each movement of the body knocks every electrode: a step in its potential that settles back over a second or two.
- The word shown (good, fair, poor, off) is the impedance as a share of the amplifier's input impedance, so a device made for dry
  electrodes calls good what a laboratory amplifier would call poor. An electrode that is off leaves its channels flat, or at the
  end of the converter's range, by device; a reference that is off takes every channel that uses it.

A laboratory's electrodes are glued on by a technologist. Nothing about how a band is worn applies to them.

**Why.** A device at home differs from a laboratory less in its electronics than in its contact: dry electrodes, hair, a band that
shifts, felts that dry. Leaving that out would make every device look as good as its amplifier. Making it a function of the score
keeps the rules the rest of the engine keeps: a jump equals playing, nothing looks ahead, and moving the band never makes the
night again.

**Where the numbers come from.** The ends are published: 5 kΩ or less for a laboratory, some hundreds of kilohms for a dry
electrode over coarse hair and about 23 kΩ between cornrows, felts that want wetting again after an hour or two, and the rule for
hum from unequal impedances. What lies between is this project's own and is marked so on the parameters page: the settling times,
what each kind of hair costs, what lying on an electrode does, and the sizes of the knocks. None of it was fitted to recordings,
because no open recordings give impedance beside the signal through a night.

**What is left out.**

- An electrode is a single resistance. Its capacitance, and with it the way a poor contact shapes the low frequencies, is not
  modelled.
- A band's electrodes land at the sites its channels name on every head. A real band has them a fixed distance apart, so they land
  a little differently on a small head and a large one.
- When a band rides up or down in the night its contact changes, but where it listens from does not: the shifts are of a few
  millimetres, far less than the distance between two sites.
- What an electrode that has come off shows is a stand-in. Real devices differ, and few say.

**Also considered.**

- Carrying the contact along as state, as a circuit would be simulated: it would break the equality of jumping and playing, and
  nothing in it needs the past beyond the times of the turns, which the score already holds.
- A hairline drawn as a curve on the head in place of sites named bare: more exact, and one more thing with no source. The sites
  of the catalogue's devices fall clearly on one side or the other.
- Noise that follows the physics of a resistor: thermal noise is far below what poor contacts show in practice, which comes from
  the skin and from movement. The rule used is a stand-in that grows as recordings do.

## A band beside a laboratory: what the real pairs changed, and what they still show

7 December 2026

**Decided.** The lens is set against real nights that were recorded twice at once, by a sleep laboratory and by a forehead band
with two dry electrodes near AF7 and AF8 against the left mastoid. The same night is simulated through the engine's copies of both
devices and measured by the same code. Six figures are rows of the lens suite, each asked to lie between the 10th and the 90th
percentile of the eight real nights. Four things in the engine were changed by what the pairs showed:

- **Slow waves are larger at the frontal pole.** On the real nights the band reads slow waves 3 to 27 percent larger than F3 and F4
  do, and the excess sits below 1.5 Hz: at 2 to 4 Hz the band reads a little less than the laboratory. The simulated band read them
  the same size. A slow wave or a K-complex is now 3.6 times as large in the two patches of cortex at the pole as over the rest of
  the front (2.2 before, shared with the background), which makes the band read them 7 percent larger. The size at F4, where a
  slow wave is measured, is unchanged, since every event is scaled to its size there.
- **The background above the slow waves is a little larger at the pole** (1.3 times). The real band holds 0.6 to 1 times the power
  of F3 from 6 to 30 Hz; the simulated one held 0.5 throughout.
- **A dry electrode wanders from second to second as well as slowly.** The difference of the band's two channels holds no
  reference, so what its slowest activity shows is the two electrodes on the forehead. Simulated, it lay under the real one below
  0.75 Hz and on it above. A wander of 5 microvolts over about a second, for dry electrodes, brings the two together from 0.25 to
  4 Hz.
- **A movement knocks an electrode all the way through, and the laboratory's too.** On the one real night whose band carried a
  motion sensor, the band's channels are thrown 120 to 140 microvolts at a movement in sleep and the laboratory's frontal channel
  190; half have settled in three seconds, a quarter take over twelve. Simulated, the band was thrown 70 to 80 and the laboratory
  35 to 45, and both had settled within a second. An electrode is now knocked every 0.7 seconds for as long as the body moves, by
  steps that differ widely in size, and settles in two parts: most within a second or two, the rest over several. The step of a
  gel cup went from 4 to 45 microvolts: a laboratory's leads are pulled when the sleeper turns.

**What the pairs still show, and is not yet made.**

- In N2 the real band holds twice the laboratory's power from 0.5 to 1 Hz, and the simulated one about the same as the
  laboratory. Part of the difference is on the laboratory's side: the simulated F3 holds 1.4 to 1.7 times the real one's power
  below 1 Hz in N2.
- In wake the real band holds three to five times the laboratory's power below 4 Hz, the simulated one two to five times below
  1 Hz and about the same above: blinks and eye movements reach the simulated forehead less than the real one.
- The simulated band is too like the frontal channel on its side: their slow waves agree to 0.95 where the real ones agree to
  0.89. Front and back are also too alike (0.2 to 0.3 where the real nights show none).
- In two of three real nights a wave of 6 to 12 microvolts is locked to the pulse in both of the band's channels, at the
  electrode they share behind the ear. It is under a hundredth of the band's power round 1 Hz, and is not made.
- The real band's clock ran 8 to 31 milliseconds an hour behind the laboratory's (2 to 9 parts in a million), always the same
  way. A simulated device's clock is drawn within 20 parts in a million either way.

**Why these rows and not more.** A row is kept where the real nights give a range the simulation can be held to. The three figures
above that fell outside the real range were named here with their sizes and were not rows at first. They are rows now, and two of
them fail: see "Figures that fall outside the real nights are rows, and fail" below.

**Also considered.**

- An artefact of the pulse and one of the breath at every worn electrode, to account for the band's excess round 1 Hz and below
  0.5 Hz. Three real nights were measured for it (`tools/validate/reference/band_artifacts.json`): nothing of the band's slow
  activity moves with the breath, and what is locked to the pulse is far too small.
- Making the slow background larger at the pole together with the slow waves. It brings the band to the real nights in N2 as well
  as N3, and takes the laboratory's frontal channels away from them: the background there is not scaled back as an event is.
- Larger slow spindles at the pole, to bring the band's spindle band up. The band's spindle band is set by the background, and
  did not move.

## Two devices on one night are two instruments

7 December 2026

**Decided.** Whatever is drawn for a device is keyed by the device as well as by the night: the noise of each amplifier and of each
electrode, the size and the moment of each knock when the sleeper moves, how far the band rides and how its electrodes re-seat when
the sleeper turns. Two devices that record the same night share the head, the skin and the room, and nothing of their own.

**Why.** They were keyed by the place of a channel or an electrode in the device's own list. The first channel of a band and the
first channel of a laboratory then carried the same noise, sample for sample, each scaled to its own level. A band set beside a
laboratory, which is what the paired rows of the lens suite do, shared its noise with it.

**What it changed.** Measured again on eight simulated pairs, no figure of the comparison moved by more than its last digit: in N3
the slow waves dwarf the noise that was shared. The band is still more like the laboratory than a real one is, so the shared noise
was not the reason for that. One check had asked that the two electrodes behind the ears of a tilted band keep their impedance to
within a tenth; with other draws the band rides a little lower there and they touch better. It now asks that they touch no worse,
which is what its point needs: the channels grow noisier though their own electrodes are as good as before, or better.

**Also considered.** Keying by the site on the head. Two devices' electrodes at one site are still two electrodes. What is the
sleeper's is kept by the site: the skin of a spot, which sets how well any electrode touches there and how much it wanders.

## What a later event may change of the stages already scored

7 December 2026

**Decided.** An event changes no signal, no event and no value of a track before its own moment. Of the stages, it may change the
epoch it falls in, and the epochs that the rule for the start of REM had reached back over from there. It changes no other.
Low chin tone is judged against the level the sleeper's chin falls to when it is slack, which is known from the start, and no
longer against the lowest tone of the whole night.

**Why.** The stage of an epoch was meant to be settled by the night up to it. Two things read further. Low chin tone was counted
from the fifth percentile of the night's tone, so anything that changed the rest of the night could move it. And the rule for the
start of REM reaches back from the first epoch with a rapid eye movement over the quiet epochs before it. A loud sound was made
at 942 moments of six nights and the stages before each compared. Fourteen of them changed a stage before their own epoch, the
furthest 207 epochs back, an hour and three quarters: one epoch at the edge of the tone that counted as low. With the level fixed,
four do, each by one or two epochs, and each is the reach back undone: the sleeper was woken before the eye movement came, was
never seen in REM, and a scorer does not call those epochs REM.

That last is the manual's own rule, and is kept. A test makes sounds throughout two nights and asks for exactly this: a stage
before the sound's epoch may differ only where it was REM by the reach back, in a run of REM that lasts up to the sound.

**Also considered.**

- The lowest tone so far in the night. At sleep onset the lowest so far is the tone of the moment, and a waking glance would be
  read as a rapid eye movement of REM.
- Leaving the reach back out, so that no stage could ever change. The manual scores those epochs R, and a recording scored
  without the rule would not match one scored by hand.
- Two events at one instant. They were taken in the order the log held them, so the same events written down another way round
  could give another night. They now have an order of their own: by the moment, then the kind, then the loudness.

## A K-complex called up by a sound has its trough half a second after it

7 December 2026

**Decided.** A K-complex that a sound calls up begins 0.25 to 0.4 seconds after the sound. The trough of the wave comes a fifth
of the way into it, so it falls about half a second after the sound (0.35 to 0.85 seconds over the waves of a night, 0.45 to 0.65
at the middle). An arousal or an awakening that a sound brings still begins 0.35 to 0.9 seconds after it.

**Why.** Both began at the same moment, drawn from 0.35 to 0.9 seconds. The trough of a called-up K-complex then fell from half a
second to over a second after the sound. Reviews of the evoked K-complex put its large negative wave near 550 milliseconds, and
anyone who times a cue to the sleeping brain's answer measures from there. The source is cited from memory of it and marked as
not read.

**Also considered.** One shorter delay for everything a sound does. An arousal takes longer to show than a K-complex does.

## A dry electrode wanders under 1 Hz: what a band shows of its own

7 December 2026

**Decided.** A dry electrode's potential wanders over a second or so by 9 microvolts, at two lengths at once (0.55 and 1 second),
more over one spot of skin than over another (by a factor that differs from spot to spot and night to night, 0.6 in log units).
It does not grow with a poorer contact, as the slower drift does.

**Why.** The real nights recorded by a band and a laboratory at once were read again by stage and by part of the slow band. From
0.5 to 1 Hz the band holds far more than the laboratory's frontal channel in every stage (medians of the eight nights, in square
microvolts): 125 against 31 awake, 65 against 13 in N1, 209 against 79 in N2, 787 against 377 in N3, 81 against 20 in REM. From
1 to 4 Hz it holds nothing of its own: taking N2 and N3 together, night by night, what the band adds there is 1 square microvolt
at the median (from 21 less to 27 more), and it reads the laboratory's activity 1.11 times as large. So a band has slow activity
of its own, all of it under 1 Hz, plainest where the brain's is least: in N1 and REM, 50 to 60 square microvolts.

The simulated band had next to none: under 1 Hz in N2 it held about what the laboratory held, where the real one holds more
than twice as much. With the wander above it holds 85 awake, 90 in N1, 216 in N2, 1004 in N3 and 89 in REM (three simulated
nights, in square microvolts), and the figure for wake, which lay under the real nights, lies among them.

**Also considered.**

- A wander of 22 microvolts. It brings the band's share of N2 (2.16 times the laboratory, the real median) and its likeness to
  the laboratory (0.905) to the real nights. It also puts 700 to 880 square microvolts under 1 Hz into every stage, eight to
  eleven times what a real band shows in N1 and REM. The two figures were met for the wrong reason: the simulated laboratory
  holds too much under 1 Hz in N2 and N3 (see the next entry), and the band was being raised to match it.
- Letting it grow with a poorer contact. A band just put on then swung 50 microvolts each way at 1 Hz for its first quarter of
  an hour. Nothing in the real pairs asks for that.
- One length of 0.7 seconds. Through a high-pass at 0.5 Hz, which the forehead band has, it reads as a rhythm.

## Figures that fall outside the real nights are rows, and fail

7 December 2026

**Decided.** All eight figures that set a simulated band beside a simulated laboratory are rows of the lens suite, each asked to
lie between the 10th and the 90th percentile of the eight real nights. Two fail, and the suite ends in failure until the engine
changes:

- the band's power from 0.5 to 4 Hz over the laboratory's in N2: 1.21, where the real nights give 1.22 to 2.6;
- how alike the band and the frontal channel on its side are in N3: 0.94, where the real nights give 0.82 to 0.91.

**Why.** They had been left out of the table and named in words, on the ground that a row known to fail tells nothing new. But a
table in which every row passes is read as saying that all is well, and these were not. A failing row also shows, each time the
suite runs, how far a change has moved it.

**What they point at.** Measured by stage on three simulated nights against the real ones, the laboratory's own frontal channel
holds too much under 1 Hz: 1.7 times the real power in N2 and 2.2 times in N3 at F3, where the centre of the head holds 1.4 and
1.0 times and the back 1.6 and 1.1. From 1 to 4 Hz the front holds 1.3 and 1.15 times. Two things follow. The background of N2 is
too slow everywhere. And slow waves are too large at the front against the centre: the real nights read them at C4 about 0.95 of
their size at F4 and at O2 0.64, the simulated ones 0.73 and 0.57. The band's share of N2 fails because it is divided by a
laboratory that holds too much. The likeness fails because a simulated slow wave is seen by the whole head at once, where a real
one is often local.

**Not yet changed.** N3 is scored on the size of slow waves at the front, and an automatic stager is held to the result. Making
slow waves broader over the head and N2 less slow means fitting both again. It is the next work on the engine, and the two rows
are how it will be judged.

## What is known to be wrong in the model, and has not been changed

7 December 2026

The engine and its checks were read by someone who had not seen them made. What was found and changed is in the entries above.
What was found and stands is listed here, with its size where there is one.

**In the night.**

- **N3 may be too large a share and N2 too small.** At 25, N3 is 26 percent of sleep and N2 42; at 70, N3 is 18. The study the
  rows take their ranges from gives 27.5 and 45.5 at the median for that age, from ten sleepers; larger pooled samples are
  remembered as nearer a fifth and a half, and were not read. An automatic stager finds 98 percent of the engine's N3 and about
  three quarters of its N2, where on real nights it is said to find more of N2 than of N3.
- **N3 is scored from the waves that were drawn,** each taken as 30 microvolts larger than drawn, and not from the trace itself.
  The allowance was chosen to bring the stager and the engine together, so the stager's agreement is not an independent check
  of it.
- **Slow waves lose too little with age:** 5 percent of their size and 4 percent of their rate a decade. Slow-wave activity
  about halves by sixty.
- **Every spindle is seen by the whole head** with one of two fixed shapes over it, and slow spindles have no place of their own
  on a slow wave. Real spindles are often local.
- **Muscle activity above 30 Hz is shared too widely.** Five muscles serve the whole head. Awake, F3 and F4 agree to 0.85 from
  30 to 45 Hz, where real nights show 0.55.
- **Cycles do not shorten across the night,** and REM periods only lengthen: the published pattern has cycles shortening and REM
  periods rising and then falling.
- **A sleeper turns over more often with age,** because a turn comes with an arousal or an awakening and those grow more
  frequent: 1.9 an hour at 25, 2.4 at 45, 3.1 at 70. The study the rate at 25 comes from is remembered as finding fewer turns in
  older sleepers. It was not read again.
- **Mains hum is one steady tone** at exactly 50 or 60 Hz, with no harmonics, and a device with a notch has no hum made for it:
  the notch is not a filter.

**In the lens.**

- **Devices measured against the forehead.** A slow wave is 3.6 times as large in the two patches at the frontal pole as over the
  rest of the front, set so that a band at AF7 and AF8 against the mastoid reads slow waves 7 percent larger than F3 and F4, as
  the real pairs show (and the part of the band from 1 to 4 Hz, where a real band adds nothing of its own, reads 11 percent
  larger). The same setting makes a channel from behind the ear to the middle of the forehead read slow waves 1.4 to 1.5 times
  their size at F4 against the mastoid. No real recording against the forehead was measured, so that figure is not checked. One
  night of an open high-density recording, with electrodes at the pole, the front and the mastoids at once, would settle it.

**In the checks.**

- **Some rows hold the engine to itself.** That N3 follows the slow waves, and the second reading of the scoring rules, apply
  the rules twice to the engine's own events: they show the rules are coded as written, not that the night is sleep. The share
  of nights whose first REM period is skipped is read from the engine's own state. The two rows on noise and hum against
  impedance check that a recording follows the rule the lens was given.
- **Some ranges are wide.** Spindles a minute (0.5 to 4.1), slow waves a minute (8 to 32) and three figures of the band beside
  the laboratory span most of what eight real nights show, one of which gave a detector no spindles at all. The forehead band's
  share of spindles has a ceiling and no floor.
- **The same eight real nights set the model and judge it.**
- **Of 398 numbers, 16 come from a source that was read.** Another 47 are cited from a source that was not: an abstract, a
  second-hand account, memory of it. The other 335 were set by hand or so that a row passes. The page of parameters says which
  is which, and a test keeps it from naming a row that does not exist.

## Models are built by script, with Blender as a package

7 December 2026

**Decided.** Every 3D model is made by the scripts under `tools/assets/`, from a recipe, and none by hand. Blender does the
modelling, the baking and the export. It runs as the `bpy` Python package (5.2.5, the long-term-support line), with no window, in
an environment of its own that is made the first time a command needs it. Every outside input is named in
`tools/assets/sources.lock.json` with its address, version, size, hash and licence: the fetch step takes nothing that is not
named there and keeps nothing whose bytes do not match. Downloads, Blender's working files and what is built are not committed.
Models are delivered as glTF.

**Why.** A model that a script makes can be made again, checked by a test, and changed by changing a number. A file made by hand
can only be kept. The package is 245 MB to fetch and installs inside the project with nothing to click. Blender is under the GNU
General Public License: the scripts run it and copy none of it, and what it produces is not under its licence.

**Also considered.** The Blender application, run from the command line. It is the same Blender, installed for the whole machine
(346 MB to fetch), and stays the way out if the package ever lacks something. Models bought or downloaded ready-made: few come
with a licence that allows a public site, and a face that belongs to a real person is not wanted.

## A head is read from the model's file by this project's own code

7 December 2026

**Decided.** The sleepers' heads come from GNM Head 3.0, which Google publishes under the Apache License 2.0: a mesh of 17,821
vertices, 253 numbers that tell one head from another, 383 for the face it makes, and four joints (neck, head and the two eyes).
Its file is arrays of numbers and of names. `tools/assets` reads it with NumPy: a head is the template plus a weighted sum of
directions, and a pose turns it about the joints. The numbers of a believable head come from the sampler Google publishes beside
the model, whose weights are read from the copy that the genome add-on for Blender carries (also Apache 2.0, pinned to one
commit). None of the add-on's code is run or copied. A head is kept as its 253 numbers and the seed they were drawn from, and
what the sampler was steered by is not stored.

**Why.** The file needs no program of its own to be read, and the sums are short. Google's Python package for the model depends
on TensorFlow for them. The add-on builds a head inside Blender's interface; it was a week old when this was decided, with one
author and no release, and running it would run an outside program with the build's rights where 300 lines here do the work. The
reading is checked against the model itself: a head with no numbers is the template, a turned eye moves that eye alone and keeps
every vertex of it at its distance from the joint, a wink closes the eye it names. And the file that is built is read back:
every vertex, every face it can make and every joint lies where the model has it, to within two thousandths of a millimetre.

**Also considered.** Running the add-on and exporting what it builds. The head of MakeHuman, whose shapes were sculpted, where
this model's were learned from scans of about five thousand people: it will serve for the body, which this model does not have.

## One set of axes from the head model to the stage, and joints with no turn at rest

7 December 2026

**Decided.** Metres, Y up, the face toward +Z, the sleeper's left toward +X. Those are the head model's own axes, glTF's, the
stage's, and those of the head the lens works with, so nothing is turned on the way from one to the next. In a head's file no
joint has a rotation at rest. A turn given to a joint is then a turn in those axes: about Y to the sleeper's left, about X
downward. The mesh is tied to its joints by its skin alone and is not placed under any of them.

**Why.** The engine says where the eyes point and how the head lies, as angles, and the stage must draw exactly that. With no
rotation at rest to undo, an asset and the stage have nothing to disagree about. Blender measures a bone's turn from the bone's
own length: a bone laid along Blender's forward axis leaves the exporter with a quarter turn, and one standing straight up
leaves it with none. So every bone stands straight up. A skinned mesh takes no move from a node above it, by the rules of glTF,
and the format's validator warns of a file that puts one there.

**Also considered.** Undoing the quarter turn in the stage: every reader of the file would have to know of it.

## Electrode sites are measured over each head's own scalp

7 December 2026

**Decided.** Each head that is built carries the 77 sites the engine names: the 10-20 system, its 10-10 extension, the two ear
points and the two mastoid electrodes. They are placed on that head by the construction that defines them. Four landmarks are
fixed vertices of the model's mesh, the same on every head it makes: the nasion, the inion, and the point in front of each ear.
An arc is the line a plane cuts in the scalp, with the ears taken off and their places closed over, and a site lies at a fraction
of an arc's length. The head's file holds the sites and three lengths (round the head, nasion to inion, ear to ear), in metres,
in the head's own axes.

Three things that the definition leaves open on a head that is not a ball were settled as follows.

- **An arc that runs through a site placed before it is divided on each side of that site by itself.** The arc from ear to ear
  puts T7 a tenth of the way up it. The ring from Fpz to Oz runs through T7, and on fifty heads T7 lay 4 to 12 mm in front of
  half-way round. So the ring's sites are at fifths from Fpz to T7 and at fifths from T7 to Oz (27 and 29 mm apart on the
  model's middle head), and the rows are divided in the same way about their midline sites.
- **T9 and T10 are the ear points.** A tenth of the ear-to-ear arc below T7 is where that arc begins. F9, FT9, TP9 and P9 are a
  quarter as far again from Cz as F7, FT7, TP7 and P7, each on the line that runs down from Cz through the site above it. On
  a sphere that is the ring through the nasion, the ear points and the inion, which on a head would run through the eyes.
- **The four sites behind the ears are moved clear of them.** See the next entry.

**Why.** A band is drawn on the head, and where its electrodes touch decides what it records. The engine's sites are directions
on a sphere. A head is longer than it is wide and flat at the temples, and each sleeper's is its own. Measured this way a site
is where a technician with a tape would mark it on that head, and the picture and the lens can use one place for it.

**How it was checked.** On a ball of 57.6 cm the construction puts every site within 0.03 mm of where the engine has it on its
sphere. The names and their order are read from the engine's source by a test. On 168 sampled heads no arc failed; the heads
were 54.6 to 61.9 cm round, 33.4 to 37.2 cm from nasion to inion and 33.3 to 36.2 from ear to ear. On three sampled heads and
the model's middle one, every site lies on the skin, the left mirrors the right on the middle head to half a millimetre, and
neighbours along an arc are evenly spaced by straight-line distance too. Six deliberate faults in the code (a fraction, two
names changed over, a rule left out) each made a test fail.

**What is not settled by it.** The inion has nothing to mark it on a smooth head. Its vertex is on the midline at the height of
the ear points, low on the swell of the back of the skull. A vertex 5 mm higher or lower changes the arc from nasion to inion
by half a centimetre, and every midline site by a share of that.

**Also considered.**

- Casting each of the sphere's directions out from the middle of the head onto its skin. On twelve heads the sites so found lay
  4 mm from the measured ones at the median, 7 to 9 mm at F7, T7 and AF7, where a forehead band's outer electrodes sit, and more
  than a centimetre at the nasion, the inion and the ear points: the landmarks themselves would not be where their names say.
- For the ring, fractions of the whole way from Fpz to Oz, with T7 left where the ear-to-ear arc put it. The steps on either
  side of T7 are then 23 and 33 mm on the middle head, where all the others are 28.
- T7 moved to half-way round the ring. It leaves the ear-to-ear arc by those 4 to 12 mm.

## The electrodes behind the ears sit behind them

7 December 2026

**Decided.** TP9, TP10, M1 and M2 are moved straight back along the scalp, level with the ear points and the inion, until each
is 4 mm behind the line where the ear meets the rest of the skin: about half the width of an electrode. A site that is already
clear stays where it is.

**Why.** On every one of 168 sampled heads the fractions put all four under the ear, where nothing can be stuck or pressed. A
technician puts a mastoid electrode on the bone behind the ear, and the rear electrodes of a headband rest there. The move was
9 to 18 mm. After it TP9 is 38 to 50 mm from the ear point, behind the ear, and M1 is 19 to 21 mm from TP9, below it and
behind the lobe.

**Also considered.** Leaving the sites where the fractions put them and moving the electrode when a device is fitted. The picture
and the lens would then each need the rule, and could differ.

## A sleeper's head is drawn from a seed, chosen by eye, and kept as numbers

7 December 2026

**Decided.** A head is drawn from a seed and from nothing else. The head model's sampler takes, beside a random draw, a few
weights that steer it toward one kind of head or another. Those weights are drawn from the seed as well, used once and thrown
away: no one chooses them, the code has no way to be given them, and what they stand for is named nowhere. A sleeper's head is
picked by looking: the heads of a run of seeds are built side by side in one file and seen from the front, turned and in
profile, each with its seed and its size beside it. What is kept of the one chosen is a recipe: a name, the seed, the 253
numbers the seed gave, how far round the finished head is to be, and two colours as three numbers each, the tone of the skin
and the colour of the hair. The build makes the head larger or smaller, evenly, until it measures that, and then measures
its electrode sites on it.

Sam's head is that of seed 27, picked from 54. It came 58.2 cm round and is built 58.0.

**Why.** The sleepers are made up. None is modelled on a person, and none is sorted into a group of people: a sleeper has an
age, a sex, a build, a tone of skin and a kind of hair, said once, in the engine's cast. A head that can be had again from its
seed alone cannot have been fitted to anyone's face. And a recipe that can hold only numbers cannot carry a label.

The size is the cast's to say because the engine already uses it: how far round a head is decides how large the lens takes
the head to be, which size of band fits it and how hard the band presses. A head drawn at random comes 55 to 59 cm round,
and a change of a few parts in a hundred, made evenly, is within what heads of one shape do.

**How it is held.** Tests fail if a recipe holds anything but those things, in the one form the tool writes; if a
recipe's numbers are not exactly what its seed gives; if a recipe names a sleeper the cast does not have, or a size the cast
does not give; if the sampler can be given anything but a seed and a spread; and if any file the site or a sleeper is made
from holds a word that sorts people into groups by descent. A built head's file is checked for notes other than its sites.

**Also considered.**

- Steering the sampler by hand toward a kind of head for each sleeper. It would write into the build which group of people a
  sleeper is taken to belong to, which is what the cast is careful not to say.
- Taking the size the chosen head came with, and changing the cast to it. The cast's figures were settled for the sleepers
  as a set, and the lens was tuned with them.
- Leaving the head as it came and making it larger or smaller when it is drawn. The sites behind the ears keep an
  electrode's width from the ear, which does not grow with the head, so the sites are measured on the head at its final
  size.

## A sleeper's faces are worked out on each head from the model's own directions

7 December 2026

**Decided.** A head is built with seven faces, each an offset for every vertex, to be added at any strength and together:
`eyes_closed`, `lids_up` and `lids_down` (the lids as the eye looks 30 degrees up or down), `mouth_open` (a jaw fallen open by
12 degrees), `brow_tension`, `jaw_clench` and `twitch`. They are what the engine's record of the body asks a face to do.

Each is found on the head it is for. A face is asked for by what must move and what must stay: the edges of the lids are to
meet a fifth of the way up from the lower lid, on the surface of the eye, while the corners of the eye, the brow and the cheek
stay; the lower teeth, the chin and the tongue are to turn with the jaw while the upper lip and the nose stay. The numbers
for one block of the model's 383 directions (an eye's region, or the lower face) that come nearest are found by least squares.
Where the directions fall short, the rest is put on the vertices themselves: the upper lid's edge is carried the last of the
way onto the lower, with the lid near it following; teeth and tongue go exactly where the jaw takes them. Clenched teeth are
made on the surface, a swelling of 1.6 mm over the angle of the jaw, since the model has no such face.

**Why.** The model names twenty faces and none is the face of someone asleep. Its wink leaves the lids 2.4 mm apart and moves
the brow and the cheek 5 mm; its tightest face leaves them 1.8 mm apart. Asked as above, its directions bring the lids within
0.8 mm of meeting and move the brow under 2 mm, which is a closed eye and not a squeezed one, and the last of the gap is
closed on the vertices. The faces are found on each head because lids differ: the closed eyes of the model's middle head, put
on 24 other heads, left the lids 0.2 to 2.0 mm apart, more than 0.3 mm on 43 of 48 eyes.

The jaw's axis is read from the model: in its own open-mouthed faces the lower teeth turn, to within a millimetre, about a
level axis that crosses the middle of the head below and in front of the joint, as a jaw does when it opens.

**How it is held.** On three heads: closed lids meet within 0.3 mm from either edge (0.16 at worst on thirty), also under a
tense brow; no lid lies more than 0.4 mm further into the eye than at rest; a face of the eyes moves nothing of the mouth and
a face of the mouth nothing of the brow, the upper teeth or the eyes, and none moves the back of the head; teeth and tongue
keep their shape as the jaw opens.

**What is not right yet.** A face is a straight path for each vertex. Half-way to closed, the edge of a lid cuts up to
0.8 mm into the swell of the cornea, and under closed lids the cornea moves as the eye does. Both are for where the head is
drawn, which is to push a lid out of the eye wherever the eye points. The open mouth is unlit inside.

**Also considered.** The model's named faces as they are. Faces sculpted by hand: nothing here is made by hand, and they
would fit one head. One set of numbers for every head: the figures above.

## The cornea's swell is built into a closed lid, and moved to where the eye points

7 December 2026

**Decided.** An eye is taken as two balls: the eye itself about its joint, and the cornea, a smaller ball that stands out of
its front. Both are measured on each head and written in its file. A closed lid is built with a low swell where the cornea
lies when the eye looks straight ahead. Where a head is drawn, a step in the vertex stage moves that swell: every vertex of
skin within 6 mm of the eye's ball (less and less to 10 mm, and none beyond) goes out from the eye's middle by how far the
cornea stands out under it now, less how far it stood out under it with the eye straight ahead, and the direction its surface
faces is turned with it. With the eye straight ahead that is nothing for every vertex, whatever the face, so a head is drawn
exactly as it was built. The build and the stage share three numbers, and a test holds them equal.

**Why.** Under a closed lid the cornea shows, and it moves when the eye does: in REM it is what can be seen of a dream. A face
is a straight path for each vertex and cannot know where the eye points.

The first rule tried was to keep the skin out of the eye's two balls. It did nothing, and measuring said why: the skin of the
model's closed lid lies 3.2 to 5.3 mm outside the eye, so the cornea, which stands 1.6 mm out, never reaches it. With the eye
turned 25 degrees that rule moved 2 to 9 of a lid's 588 vertices by more than half a millimetre. A lid is a layer with a
thickness, lying on the eye: where the cornea stands out under it, its outer face stands out by as much. The model's closed
lid is smooth there, so the swell is added in the build.

**How it is held.** The sums are tested as plain numbers: the middle of the swell is within two degrees of where the eye
points, at seven gazes up to 30 degrees; it is as high as the cornea stands out and as wide; it dies away with no step;
nothing moves with the eye straight ahead, and nothing further than 10 mm from the eye. On three heads the built lid stands
higher over the cornea than beside it by about the cornea's height. Pictures of a closed eye under a lamp that rakes the lid,
the eye straight, to each side and up, show the swell move, with WebGPU and with WebGL 2.

**What is not settled by it.** The step in the vertex stage is the same sums written a second time, for the graphics card,
and is judged by eye from those pictures, not by a number. The model's eye is 29 mm across where a real one is about 24, and
its cornea stands out 1.6 mm where a real one stands out about 2.5: the swell is as the model has it. The lids of an open
eye that looks up or down are built without a swell of their own.

**Also considered.** A face for each way the eye can point: the eye moves without steps, and each face costs every vertex
again.

## A head is a glTF description with its data and pictures beside it

7 December 2026

**Decided.** A built head is written as `head.gltf`, with its data in `head.bin` and each picture of its skin as a file of its
own in the same folder. The reader in the asset build and the validator take a description's data and pictures from its own
folder and from nowhere else.

**Why.** The site's policy lets a page ask only its own origin for anything. Pictures packed inside one binary file reach the
page as addresses of another kind, made up in the browser, and the policy refused them: a head drew with no skin, and the
page said why. Files of their own are asked for from the site's own origin like everything else. They can also arrive after
the mesh, and be swapped for smaller ones on a slower machine.

**Also considered.** Letting the policy allow those made-up addresses. It is a small widening and may yet be needed, for the
worker that unpacks compressed textures. It was not worth making for what plain files do without it.

## A sleeper's skin is made by rule, and no painted skin is used

7 December 2026

**Decided.** The skin of a sleeper's head is worked out by script, and no photograph or painting is in it. A sleeper's recipe
gives the skin's tone as three numbers: what the skin itself reflects of red, green and blue. Over the face that tone shifts
with blood and with the skin's brown pigment, each given as so much more or less than plain skin for the parts the head model
marks on its mesh: more blood in the lips, the cheeks, the nose and the ears, more pigment round the eyes, less on the lips.
Noise mottles both, worked out at each texel's place on the surface, so that the pattern has no seam. Four pictures come of
it at 2048 texels a side: colour, roughness, where a flush shows, and how much flesh is behind the skin. A fifth is worked
out by Blender's path tracer on the head as built: how open each texel is to the light about it, counting only what lies
within 2.5 cm, which finds the inside of a nostril, the crease of a lid and the bowl of an ear. It goes out in one picture
with the roughness, in the channels glTF gives them.

**Why.** The other source that could be had was the skins of the MakeHuman project, which are free of any condition. Each is
one picture of 2048 texels of a whole body. The face in it is about two texels to a millimetre, where the head's own square
holds four to five; short hair is painted onto the scalp and brows over the eyes, and a sleeper here wears hair of their own;
and the skins come in a handful of kinds, named for groups of people, where a tone as three numbers can be any tone. They
were kept back at first for the body. But all that shows of a body is its hands and its feet, and those are painted by this
same rule in the head's own tone (see the entry on what a sleeper wears), so no painted skin is used anywhere and the pack
of skins is not among the build's inputs.

Three things no picture of that size can hold are added where the skin is drawn. Its relief: pores a quarter of a
millimetre across and low hills between them, worked out at each point from a rule and laid on as a change in the way the
surface faces, and left out once it is finer than the picture can show. Two highlights: the broad one of the skin, and
over it the tighter one of the oil on it, on the same relief. And light through thin flesh: an ear with a lamp behind it
shows red. The rule that draws that does not know what else stands between the lamp and the skin, so only flesh as thin as
an ear is given any of it.

**What is not right yet.** There are no creases and no lines. Light does not spread under the skin, so the edge of a shadow
is as hard on a cheek as on a wall. The lips shine too much. Every number in the rule was set by eye against lit pictures
of one head, and none is a measurement.

**Also considered.** The procedural skin of the add-on that carries the sampler's weights: none of that add-on's code is run.
A painted skin moved onto the head's layout: the figures above.

## An eye is painted by rule, and its clear front adds only light

7 December 2026

**Decided.** The inside of a sleeper's eye has a picture made by script, 1024 texels a side: a pupil that reflects nothing; an
iris of fibres that run out from the pupil, with a paler ring a third of the way out and a dark edge; and a white that is
warmer and redder away from the front, with a few fine vessels. The model draws both eyes from one square of texture, so the
two are one picture. Every sleeper's iris is dark brown for now. The cornea, the clear front of the eye, has no colour of its
own: where a head is drawn it adds the light it throws back to what lies behind it, and nothing else.

**Why.** The model has no picture of an eye, only its shape. A flat tint made a disc, not an iris. A photograph of an iris
is a photograph of a person: an iris is as much one's own as a fingerprint, and the sleepers are nobody. And the cornea had
been given a tenth of white, to show at all, which laid a milky film over the iris: a clear thing shows only by what it
reflects.

**What is not right yet.** Light is not bent by the cornea, so the iris has no depth. There is no line of wet along the lid
and there are no lashes. One colour of iris serves every sleeper.

**Also considered.** A picture of an eye from a library of free textures: see why above.

## A sleeper's body is MakeHuman's, shaped for the sleeper and read by this project's own code

7 December 2026

**Decided.** Under each head is a body made from MakeHuman's figure: its base mesh, the shapes that change it, its joints and
the weights that tie each vertex to them. The files are read as data by code written here. A body is shaped for what the
engine's cast says of the sleeper and for nothing else: sex, age, and the body mass index. MakeHuman has a shape for a young
adult and one for a body of ninety: a grown sleeper is the first up to twenty-five and an even mix of the two after. The
weight is the one thing looked for: it is raised or lowered until the body's own volume, at the weight of water, over the
square of its height gives the sleeper's index.

MakeHuman's own range of weight ends early. Its heaviest man has an index of about 23. Past that, weight is put on by the
shapes MakeHuman has for fat on each part of the body (the waist, the hips, the chest, the belly, the buttocks, the neck,
both parts of each arm and of each leg), all together and in fixed measure, up to an index of about 34.

MakeHuman keeps its shapes of sex and age in three sets, each named for a group of people, and mixes them in equal parts
unless told otherwise. Here they are always mixed in equal parts, every set the folder holds, found by the pattern of the
file names: no set is chosen, and no such name is written in the code or in a sleeper's recipe.

**Why.** MakeHuman's data is CC0 and complete: a body with hands, feet, joints and weights, and shapes for build. The add-on
that carries it into Blender, MPFB, is a program under the GPL, and its bundled data is all that is wanted of it. Reading the
files directly keeps the build free of a second large tool, and keeps every step where a test can reach it: a shape is a list
of vertices and how far each moves.

Going further along MakeHuman's own shape of weight was tried first, to twice, three times and five times its length. Twice
is believable, three times is lumpy at the armpits and the knees, and five times is not a body. The shapes of fat give a
smooth body at the same index.

**What is not right yet.** The weight of water is a rule of thumb, and a body here has the usual amount of muscle whatever
its sleeper does. Height is MakeHuman's for the sex and age, since the cast gives none. The neck the cast gives in
centimetres is not used: the neck drawn is the head model's.

**Also considered.** Running MPFB inside Blender to make the body: a second tool to drive, for the same data. A body model
learned from scans: the ones that are open to read are not open to use on a public commercial site.

## The body is laid under the head, gives way to it, and shares its joints

7 December 2026

**Decided.** The head stays exactly as the head model gives it, and its axes are the sleeper's. The body is made larger or
smaller, evenly, and moved, until its own head and neck lie as nearly as they can where the sleeper's are: every point of
the head's outer skin, the ears left out, looks for the nearest point of the body's surface, the scale and move that best
bring the pairs together are taken, and that is done twenty times over. Sam's body comes out 2.9% larger than MakeHuman
made it, and he stands 1.78 m. MakeHuman's head is then left undrawn.

The head model ends below in a bib of chest and shoulder, and the two models do not agree there: on Sam the bib stands up to
two centimetres proud of MakeHuman's chest. The body gives way. Near the bib its surface is moved onto the bib's, and the
move fades to nothing over ten centimetres, so that cloth cut for the body lies over the bib as well. Any cloth still nearer
the bib than three millimetres is moved straight out to that.

There is one set of joints: the body's, without those of MakeHuman's face and of single toes, and after them the head
model's own for the head and the two eyes. MakeHuman's three joints of the neck and its joint of the head are one joint, at
the base of the neck. Whatever of the head model went with its first joint goes instead with what the body nearest it is
tied to, so the shoulders of the bib rise with the shoulders under them. No vertex is tied to more than four joints, and no
joint is turned at rest.

**Why.** The head is what everything else is measured on: the electrode sites, the eyes, the faces. Changing it to suit a
body would move all of them. The body is seen only as hands, feet and the shape of cloth, so it is the one to give way. And
a head whose shoulders did not move with the body's would cut through its collar when an arm is raised.

**What is not right yet.** A body's size follows its head's: a large head gives a tall sleeper. The fit is good to a few
millimetres on the neck and is not exact; the collar hides the rest.

**Also considered.** Scaling the body by the ratio of the two heads' sizes alone: it leaves the necks a centimetre or two
apart. Cutting the head model's bib away at the collar: the collar then opens onto nothing.

## A sleeper wears MakeHuman's cloth in plain colours, and what it covers is not drawn

7 December 2026

**Decided.** Every sleeper wears a top with long sleeves and trousers: the shape of one of MakeHuman's garments. A garment
of MakeHuman's hangs on the figure, each of its vertices between three of the figure's and a little way off them, so it
follows a body of any build. Its file also lists the vertices of the body that it covers. Those are not drawn, and of what
is left only the hands and the feet are the body's to show: the head and neck are the head model's. The cloth is one plain
colour for each piece. MakeHuman's pictures for the garment (a printed shirt, denim with pockets) are not used.

MakeHuman's cloth is coarse: a collar is a ring of two dozen straight pieces. Each quad of it is divided in four and the
mesh smoothed, once, with what ties it to the joints, and where the cloth ends (a collar, a cuff, a hem) it is given a rim
three millimetres wide, so that it has an edge. Smoothing draws cloth in a little, so it is moved clear of the skin again.

The hands and the feet are painted by the rule that paints the head, in the same tone: see the entry on the head's skin.
The palm and the sole lose a little over half of the skin's own pigment and show more blood, so they differ most on the
darkest skin, as they do. A nail loses most of its pigment and shines. MakeHuman lays the whole body out on one square of
texture, where the hands and feet are a corner: they are laid out again to fill a square of their own.

**Why.** A sleeper under a duvet shows a head, a neck, sometimes an arm and a hand. A top hides the join between two models
and trousers hide the rest, and not drawing what cloth covers means skin can never show through it.

**What is not right yet.** The cloth does not crease and does not fall: it is carried by the joints. It is one flat colour,
with no weave. All six sleepers wear the same clothes. The hands have no lines in the palm and no creases at the knuckles.

**Also considered.** Cloth made by rule from the body's own surface: a collar, cuffs and seams would all have to be invented.

## A pose is written in the body's own axes, and a hand is laid on what is under it

7 December 2026

**Decided.** A sleeper is seen in five poses, named as the engine names how a sleeper lies: on the back, on the left side, on
the right, on the front, and sitting upright. A pose is a turn for some of the joints. It is written joint by joint, in the
body's own axes as it stands at rest, mostly as the way a limb is to point: the joint takes the shortest turn that gets it
there, whatever the joints above it have done. A forearm may be told which way its palm is to face, a finger how far to
bend, and any joint a turn in degrees. The turn of the first joint lays the whole sleeper down. The pose on the right side
is the pose on the left, mirrored.

Aiming brings a hand only near. Each pose says what each hand rests on (the bed, the pillow, the top, the trousers), and when
the pose is worked out for a sleeper the hand is laid level and the forearm lowered a degree at a time while the hand stays
clear, or raised until it is, so that it ends four millimetres above what is under it. A hand on the pillow sinks a
centimetre into it.

With each pose goes the move that sets the sleeper down: the underside of the trunk and legs on the level of the bed, with
the head over the middle; or, sitting, the feet on the floor with the hips over the middle, and how high the seat is. The
poses of a sleeper are written beside its file as turns and moves.

**Why.** Joints here have no turn at rest, so a pose is small and plain: a list of joints and what each is turned by. Writing
a pose as directions for limbs, and not as angles, means it can be read ("the thigh points forward, the shin down") and
that it does not depend on how MakeHuman's figure happens to stand at rest. And bodies differ: a hand aimed by numbers
alone hangs over a thin sleeper's belly and sinks into a stout one's.

**What is not right yet.** The poses are stiff: nobody lies this straight. Cloth is carried by the joints and does not fall
or fold, so it passes through itself behind a shoulder that has come forward, and a top's hem hangs between the thighs of
one who sits.

**Also considered.** MakeHuman's own poses: they are standing poses for other rigs. Poses made by hand in Blender and kept
as a file: nothing here is kept that a script cannot make again.

## Hair grows inside a line drawn through the head's own sites, and short hair is drawn in layers

7 December 2026

**Decided.** Where hair can grow is the head's, and is worked out once for each head: a picture on the skin's square of
texture, red for the scalp and green for the brows. How long the hair is, how thick and of what kind is the sleeper's, as
the engine has it, and whoever is looking can change it: so none of that is in the head's file. The file names the
picture, gives the colour of a hair (it is kept in the sleeper's recipe, as three numbers, beside the skin's tone), and
says for each electrode site how much of a full head of hair grows there.

The hairline is drawn through the head's own electrode sites, as seen from the middle of the head: so many degrees round
from the front, so many above the ring of sites. It runs just under AFz and AF3, well above AF7 over the temple, down
through F7 to the foot of a sideburn above FT9, up in front of the ear and over it, down behind it above TP9, and round
the nape well under Iz. The engine holds some sites to be on bare skin in everyone, some to be at the hairline, and the
rest to be under hair, and reckons an electrode's contact from that. A test reads those lists from the engine and holds
every head to them: a bare site has no hair, a site under hair has all of it, and a site at the hairline has the line
within three centimetres. The line wanders by a degree or two, as a seed decides, and hair comes in over a few
millimetres. A brow is an arch over each eye, placed from the eye's own joint.

Short hair is drawn as layers: the scalp drawn again and again, each time a little further out, and each time only where a
hair passes through that height. A hair is a small disc in each layer, and from one layer to the next it moves round a
small circle: far and often for coily hair, which grows in wound locks, hardly at all for straight. The layers go where the
skin goes, joints and faces alike, so a brow rises with the forehead. Under hair the skin is drawn darker, in its shade.

**Why.** The band a visitor fits sits at the hairline, and what the engine says of an electrode there depends on whether
hair is under it. If the hairline drawn were not the hairline simulated, the picture would contradict the trace. Drawing
it through the sites makes the two one thing, on any head. A crop two centimetres long is some hundred thousand hairs: too
many to draw one by one in a browser, and in layers they cost a few thousand triangles a layer.

Lashes are a narrow band of quads along the edge of each lid, on which fine lines are drawn from the lid outward. A lash
heads out from the eye, as seen from the eye's own middle, and forward, and curls away from the other lid. The way out
from the eye is taken at the lid's edge wherever a face has put that edge, so the lashes of a closing lid come down with it
and end pointing a little down, clear of the lid below. Each lid has two bands that part toward their tips: one band, seen
from the side along the lid, would be seen edge on and not at all.

**What is not right yet.** Only a short crop and stubble are drawn: hair worn long, braids and locs are other kinds of
thing, to come. Close up a lock is a blot and not a coil. Hair takes light as the skin under it would, with no sheen of its
own. Lashes are fine and few, and in pure profile still thin. Every head's hairline has the same shape: none recedes.

**Also considered.** Hair as strands, grown and combed in Blender and exported as curves or cards: right for long hair, and
far more than a crop needs. A painted cap: flat at the outline of the head, where hair shows most.

## The inside of the mouth is coloured at its vertices, and darker toward the back

7 December 2026

**Decided.** When a sleeper's mouth falls open, the teeth, the gums and the tongue are seen. The head model gives their
shapes and marks which vertices are gum. Each vertex is given a colour: a tooth's (ivory, not white), a gum's, the
tongue's, or between two where a tooth meets its gum. Every one of them is then darkened by how far back in the mouth it
lies, from all of its colour at the front teeth to a tenth of it at the back of the tongue.

**Why.** No picture is needed for three plain colours, and the model's own marking of the gums is as fine as its mesh. The
darkening stands in for something a browser cannot afford to work out: light does not reach the back of a mouth. Without
it the tongue and the back teeth are as bright as the lips, and the open mouth reads as a mask's.

**What is not right yet.** The darkening is built for a mouth seen from the front and does not change with the light or with
how wide the mouth is open. Teeth are all one colour, with no stain and no gaps between them. Nothing is wet.

**Also considered.** Working out in Blender how open each vertex is to the light, as for the skin: the mouth is closed at
rest, so everything in it would come out black.

## The stage is told what to show, and the camera keeps the sleeper where they can be seen

7 December 2026

**Decided.** The stage decides nothing. Three things are said to it, by the workbench, through one small module that both
load: who sleeps tonight and what their hair is like now; what the engine says the sleeper's body is doing at the moment
the traces show; and which part of the window the traces leave free. The stage and the workbench arrive apart from the
page and from each other, so neither can hand anything to the other directly: each thing said is kept, and whichever of
the two comes second hears what was said last.

Who sleeps is seated in the fitting room. Only a sleeper who has been built is asked for: a list says who they are, and for
the others the room is empty, since asking for a file that is not there is an error the page should never make.

What the body is doing becomes what the sleeper does by one rule in one place: the lids close as far as the engine has the
eyes closed, an open lid follows the eye up and down, the eyes turn where the engine has them, and the mouth, the brow, the
jaw and the twitch of the face are each made as far as the engine says. Nothing is drawn unless something has changed.

The camera looks at a seated sleeper's head and shoulders and stands back far enough for them to take four fifths of the
free part of the window, with the middle of the picture moved to the middle of that part by shifting the picture and not
by tilting the camera. The still that shows before the live scene is framed for the upper half of the window, and the
live scene comes in framed exactly so, so that the one is the other. Only when it has come in does the camera move, by an
eased move, to what the traces in fact leave.

**Why.** The traces take the lower part of the window, and a face behind them is no face at all. The window can be any
shape and the traces any height, so the framing has to be worked out, not fixed. And a still that did not match the first
live frame would be seen to jump.

**What is not right yet.** The stage draws its frame one animation frame after the traces draw theirs. The camera cannot be
turned by the visitor.

**Also considered.** Handing the sleeper to the stage as a property of its component: the page that hosts the stage would
then have to load the engine to know who sleeps, and the page is to be usable before either has arrived. Putting the
sleeper beside the traces instead of above them: on a narrow window there is no beside.

## A sleeper's bed is made by rule: a duvet laid over the sleeper, and a pillow that gives way

7 December 2026

**Decided.** Each sleeper has a bed of their own, built with them: a mattress, a pillow and a duvet, in the axes a lying pose
sets the sleeper down in (the top of the mattress at the level the trunk lies on, the head's joint over the middle). The
pillow and the duvet are worked out once for each way of lying, from the sleeper as that pose leaves them, and written as
one mesh each with a shape to take for every other way. No cloth is simulated.

The duvet is a cloth of its own size, 2.2 m by 1.6 m, stitched in squares. Over the bed it lies 22 mm above whatever is
under it (the sleeper, the mattress) where it is held up, and between such places it hangs: each point of it wants to be
the mean of the points about it, less a little for its weight, and is never let through what is under it. The cloth is
then measured out along that surface, row by row, from the middle of the bed outward, round the mattress's edge and down
its side. So a sleeper who lies high under it takes cloth up and less is left to hang, and the hem rises where the
shoulder is. Each square is filled out from the cloth's top, by nothing at its stitching and most at its middle, and the
cloth's edge is rolled under all the way round, as thick as the cloth.

The pillow stands 15 cm high with nothing on it. It is pressed down to two millimetres under whatever lies on it, and
about that it rises again as far as its filling and its cover let it: a point of its cover can stand only so far above
the points beside it.

Two poses were changed to fit. Lying on a side, the shoulder holds the neck a quarter of a metre off the bed, so the head
is tilted down to the pillow, and the hand of the arm lain on rests on the pillow by the face. Lying on the front, the
neck is bent back so that the head lies on the pillow and not through it.

**Why.** A rule this plain can be tested: no point of the sleeper is ever nearer the duvet's cloth than the cloth is thick,
the pillow is under everything that lies on it and touches the skull in every pose, and both are the same on every
machine. A duvet is thick and does not crease, which is what lets a rule stand in for the fall of cloth. Measuring the
cloth out, and not just drawing the surface, is what makes it a thing of one size: without it the squares stretch over a
shoulder and the hem hangs straight whoever is under it. And one mesh with a shape for each pose is what lets a sleeper
be seen to turn over.

**What is not right yet.** The cloth has no folds of its own: between the places that hold it up it is smooth. Its length
is not measured out as its width is, so it does not draw up at the foot over the toes. At the foot it stops on the
mattress and does not hang. A pillow's corners are square. The mattress does not give under a shoulder or a hip.

**Also considered.** Blender's cloth simulation, settled once for each pose: it gives folds, and it also gives a different
answer for a different thread count, a cloth that has slid off the bed when the settling runs long, and toes that come
through a thick quilt, each of which then needs a rule of its own to catch. A heightfield alone, with the stitching drawn
on it where it is shown: the hang down the side of the mattress is then a wall with the pattern smeared down it.

## The bedroom is built where it is shown, and lit by the clock

7 December 2026

**Decided.** The bedroom is not a file. The page builds it, about the mattress the sleeper's bed brings: a floor of boards,
painted walls and a ceiling, a base and a headboard for the bed, a bedside table with a lamp on it, and in one wall a
window with its frame, its sill and a curtain at each side. The wood is made by rule where it is drawn (boards of one
width, each piece its own shade, a grain along it). No texture pack and no picture of a sky is fetched.

A wall faces into the room and is drawn from inside alone, so the camera can stand back further than the room is wide.
Seen from outside a wall is not there. To light it is: it still stops what comes from behind it.

The room is lit by the clock and by nothing else. The night is one on which day and night are equally long and the moon
is full, 50 degrees from the equator: the moon is then where the sun was twelve hours before, and both are found from the
hour alone. The window looks toward the equator and the head of the bed is to the east. One light stands for whichever of
the two is up and throws the window's shape across the room: the moon's falls across the foot of the bed early in the
night and reaches the pillow in the small hours; it pales as the sky lightens and is out before the sun is up, so that at
the moment the one goes down and the other comes up there is no beam to be seen changing sides. The sky's own light comes
in at the window, blue and faint by night, grey before dawn, nearly white by morning, and the lens stays open longer by
night, as an eye opens to the dark. What the walls give back is a share of whatever comes in.

The bedside lamp is on as a night begins and goes out over the first eight seconds after lights-out: an evening ends, and
the night is under way. A lit shade is the one thing in the room that shines of itself.

**Why.** Light that follows the clock has to be the same for the same moment of the same night, so it is a function of the
hour. With the window and the lamp both on the far side of the bed from the camera, the sleeper is lit from beyond, and
what is seen is shaped by its shadows. The side the window is on, and which way is east, were chosen so that the moon is
on the face during the long REM periods late in the night. A room built in the page costs nothing to fetch, and the first
sleeper and their room have a budget to keep.

**What is not right yet.** Nothing in the room shades what is near it: where the bed meets the floor and the pillow meets
the sheet there is no soft dark. What the walls give back is one flat light from the camera's side and one from
everywhere. The window is a plain colour. A dark face in the head's own shadow is hard to read before dawn. There is no
rug, no book, no glass of water: nothing that says someone lives there.

**Also considered.** CC0 textures and a CC0 sky from an open library, as rooms are usually dressed: tens of megabytes for a
room seen mostly at night, each a download to pin and credit. A real date and place, with the moon's own phase and path:
the clock would then light the same hour differently on different nights of the same sleeper, for no gain to anyone
watching a brain. A bulb that throws shadows every way round: six pictures of the room for one lamp.

## One who sits is in the fitting room, and one who lies is in bed

7 December 2026

**Decided.** How the sleeper lies is part of what the engine says the body is doing, and the stage draws it as it draws the
lids and the eyes. One who sits is in the fitting room. One who lies is in their bed in the bedroom. Between the two the
picture goes dark for a moment, the room is changed, and it comes back: nobody is seen to walk. A sleeper who turns over
is seen to: every joint goes part of the way from the one pose to the other by its shortest turn, and the duvet and the
pillow go from the one shape to the other with it. Those shapes are for lying still, and a knee that comes up between two
of them would come through: so for as long as the turn lasts the duvet is also held up by the sleeper, as a ridge along
each limb and along the trunk, and it settles into the new shape as the turn ends. From one side to the other is by way of
the back, and from the back to the front by way of a side. Where less motion is asked for, each of these is a cut.

The engine now has the sleeper of the fitting room sitting. It had them lying as the night was set to begin, which pressed
the electrodes at the back of the head as a pillow does.

The duvet rises over the chest as the breath is drawn in, by up to twelve millimetres, and what is drawn follows what the
engine says closely and not exactly: when a night is played fast a breath is shorter than a frame, and a chest drawn at
whatever point of its breath each frame fell on would flicker.

The bedroom is told the time with the body, and lights itself by it: its light follows the clock over a third of a
second, so that a lamp put out, or a playhead dragged from midnight to dawn, is seen to change and is not a cut. The body and the time are told only for the night the
traces belong to: while a new night is being made the one before it is still on show, and a sleeper who lay down in the
fitting room for a third of a second, or sat up in bed, would be a fault.

The camera has three places in the bedroom. The bed: from the sleeper's left and a little from the foot, low, as far off
as the bed needs to fill the window from side to side. The face: from the side the face is turned to, so that it goes
round the bed when the sleeper turns away. Over the shoulder: from behind the head and above it, down the bed toward the
window. Each puts what it looks at in the part of the window the traces leave free.

**Why.** The body is the signal. If the record says the sleeper turned onto their left side at ten past three, that is when
they turn. And a mesh on joints is judged in or out of view once, where it is first drawn, which for a sleeper who sat
first is not where they lie: so a sleeper is always drawn.

**What is not right yet.** A turn takes a second and a half whatever the engine says it took. The ridges that hold the
duvet up are straight lines with a thickness, not the sleeper: a patch of sleeve can show for a moment. A playhead dragged
across several turns plays each of them. The chest and the belly of one who sits do not move. Nothing yet asks for the camera's other two
places but a test. The visitor cannot turn the camera.

**Also considered.** Lying down as a move from the seat to the bed: it is two rooms and a walk that nobody came to see. A
turn as a cut: at the speed of a guided night a cut is a flicker, and it is the one large movement a sleeper makes.

## The soft dark where things meet is worked out when the bed is built

7 December 2026

**Decided.** Where a pillow meets a sheet, round a head that lies in a pillow, along the stitching of a quilt, there is a
soft dark that no lamp throws: less of the light that comes from all round gets in. For the bed it is worked out once,
when the bed is built, and not where the bed is drawn. For each way of lying the bed is seen from above as one surface,
the top of everything on it (mattress, pillow, duvet, sleeper), and from each point of the mattress, the pillow and the
duvet it is asked, in sixteen ways round and out to a third of a metre, how steeply that surface rises. The steepest rise
each way is where the sky begins that way. How a point's own surface slopes is left out, since a slope is not in its own
way, and a point with something lying on it gets nothing. The answers are three small grey pictures beside the bed's
file, each with a tile for each way of lying, and the page takes that shade off the light from all round and not off a
lamp's light, which throws shadows of its own.

The bedroom is drawn at one and a half device pixels for each CSS pixel, and the fitting room at two.

**Why.** It was measured, on a laptop with no fan, in a window of 1440 by 900, with the GPU's own clock, one frame at a
time. The bedroom drawn plainly takes 15 ms of a frame's 16.7 at two device pixels and 10 at one and a half: every pixel
of a room is lit by six lights. Working the same shade out on the screen for every frame, with the library's own pass for
it, added 44 ms at half size with sixteen ways out of each point, 24 with eight, 10 at a quarter size, and its smoothing
30 more; the cheapest of these that still looked like anything put the frame at 19 ms. A bed does not change while a
sleeper lies still, and has four ways to be: a picture for each costs nothing to draw and is the same on every machine.

**What is not right yet.** The shade is on the bed and not on the sleeper: the side of a face that lies against a pillow is
no darker for it. There is none in the fitting room, where a sitter meets a seat, and none in the corners of the bedroom.
While a sleeper turns over the shade goes from one picture to the other and is right for neither. Seen from above, a
thing is a column down to the bed, so the shade under an arm held off the pillow is too deep.

**Also considered.** The pass on the screen, as above. Leaving the lamp's two lights out of the room while the lamp is out,
to pay for it: the saving was about a millisecond, within what the readings wander by, and each time a light comes or goes
every material is made again, with nothing drawn for 50 to 170 ms, however often it has happened before. Shade painted at
the vertices of each sheet: a sheet has four shapes and a file's vertices one colour.

## Four things a face needs that its pictures cannot carry

7 December 2026

**Decided.** Four things are added where a sleeper is drawn, each by rule.

_The eyes are shaded by their lids._ The ball of an eye is painted as it is, and drawn darker by where a point of it lies,
seen from the eye's own middle: most just under the upper lid, a little above the lower, in the corners, and somewhat
everywhere, since an eye lies back in its socket. Where the lids' edges are is told as the eye closes and as it looks up
or down. The same shade is taken off the eye's shine, so that no lamp glints from under a lid. The clear front of the eye
is a little dull, so that a lamp shows in it as a soft point large enough to see.

_A brow is made of hairs that lie along it._ The scalp's hair is drawn in layers, each hair a point in each layer, which
is right for hair that stands. A brow's hairs lie almost flat, outward from the nose and a little up: each layer draws a
length of each hair, so that from in front a hair is a line. Lashes are each of their own length, thickness and lean, and
one in eight is missing. Under hair the skin has no shine: what shows between hairs is a scalp in shade.

_The skin's hollows are dark._ A lamp's shadows are worked out too coarsely to find the inside of a nostril or the fold of
an ear. The head's own picture of how open each point is to the light from all round says where those are, and a lamp's
light is kept out of them as well. The inside of a nostril is painted as skin in shadow and not as the wet lining of a
mouth. What comes through thin flesh from a lamp behind it has passed the skin's pigment twice, so dark skin lets through
less of it: an ear glows, and is no lamp.

_Cloth has a grain._ What a sleeper wears, the bed's linen and the room's curtains are cotton: threads half a millimetre
apart and the unevenness of a weave a few millimetres across, as a relief worked out from where the cloth was when it was
made, and a fuzz that catches grazing light in the cloth's own colour.

**Why.** Each was what gave a picture away when it was looked at: the white of an eye brighter than anything else in a
dark face, brows that were rows of dots from in front, nostrils pink inside, an ear brighter than the lamp behind it, a
sweater as smooth as paint.

**What is not right yet.** The lids' edges are told, not found: they are where the head model's lids are on one head, and
a head whose eyes are set otherwise would be shaded a little off. A brow's hairs all lie one way, as if combed. The grain
of cloth has no direction: it is cotton, and neither knit nor weave.

**Also considered.** Hair as separate strands: the scalp alone would be tens of thousands of them, each a mesh. A picture
of the brows painted by hand: nothing here is kept that a rule cannot make again.

## The camera's place in the bedroom is asked for, and the guide asks

7 December 2026

**Decided.** Where the camera stands in the bedroom is one of three places (the bed, the face, over the shoulder), and is
part of what the page says to the stage. A button at the top of the page moves it from one to the next and says where it
will go; a key and the palette do the same. The guided night puts it where each moment is best seen: at the face when the
caption speaks of the eyes, at the bed for a turn and for the room, over the shoulder for the still stretches. The guide
gives it back as it ends.

From the face's own place the lens stays open longer the darker the room is, by up to seven tenths more. And no
brightness on the page changes faster than over a second and a half: the dark between the two rooms, a lamp put out, a
playhead dragged from midnight to dawn.

**Why.** The first time the guide reached REM, where the caption says the eyes dart, the sleeper had turned to the window
and the picture was the back of a head. And a dark face in a room exposed for its sheets is a silhouette: a camera that
has come close to a face exposes for the face.

**What is not right yet.** The visitor cannot turn the camera by hand. Over the shoulder, the headboard is in the corner
of the picture.

**Also considered.** Having the stage go to the face by itself in REM: the stage draws what it is told and decides
nothing, and a camera that moved unasked would take the picture away from whoever was looking at something else.

## A hand can turn the camera, so far and no further

8 December 2026

**Decided.** From any of its places the camera can be turned about what it looks at: a drag over the scene takes the
scene with the finger, a wheel or two fingers drawn apart bring the camera nearer, and a double press puts it back where
its place has it. Whoever uses the keyboard puts the focus on the scene, which has a name and says what its keys are, and
does the same with the arrow keys, plus and minus, and Home. Being sent to a place undoes whatever turn a hand had given.

The fitting room has three places: the head and shoulders, the eyes, and the side of the head, where a band passes the ear.
There the camera goes all the way round the sitter, from ten degrees under the level of what it looks at to fifty-five
over it, and never nearer than the lens allows. Drawn back from the head and shoulders it comes down as it goes, by up to
six tenths of a metre, and so takes in the sitter and the stool and not the air over them.

In the bedroom each place has its own limits: the bed is seen from the foot round to a little past the side, from three
degrees over the mattress to forty-five; the face from the side it is turned to, and never from beyond the window's wall;
over the shoulder from behind the head and no further round than its other side.

A camera sent from one place to another goes round what it looks at the short way, keeping its distance, and not along a
straight line.

**Why.** The fitting room is for looking at a head from every side: where a band's electrodes lie is not all in front.
The bedroom's walls are drawn from inside alone and its furniture stands on one side of the bed, so there the limits
keep the camera where the room was built to be seen from, and clear of the lamp by the pillow. A straight line from
behind a head to in front of it passes through the head.

**What is not right yet.** A turn of the hand is not kept from one visit to the next. In the bedroom the camera cannot be
taken round to the foot of the bed's far side. Nothing on the page says that the scene can be dragged: the pointer
changes over it, and that is all.

**Also considered.** Arrow keys that turn the camera from anywhere on the page: they already move through the night, and
a key that does two things does neither. Turning the sitter instead of the camera: the picture is the same, but the
axes the sleeper is set down in are the ones the electrodes are placed in, and those stay still.

## The fitting room is lit as a portrait is, and its lamps go round with the camera

8 December 2026

**Decided.** The fitting room's first lamp is 84 candelas, some four and a half metres from the sitter's head, where it
had been 300. A pale board at the sitter's other side gives back about a seventh of that into the lamp's shadow, and a
third lamp behind the sitter draws an edge of light on dark hair and a dark shoulder. The floor gives back about four
parts in a hundred of the light where it gave back one, so that the lamp's pool on it is as it was.

The lamps and the wall one of them lights are on one frame, and the frame goes round the sitter with the camera, as a
photographer walks round a sitter with the lamp. From whichever side the head is looked at, it is lit as it is from in
front.

The sitter sits on a stool: a round padded seat on a column, with a ring to rest the feet on and a round foot. It is
built where it is shown, as high as the sitter's file says a seat is.

**Why.** Under the stronger lamp a dark skin burnt out to orange and a navy top turned a pale blue-grey: both were being
given some four times the light a camera is set for. And with the lamps standing still, the far side of the head and the
back of it were black, in a room whose purpose is to show where a band lies on a head.

**What is not right yet.** The third lamp throws no shadow, so some of it lands on the floor in front of the sitter
where the sitter should shade it. Cloth has no folds. The stool's pad does not give under the sitter.

**Also considered.** More of the light that comes from everywhere: it lifts the whole floor and the room is no longer
dark. A wall all the way round and lamps that stand still: the back of the head stays unlit.

## The edge of a shadow is a ramp, with no grain in it

8 December 2026

**Decided.** Every lamp that throws a shadow asks the shadow's picture sixteen times for each pixel, at the same places
for every pixel, spread over a round patch a few cells wide. The first lamp of the fitting room works its shadows out
for the middle of its light alone, where the sitter is: a cell of their picture is under two millimetres at the head.

**Why.** The renderer's own soft edge asks five times, at places it turns by a number of the pixel's own. Over an edge
as wide as a soft lamp's that is grain: on a cheek, and along the shadow of a collar, it was a field of dots.

**What it costs.** Nothing that could be measured: with it in both rooms no frame came late (see the next entry).

**Also considered.** Shadows kept as a mean and a spread, which blur without grain: light leaks through where two
shadows cross, and the blur is two more passes each time a shadow moves.

## What a frame takes is measured while frames are drawn

8 December 2026

**Decided.** `npm run cost` opens the built site in Chrome on this machine's own GPU, at 1440 by 900 and two device
pixels, keeps the stage drawing, and reads back the GPU's own time for a frame: in the fitting room from each of the
camera's places, and in the bedroom from each of them at four hours of a night. Beside each it says how far apart the
frames came, and whether any came late. An address that asks for it has the stage keep those times; no other does.

Measured so on 8 December 2026, with the soft shadows and all the lamps: the fitting room took 10 to 17 ms a frame (the
eyes from as near as the camera goes were the dearest), the bedroom 10 to 12 ms, and no frame came late in either.

**Why.** The first way of measuring asked for one frame at a time. A GPU that is asked for a frame now and then runs
slowly to save power, and the time it then takes says little: drawn at two device pixels and at one and a half, a little
over half as many pixels, the fitting room took 13.0 and 11.8 ms. What counts is whether frames come on time while they
are being drawn one after another, and that is what is now told.

**What is not right yet.** The time the GPU tells is near a frame's length whatever is drawn, as long as it fits: it
shows when a frame does not fit, and not how much room is left. The command does not yet play a night, or run for long
enough to warm the machine.

## A crop of hair has a mat under it, and an open eye has its lid clear of the iris

8 December 2026

**Decided.** Near the scalp the hairs of a crop are pressed together: the lowest part of the hair's height is a mat,
whole where the head of hair is full, in patches where it is thin, and ragged where the hair comes in at its line. Above
it the hairs stand apart, as before. Coily hair's locks are two or three millimetres across where they were four. The
tips of hairs are given a little of any light as if it were their colour, for what the outside of a hair gives back. The
edge of every hair, brow and lash is smoothed by the samples the renderer takes within a pixel.

An eye that is open has its upper lid lifted clear of the iris: four tenths of the face the lids make to look up. A
lid follows the eye up and down from there, and comes down from there to close. A sleeper of whom the night says
nothing sits awake, with the eyes open so. A lower lid's lashes are fewer, finer and shorter than an upper lid's.

**Why.** From the side, a short coily crop was a scatter of dark dots with the scalp between them: each lock a disc in
each layer, and nothing under them. Hair that is nearly black gave back so little light that, once the room was lit as
a portrait is, it had no shape. Brows a few pixels high were rows of dashes.

The head's lids at rest lie half over the iris, as a drowsy face's do: measured, the upper lid's edge is eight degrees
above the way the eye looks. That is right for a face falling asleep and wrong for a sitter who is asked to look left
and right. Lower lashes drawn as upper ones are were a comb under each eye.

**What is not right yet.** The lift is one number for every head, found on the first. Hair has no highlight that moves
as the head turns. At the hairline single locks are still discs.

## The lens is set for the face it looks at

8 December 2026

**Decided.** From the face's own place in the bedroom the lens stays open longer than the room alone asks for: by up to
0.45 times more the darker the room is, and by up to 0.55 times more the darker the skin is, at any hour. How dark the
skin is is read from the head's own picture of it when the sleeper is loaded. This replaces the single figure of seven
tenths, for the dark of the room alone, decided the day before.

**Why.** A dark face on a white pillow is lost at the opening that suits the pillow, at dawn as much as at night: the
first sleeper's skin gives back six parts in a hundred of the light, and the pillow more than ten times that.

**What is not right yet.** The fitting room's lamp is set for the first sleeper's skin, and is not yet set by whose skin
it lights.

## A band is laid on the head by rule, where the engine listens

8 December 2026

**Decided.** The band a sleeper wears is worked out where it is shown, from the head and from the engine, and from
nothing else. The engine has one function that says where a device's electrodes lie on a head, the device being worn
as it is: the lens listens at those places, and the band is drawn from the same ones.

The engine knows a head as a ball and a place on it as a direction. A head's file says where each standard site is on
the head itself. Between the two there is one way from a direction to the skin: toward where the sites about that
direction are, and out to the skin, which is found on a map of the head made once from the skin's own triangles (how
far the skin is from the middle of the head in every direction, the nearest of it and the furthest: over an ear they
differ). An electrode the engine has at a site is drawn at that site.

The band is a strip round the head on the ring of sites its forehead electrodes are on, with a tab behind each ear to
the electrode there. A band drawn tight lies flat and the sites of a real head do not, so the strip lies in the flat
nearest to them all, and its electrodes are marked where they are, which need not be on its middle. It is a little
above the line of its electrodes, so that its lower edge is clear of the brows. Where the head is hollow under it, it
goes straight across. It lies over whatever hair is there, and the hair under it is pressed down in the hair's own
drawing. Moved by its fit (higher, tilted, turned), it is worked out again: seven milliseconds.

It is an original design: ribbed knit the colour of stone, a small dark box over the middle of the forehead, and a ring
of thread on the outside over each electrode.

**Why.** A band made as a file would fit one head, worn one way. This one fits every head that carries its sites, and
goes where the visitor moves it. And a picture of electrodes that was made apart from where the engine listens could
come to show them somewhere else.

**How it is checked.** On a made-up head (an egg with ears): no point of the strip or of a tab is inside the skin, each
electrode's mark is on the line from the middle of the head to where the engine has the electrode, and the band goes
where a fit carries it. In the built site: the band is not there before it is fitted, is there after and in bed, is
higher when it is moved higher, and is gone for a laboratory's glued cups.

**What is not right yet.** A band is the same strip for every device that is worn, whatever the device is. One turned
far enough puts a tab across an ear, and the tab goes through it. How tight it is worn shows in nothing.

**Also considered.** Working the map of the head out when the head is built, and shipping it: it would be one more file
for each sleeper, to save thirty-three milliseconds once. Sliding the strip so that every electrode is on its middle:
it would then not be flat, and from behind it was seen to wander up and down the head.

## A band's electrodes are marked by their contact, seen among the sites, and moved by hand

8 December 2026

**Decided.** The mark over each electrode takes the shape of its contact, the same shapes as beside a trace: a ring
that is filled for a good contact, half filled for a fair one and empty for a poor one, and a cross for an electrode
that is off the head. Where there is room in the window, each mark has its name and the word by it (AF7 · Fair); from
across the room, where the names would lie on one another, there are none. The stage is told the contact the trace
deck shows, for the moment its page begins.

A button looks through the hair and the band: the hair is thinned away, the band's cloth and box are drawn faint, and
every standard site the head's file carries is marked on the scalp by a dot and its name. The marks over the band's
electrodes stay as they are, so that where they fall among the sites is seen. The skin stays solid.

The band can be taken hold of in the scene: a drag that begins on it moves it up and down the head and round it, in
whole millimetres and degrees, as far as a band can go, and a double press on it puts it back as it was designed to
sit. A drag that begins anywhere else still turns the camera. How far it is tilted and how tight it is are set in the
Band sheet.

**Why.** Dragged up into the hair, an electrode goes from fair to poor and its trace goes with it: that is what the
fitting room is for, and it is seen best where the hand, the mark and the trace are on one page. A head whose skin was
drawn faint as well was tried: against a dark room a dark scalp all but vanished, and sites on the far side of the head
showed among those on the near side.

**What is not right yet.** A pull cannot tilt the band or tighten it. Nothing on the page says the band can be taken
hold of. The sites' names are drawn in the scene and are small from far off; they are not read out.

## What a reviewer who had not seen the work said of six pictures, and what was changed for it

8 December 2026

**Decided.** Six pictures are the standard a sleeper is judged by: the fitting room at three-quarter view, close on
the band and an ear, the eyes open, the bed at night, the sleeping face, and the same face at dawn. Each is an address
of the look page (`shot=fitting-room` and so on), so that the same picture can be taken again. Each has a list of what
a photograph of the same thing would show. A reviewer who has seen neither the code nor an earlier picture reads the
lists and the pictures, and says what gives each picture away as drawn.

The first such review said that none of the six read as a photograph. What it put first, and what was done:

- _Light with no source._ The bedroom at night was an even blue wash, its window the darkest thing in it. Of the
  moon's beam through the window, three quarters was being given back from the walls as light from everywhere: a
  quarter is now, the moon is about twice as strong, and the sky seen through the window is as bright as a sky with a
  moon in it. The room is a patch of moonlight, with the window's bars across it, and dark elsewhere. The night
  pictures are taken in the small hours, when that patch has reached the pillow.
- _A world that ends at a line._ The fitting room's floor stopped against black. Its wall now comes up off the floor
  in a curve and is of the floor's own colour; a lamp behind the sitter is strong enough to be seen on the hair and
  the far shoulder.
- _Eyes that were stuck on, and bruises under them._ The socket keeps a third of the light off the ball, where it
  kept a sixth. A hollow of the skin is darkened only where it is deep: the rule that keeps a lamp out of a nostril
  had been reaching the skin under the eyes.
- _Two skins on one body._ The body's picture is paler and yellower than the head's. Where a sleeper is loaded, the
  two are compared and the body's skin is toned to the head's.
- _Detail that breaks up._ The band's ribs are left out before they are fine enough to break into bars. The mat of
  hair ends in a bevel and not a wall. The tips of hairs are finer, and their sheen is broad and dull.
- _A band on the brows._ The band is narrower in front and its electrodes are along its lower edge.

**What it said that is not done.** Cloth has no folds, anywhere: the top, the trousers, the pillow, the sheet. The
duvet rises to a point over the chest. The sitter is posed as a mannequin is, the same on both sides. Lips are too
red. Lashes are a line. Nothing darkens where two things touch, outside the bed. A shadow is as sharp far from what
throws it as near. Each of these is in what is built when a sleeper is built, or needs a picture baked for it, and
none was to be had in a night.

**A second review,** by another reviewer, of the pictures as they then were, put three of the six a class higher
(the fitting room, the band and the sleeping face: good real-time graphics, where they had been dated) and none a
photograph. It named light with no softness and nothing dark where things touch, hair and brows and a band that
broke up, and cloth as a shell. After it:

- The sky's light comes in by the window alone and throws wide, soft shadows: at dawn there had been none.
- A wall has a thickness to the light. A line of moonlight had run up one corner of the bedroom, where the edge of
  one wall's shadow met the next wall.
- The sky seen through the window pales toward the horizon.
- The fitting room's shadow is wider the further it falls from the sitter.
- The brows are five millimetres lower on the head, where a brow is, and clear of the band.
- A band's ribs and the grain and joints of wood are left out, by degrees, before they are fine enough to break up
  into bars and dots.
- Pores are finer and lower, and the skin's sheen duller. Hairs are finer at their tips and where the hair is coming in.

**A third review,** of the pictures after those changes, put the open eyes a class higher (good real-time graphics)
and the sleeping face a class lower: with the light better, what things are made of showed more plainly. It named
cloth first, with no fold in it anywhere; then skin that shone like plastic and glittered from close; then a bedroom
with nothing dark where things touch and no shadows at dawn. After it:

- What is worn is creased where the joints under it bend (the entry on creases, below), and what is seen of its
  inside, at a collar or a hem, is dark.
- Skin's pores are half as deep: in a highlight they glittered. It throws back less light (an index of refraction of
  1.4, as skin has), is drawn a little duller than its picture says, and is blotched, a little, in tone and in
  dullness.
- The skin's own rule lays less pigment round the eyes, where it read as a bruise, and makes lips less red. The
  asset tests that held the old amounts hold the new: lips redder than cheeks by a tenth and more (it was a
  quarter), and round the eyes between one and four parts in a hundred darker than the cheeks (it was five and more).
- Single hairs are not drawn where a layer of the hair is seen along itself: at the head's outline they were dots,
  pepper on the pillow behind.
- Most of the sky's light in the bedroom comes straight in by the window, so that what stands in its way at dawn
  throws a shadow that is seen; its shadows are worked out more finely where the bed is. The moon's shadows are
  softer.
- The bedroom is darker where its walls, floor and ceiling meet, under the bed, and where the bed and the table
  stand against them.
- A band's ribs are as low as a knit's. The fitting room's lamp behind the sitter stands more behind than beside,
  and no longer grazes the nose.

**A fourth review** ranked the six otherwise than the third had: the sleeping face highest, and the fitting room and
the open eyes a class lower than before, with little changed in those two between the passes but creases and a
shade on the floor. The class a reviewer gives is a coarse measure and moves from one reviewer to the next; what
each names is what is used. This one named cloth and surfaces again (clothes with no seam, cuff or weave, and folds
too evenly spaced; walls and a floor of one flat colour), then the hair (a hard outline, now that single hairs are
gone from it, and a hairline in specks), then light that does not tie the sleeper to the room (a band and a pillow
burnt white in the moon's patch, nothing given back from the pillow to the jaw, eye sockets too dark). After it:

- The eyes are looked at through a lens three times as long as the room's own, from across the room. From an arm's
  length a face was all nose.
- Folds are unevenly spaced along a limb.
- The moon is paler: under a bluer one a blue top was more vivid by night than by day.
- Less of a lamp shows through an ear, the band's cloth is a darker stone, and the lamp behind the sitter stands
  behind, where it no longer catches the side of the nose.

Named four times and not yet done: cloth's outline, seams and weave seen from across a room; bedding with no
crease; the sitter's pose; a hairline that thins through single hairs; a pale pillow burnt white where the lens is
opened for a dark face in the moon's patch.

**Why this way.** Whoever made a picture knows what it is meant to show and sees that. Someone who does not, sees
what is there.

## What is worn creases by rule, where the joints under it bend

8 December 2026

**Decided.** A garment's folds are a relief on the cloth, worked out where it is drawn. They lie across the limb at
each joint the garment covers: inside the elbow, under the arm, in the lap, behind the knee. They are deepest at the
joint, on the side the joint closes toward, and as deep as the joint is turned from its rest in the pose of the
moment, so that they come and go as the sleeper moves. The waist creases as far as the hips are bent, and a trouser
leg rests in folds above the foot whatever the pose. No two folds are alike: each wanders, one is deeper than the
next, and there are stretches with none. They are laid on the cloth with its grain, from where each point was when
the garment was made, and go with it.

**Why.** Three reviewers who had not seen the work named cloth first: smooth as a moulded shell, with no fold
anywhere. Folds that follow the joints need no picture for each pose and nothing worked out ahead: the pose itself
says where the cloth is pushed together and how far.

**What is not right yet.** A relief changes how cloth takes the light and not its outline: the edge of a sleeve is
as smooth as it was. The folds are in the same places on every wearer. Bedding has none: the duvet, the pillow and
the sheet are as they were.

**Also considered.** Cloth simulated in the asset build for each pose, as the duvet is: it would give the outline
too, at a build step for each garment and pose, and may yet be done. A picture of folds baked for each pose: as many
pictures as poses, and nothing between two poses. Folds from how far the cloth's own triangles are squeezed: every
point would need its neighbours each frame.

## A sleeper's files are listed by the pack, fetched by the page itself, and counted as they come

8 December 2026

**Decided.** The pack step (`npm run pack`) writes, beside each built sleeper, a list of the files the stage asks for
and the size of each. A lock in the repository names the same files with their hashes, and the site's build puts them
into the built site, so that a copy of it on any static host is whole. The stage reads the list first, fetches every
file itself and counts the bytes as they arrive, then hands them to the loaders that read them, under addresses of
the page's own making. The workbench says how much has come ("5.8 of 9.2 MB") beside a button that stops it. Stopped,
the still stays, and a button fetches the files after all. While files are on their way the still is kept, however
long they take: the still is of the sleeper, and the room without them is not.

The page's policy now lets the page fetch what it holds itself (`blob:` among the places it may ask). It is the
widening that the entry on a head's pictures foresaw, and it names no place outside the page.

**Why.** A sleeper is nine megabytes. On a slow line that is a long wait with nothing said, and on a metered one it
is a cost the visitor did not choose. Bytes can be counted only by whoever reads them as they come, and the loaders
do not say; and only a list made beforehand gives the whole before any of it is here.

**What is not right yet.** Nothing is packed smaller: the files are sent as they were built, 6.8 MB of them once a
host has compressed what compresses, against 30 MB allowed for the first sleeper. Meshes are to be packed with
meshopt and pictures as KTX2. The first needs a decoder that is WebAssembly, which the page's policy does not yet
allow; the second needs an encoder that is not on the machine. One picture in the list, of where a face flushes, is
not drawn yet.

**Also considered.** Counting files and not bytes, which the loaders can tell: the largest file is a third of the
whole, and the count would stand still for most of the wait. Letting the browser's own cache hold what was fetched
ahead while the loaders ask again: where nothing is cached, everything comes twice. Handing the loaders the bytes
and no address: the model's loader takes addresses only.

## A scene whose GPU is taken from the page is made again, over the still

8 December 2026

**Decided.** A browser can take the GPU from a page: a driver is started again, a laptop wakes, too many pages ask.
The stage then draws nothing more and says so once. The still that the page opened with is shown again, the stage is
let go, and another is made on a canvas of its own, with the sleeper, the band and the hour it had. This is done
twice at most while a page is open. After that the still stays, and the night goes on without the moving scene, as
it does in a browser that cannot draw one.

**Why.** A scene that has lost its GPU is a black rectangle that never comes back, and the page looks broken though
nothing in it is. The still is always there to fall back on, and a stage is made from what the page already knows.
Twice, and not for ever: a GPU that keeps going is not brought back by asking again, and each new stage fetches and
builds a sleeper.

**How it is checked.** The built site is drawn with WebGL 2 and its context is lost on purpose: another scene comes
in over the still with the sleeper seated. A WebGPU device cannot be lost on purpose in a way the renderer reports
(it takes a device that was destroyed for one that was meant to be), so that path runs the same code and is not
itself checked.

## The glass looks at a scene that only breathes once a second

8 December 2026

**Decided.** Glass over the scene repaints what is behind it on every frame only while something in the scene is
seen to move from one frame to the next: the camera goes somewhere, the light changes with a room or with an hour
moved by hand, the sleeper sits up or turns over, a band comes down onto the head. While the sleeper only breathes,
or their eyes move under their lids, or the hour goes by as a clock does, the glass looks once a second, for a
frame or two. The stage says of each frame which kind it was, and the copy of the scene that the glass reads is
kept only of the frames it looks at.

**Why.** A night played for a minute with its traces open, on a laptop that had rested, dropped 36 frames in a
hundred: 44 a second, where 60 are asked for. The page's own thread worked 11.2 ms for each frame. With plain
controls and no glass, the same minute dropped none and the thread worked 3.7 ms. The glass was looking, sixty
times a second, at a chest that rises by less than can be seen through it; and a night is that scene for hours.
Looking four times a second still dropped 2.3 in a hundred (7.8 ms a frame): each look costs every piece of glass a
picture, and beginning and ending a look costs more than the frames within it. Once a second drops 0.3 in a
hundred (4.1 ms a frame, 59.8 frames a second), and is not seen: nothing behind the glass changes in a second by
as much as the glass blurs.

**How it is measured.** `npm run soak` plays a night and counts the page's frames: those that came at the screen's
next refresh, those that missed it, the longest piece of work on the page's thread, how few pixels the stage came
down to, and what is drawn while the night is paused. A frame is counted in time if it came no more than 20 ms
after the one before. The first measure, 17.3 ms, failed a minute in which no frame missed its refresh: the
browser's count of when a frame begins wanders a millisecond or two about a sixtieth of a second, and a frame that
has missed comes twice that late, with nothing between. What is asked is unchanged: 95 frames in a hundred at the
next refresh, and fewer than one in a hundred dropped.

**What is not right yet.** A minute has been measured, and not ten. The rule knows two kinds of frame and nothing
between: a light that changes fast while a night is played many times faster than a clock is looked at once a
second.

**Also considered.** Tinted glass in place of clear while a night plays: it costs nothing, and the room is no
longer seen through the controls. A copy of the scene at half its size: the copy is not what costs. Fewer pixels
for the stage: the stage was not what was late, and the rule that tries fewer found they did not help.

## The scene is drawn at one of four tiers, and a machine is measured for its own

8 December 2026

**Decided.** The scene is drawn at one of four tiers: Finest, Fine, Light, Lightest. Each leaves out something the
one above it has, and none changes what is shown, only how finely:

- the most device pixels each room is drawn with, and the fewest it comes down to when frames come late;
- how fine the pictures of the lamps' shadows are (half as fine each way from Light down);
- how many layers a crop of hair is drawn in (28, 28, 16, 10);
- the fine relief of skin and cloth: pores, grain, creases, a band's ribs (left out from Light down);
- a lamp showing through thin flesh (left out at Lightest);
- the scene behind the glass (at Lightest the glass is tinted, and looks at nothing).

Fine is what a laptop with no fan draws at 60 frames a second. Finest differs from it in the bedroom, which it draws
at two device pixels for one.

A machine with no tier is measured for one when the page first opens there, before anything of the scene is made.
A fixed piece of drawing is timed: a rule of twenty-four parts worked out at every point of a picture a thousand
pixels each way, four times over. It is drawn six times, the first is not counted, and the middle of the other five
is taken. The tier goes by how long that took against the same laptop's own time: up to two fifths of it, Finest; up
to two and two fifths, Fine; up to six times, Light; beyond that, Lightest. The tier is kept, and the next visit does
not measure. A visitor can choose another in Settings: the scene is made again at it there and then, and a choice is
never measured over.

**Why.** The scene costs a GPU mostly what it works out at each pixel, and machines differ in that by tens of times.
The piece that is timed is that kind of work and none of the scene itself: it is the same piece whoever sits in the
room and whatever the hour, it is timed before the sleeper's files have come, and it is not held to the screen's
sixty frames a second as the scene is. The steps between tiers are wide on purpose. A laptop with no fan took over
half as long again to draw the same picture once it was warm, and it is to be given the same tier warm as cold.

**What is not right yet.** The steps are set from one machine. The tiers below Fine have been drawn here and not
looked at by anyone who had not seen the work, nor run on a machine that needs them: there is none to hand. The piece
is work at each pixel and nothing else, so a machine that is slow at something else is not found out by it: the
stage's drawing of fewer pixels when frames come late is what takes that up.

**Also considered.** Timing the scene itself as the page opens: it needs the sleeper there, differs from sleeper to
sleeper, and cannot be seen to go faster than the screen. Asking the browser what GPU it has: a list of names to
keep, and a name says nothing of a machine that is hot.

## A breath, a flush and a leg that stirs are drawn from the engine's record, by rule

8 December 2026

**Decided.** What the engine's record of a body says, and can be seen, is drawn:

- **The chest and the abdomen,** each from its own part of the record. Each swells the body and what is worn over
  it, outward along the surface's own way out, where the spine's joints say the chest and the belly are: by 18 mm
  and 22 mm at the deepest breath, most where the surface faces forward and not at all at the back. One who sits
  breathes as one who lies does. In a quiet breath the two go together; where the record has them against each
  other, they are drawn so.
- **The head's tilt,** the third of the head's three angles.
- **A flush:** more of the red comes back from the skin where the file's own picture says a face flushes, as far as
  the record says it is flushed.
- **A limb that moves:** the leg that lies uppermost is drawn up, its thigh three tenths of the way to where it is
  when the sleeper sits and its knee bent twice as far, so that the foot stays on the bed. It follows what it is told
  over a third of a second. The duvet rises over that leg, and nowhere else.
- **The duvet over a limb** is lifted near the limb and not far from it: lifted everywhere a limb's ridge reached, the
  whole cloth came off the bed and its hem hung in the air. This holds while the sleeper turns over as well.

A rehearsal goes with it: forty seconds of a body written out by rule, in the engine's own record. A breath stops, is
fought for with chest against abdomen, and comes back with a gasp and a flush; the face twitches and the eyes dart
under their lids; a leg is drawn up; the sleeper turns onto a side; the jaw clenches and the mouth falls open. A test
plays it through to what the sleeper is told, and `npm run clip` films it on the stage, from the bed and from the face.

**Why.** The body is the signal: what the engine says the body does is what is seen, and nothing else. The engine's
nights have little of this yet, and the stage is to be ready for all of it. It is drawn by rule from the joints, and
not from shapes made for each body in the asset build: a sleeper built the same way breathes without anything
further being made for them, and a top rises with the chest under it because both follow one rule.

**What is not right yet.** A breath moves the front of the trunk and nothing else: not the shoulders, not the back.
Snoring has nothing to be seen by. While a sleeper turns over, the duvet stands in peaks over the limbs, and a hand
can come through it. The film of a dream (the night's first REM period, at the face, with the traces) shows the face
too small and too dark for the eyes to be seen moving under their lids.

**Also considered.** Shapes for a breath made in the asset build, one for each body and each garment: more to build
and to send, and two shapes that have to agree where one rule cannot disagree with itself.

## Hair worn long hangs by rule, and is drawn along the lines it hangs in

8 December 2026

**Decided.** Hair that is too long to stand is worked out as locks. Each is rooted on the scalp where the head's
own picture says hair grows, no nearer the next than the style allows. It sets out along the scalp, combed aside
and back where it is rooted over the front of the head, and from there goes the way things fall, a step at a
time, except where something is in its way: the head, the neck and shoulders, the pillow and the mattress. It
slides along whatever that is. A lock rooted higher lies over the locks rooted below it. Under a band the hair
is held to the head.

Nothing is remembered from one moment to the next. The same head, held the same way, has the same hair; when
the sleeper turns over, or sits up, or a band is put on, the locks are hung again as the head now is. Hanging
a full head of loose hair takes about six thousandths of a second, and a head of locs under two.

What is drawn goes along the locks. Locs and braids are ropes: a loc matted, lumpy and blunt, a braid plaited,
each with a wide flat foot where the hair of its own patch of scalp is gathered into it. Loose hair is a sheaf
of fine ribbons beside each lock, every ribbon a few hairs wide and turned to face the eye, over one broad dark
ribbon that is the hair underneath; it waves or curls by its kind. It is lit as hairs are: by the angle between
the hair and the light, with a highlight from the outside of the hair and a broader, coloured one from within.
Coily hair worn loose does not hang at any length: it stands out from the head all round, and is drawn as a crop
is, only deeper. Under long hair the scalp has short hair on it where any would be seen.

A band lies on hair no deeper than eight millimetres: deeper hair is pressed down to that under it.

When the way hair is worn is changed in the Sleeper sheet, its length is changed with it where it has to be: a
crop of two centimetres is not worn as locs to the shoulder, so it is given the usual length of hair worn that
way, and the sleeper's own length again when it is worn as they came.

**Why.** A visitor can change how a sleeper's hair is worn, and the contact model answers to it, so every way
of wearing it has to be something on the head, in bed as well as sitting up. Hair made by rule in the browser
costs no download, fits any head that is built and any length, and lies where the pillow is in each way of
lying, which a groom made once in a modelling program would not. Working it out afresh from how the head is
held, with no memory, keeps a night the same every time it is played.

**What is not right yet.** Hair has no weight on other hair: locks cross one another, and loose hair has no
body of its own beyond the order it is laid in. It does not swing; it is where it would come to rest. A lock
can jump from one side of a shoulder to the other as the sleeper turns. The head's own small turns in sleep
carry the hair with them only once they are large enough to notice. Loose hair is ribbons, and close to, a
ribbon is seen to be one; its ends are cut off, not fine. Curly hair is a scribble close to. Braids have no
beads, ends or parts, and their outline is smooth. Cornrows are not drawn. The neck and shoulders the hair lies
on are a few round rods of fixed size, not the body. Hair does not go under the duvet, or over a hand.

**Also considered.** Hair cards with a painted picture of strands: the usual way, and it needs a groom and its
pictures for every style, length and head. A simulation that carries the hair from one moment to the next:
right for a film, and a night that is played twice would not be the same twice. Hanging every fine hair by
itself: forty thousand steps for each turn of the head, where a hundred and seventy locks say as much.

## Inside the head is the cortex as the engine models it, made by rule

8 December 2026

**Decided.** On request the head is looked into. The hair is thinned away and the band's cloth drawn faint, as when
the head is looked through; the skin over the skull gives way to a faint shell of the same shape, plainest at its
outline; and the cortex is there, in its place, with the band's electrodes still where they sit. The face is left as
it is. For as long as the head is looked into, a line on the page says what is seen: a model of fifteen patches of
cortex, each tinted by what it is making, and not a picture of single cells.

The cortex is the engine's own: its fifteen patches, each under the standard site it is named for on the head that
is there. Each patch is one flat tint of what the engine says it is making at the moment the traces show, from the
same score: dark in a slow wave's down state and pale in its up state, green for a spindle, amber for the alpha
rhythm, sand for a sharp wave. A point of the surface belongs to the patches it lies nearest, in shares, so that a
tint passes from one patch into the next and a slow wave is seen to cross the head. Nothing glows, and nothing moves
but the tints.

The surface is made by rule from the head it lies in: under the scalp by the thickness of scalp and skull, in every
direction above the brow and the ears; flat underneath, lower at the sides; cleft along the middle; and furrowed by
lines that wind as a cortex's do, worked out where they are drawn.

**Why.** What is shown inside the head has to be what the electrodes are hearing, or it teaches something false: so
it is drawn from the engine's record of the cortex and from nothing else, as the body is drawn from the engine's
record of the body. A surface made by rule fits every head that is built, needs no file from anywhere, and claims no
more than the model has: fifteen patches, and furrows that are plainly a drawing of furrows.

The skin is left out over the skull and not made see-through as a whole. Drawn see-through, the whole head went
through another pass of the renderer, which left small marks on the face even when it was not looked into; and a
face that fades shows teeth and eyes hanging in the air.

**What is not right yet.** The skull is not a thing of its own: the shell stands for skin and bone together. In REM
the eyes' own sources are not shown turning with the gaze. An electrode cannot yet be pressed to show which patches
it hears well and which it is nearly deaf to. The furrows are the same on every head, and the surface has no lobes:
it is a dome with a flat floor. The tints have no key on the page beyond the line that names them.

**Also considered.** A brain surface from an open atlas: the right shape, and a file to fetch, to license, to fit to
each head and to keep. A glow where a patch is active: brighter than anything in the room, and the rule here is that
light is physical. A hash or a dither to fade the skin: grain over the face.

## The stage draws fewer pixels when its frames come late, where fewer help

8 December 2026

**Decided.** While frames come one after another, the stage counts how far apart they come, thirty at a time. If they
come late (further apart than 19.5 ms on the average: one in six has missed its turn), it draws fifteen parts in a
hundred fewer pixels each way, and looks again. That step is a trial: if the frames that follow it come no sooner, the
pixels are given back and no fewer are tried for a minute of drawing. If they do come sooner and are still late, it
steps again, down to the least a room is drawn with (one and a quarter device pixels for the fitting room, one for the
bedroom). When frames have come on time for ten seconds of drawing, some of the pixels are tried again. Each room begins
with all of its own.

**Why.** The same tree was measured twice in one night with `npm run cost`. Just after midnight no frame came late in
either room. Three hours of building and testing later, on the same laptop, the eyes from close took 24.6 ms where
they had taken 15.2, and frames in the bedroom came 22 ms apart: the tree as it was at midnight, built again beside the
new one, measured the same as the new one. A laptop with no fan slows as it warms, and a picture it drew in time an
hour ago it draws late now. Frames that come late are seen; a picture a little less fine is not.

And not all lateness is the stage's. In the bedroom, at the least pixels it is allowed, the GPU took 7 to 9 ms over
the stage's picture and frames still came 18 ms apart: the page over the scene, or something else on the machine, was
what was late. Fewer pixels buy nothing then, which is why a step that does not help is undone.

**What is not right yet.** The rule judges by how far apart frames come, which is all a page can know of them without
asking the GPU: it cannot tell a picture that is nearly late. The quality tiers the page is to have, chosen by a short
benchmark, are not there yet: this is one tier that bends.

## The body that is drawn keeps to what a sleep laboratory sees

8 December 2026

**Decided.** The stage was read against the engine and against sleep science by a reader who had not built it. What
that reading found wrong was put right, and what it found and was left is listed here.

- **A breath has one shape.** The engine's rule for how full the chest is through a breath (drawn in as a smooth
  swell over that breath's own share of it, let out quickly at first and then tailing off) is what its belts read.
  The record of the body now says how full the chest and the abdomen are at the moment, by that rule, and the stage
  draws that number. Before, the stage had a shape of its own: close to the engine's, and not the same.
- **The duvet shows the abdomen.** It rises over the chest and over the abdomen, each from its own part of the
  record. When the two go against each other, as they do against a closed airway, that is now seen on the bed, where
  before the duvet rose with the chest alone and an effort to breathe looked like a breath.
- **A limb moves all at once and is let go slowly,** and the leg that moves is the same leg until the movement is
  over, however the sleeper turns meanwhile. The engine says only that the limbs move or do not: the stage gives the
  movement its shape.
- **Every electrode has a seat and a mark.** A device that listens over the top of the head has an arm up from its
  strip to each place: before, an electrode above the strip was not drawn at all, which left a headset of fifteen
  with eight. The electrode the others are measured against has its mark on the face of the box that sits over it.
  An electrode of which nothing is said has no mark: before, it was drawn as touching well.
- **Alpha is made less at the front of the head, as far as real nights allow.** The engine made it three
  quarters as strong at the front as at the back, and the cortex inside the head was amber all over when the eyes
  closed. It is now made a little under two thirds as strong at the front. It cannot be made much less: a band on
  the forehead, measured against a mastoid, records a good deal of alpha on real nights (from 0.37 of what the
  back of the head shows, upward), and in this model most of what such a band records has to be made under it. On
  the traces the rhythm's power at the back over the front, against a mastoid, is now 1.31, where real nights
  have from a half to two and a half; through the paired band over the back it is 0.41, where they have 0.37 to 4.06.
- **One who lies on the front has the head turned,** and the engine now takes it so. It took the face to be
  straight down and pressed the forehead's electrodes; the pose that is seen has the head turned well to the right,
  with the left ear in the pillow. The engine now has that turn as a number of its own, the same as the pose's, and
  by it the electrodes of the left of the head are the ones that are lain on. A test holds the two numbers together.
- **Inside the head a slow wave is tinted by the square root of its size.** It is several times larger at the very
  front of the head than at the back; tinted by its size it was two patches blinking, where a wave crosses the head.
- **The rehearsal was written again.** The stage is tried with a minute of a body written out by rule. Its apnoea
  was not an obstructive one: the effort stopped and began again, came twice as often as the breaths, died away
  before the airway opened, lasted ten seconds and ended in a flush. Now the effort never stops, comes at about the
  rate of the breaths before it and grows, the last the largest, chest against abdomen, for twenty-two seconds; the
  airway opens in the middle of an effort, with one deep breath, the mouth open, the brow drawn and the head
  lifted, and then quick deep breaths that settle; nothing shows in the skin. The eyes of its dream jump and drift
  back, where they swung like a pendulum; its twitches last a tenth of a second or three, where they took more than
  half a second; and the stage it is in is REM.

**Why.** The body is the signal. What is drawn has to be what the record says, and the record has to be what a
body does, or the picture teaches something false with all the authority a picture has. A rehearsal that is not
physiology tries the stage with what no night will ever send it.

**Left as it is, and known.**

- Alpha is still made at the front of the head, two thirds as strong as at the back. In a head it is made at the
  back, and reaches a forehead band through the bone and through the mastoid the band is measured against. The
  model's mastoid carries too little of it, so the front has to make its own for the traces to come out as real
  ones do. The picture inside the head is of what the model makes, and shows it so.
- The record cannot say that a chest is drawn in below where it rests, which is what the chest does against a
  closed airway: it says only that the chest is empty while the abdomen is full.
- One leg is drawn for a movement of all the limbs. The two eyes are told as one.
- The band slips a little up or down the head each time the sleeper turns, in the engine. It is not drawn slipping.
- The marks on the band are for the moment a page of traces begins, as the marks beside the traces are.
- The size of the head can be changed in the Sleeper sheet: the engine's head changes, and the head that is drawn
  does not.
- The bedroom is lit by a moon and by the dawn. The engine's room is dark all night. Nothing in the engine answers
  to light yet; when something does, the two have to be one.
- The moon's patch is on the pillow from about a quarter to two until half past three: before the long REM
  periods of the morning, which is when it was meant to be there.
- A movement of the limbs is the same for a jerk of a foot and for turning over: the engine has one channel for both.

**Also considered.** Alpha made a third as strong at the front, or half: the picture inside the head is plainer
and the night's own rows all pass, but what a forehead band records of it falls with it, and as it now stands that
is already near the least that any of the real paired nights shows. Leaving the rehearsal and saying it was only a test of the stage: the clips made from it are
what the body's drawing is judged by, and they were judging it by the wrong thing. Having the stage tint alpha by
where it is known to be strongest, whatever the engine said: the stage draws the record, and a record that is wrong
is put right in the engine.

## A fifth look found a fault at the hairline, and what else was changed for it

8 December 2026

**Decided.** A fifth reader who had not seen the work looked at the six pictures and called every one of them
dated, and two of them broken: for a white, ragged line down the temple, at the edge of the hair, and white specks
in the brows.

That line was a fault, and a new one. The skin of the head is cut away over the skull when the head is looked into,
and for that it had been given a wholeness that can be less than whole. Its colour is shaded under hair and under
the brows, and the shade had been taken into its wholeness with its colour: so the skin under hair was cut away as
well, and wherever the hair over it was thin, whatever lay behind the head showed through. On a moonlit pillow that
is white. Only the colour is shaded now, and the skin is whole wherever it is not looked into. No test had caught
it: the pictures did.

Two smaller things the readers have named each time were changed with it. A brow has more hairs, finer, that
overlap and stray: it was a few long scratches. The hands of one who sits lie on the thighs with the fingers
following the thigh down, the little finger most: they lay flat, with every finger straight.

**What is not right yet,** by that reading and the four before it: the hair is a hard dark cap that takes no light
and ends at a stencilled edge; at night the sleeper is not lit as the room is; what is worn has no folds, seams or
weave of its own, and the pillow and the sheet none either; the lower lashes are ticks; the window is a flat card.
None of the six reads as a photograph.

**Also considered.** Hair that gives back more of the light at its tips, so that a head of black hair has a lit
side: tried, and it read as felt. What a crop of hair needs is the small glints of single hairs, which layers cannot
carry as they are.

## A head wears a skin that can be cut only while it is looked into

8 December 2026

**Decided.** The skin of the head is left out over the skull when the head is looked into. A skin that can be
left out in part is a second material, the same skin in every other way, made the first time a head is looked into
and worn only for as long as it is. A head that is not looked into wears its whole skin.

**Why.** It was measured. For some hours every head wore the skin that can be cut, cut nowhere. With a face
filling the picture, the GPU then took nearly twice as long over a frame as it had that morning: 30 thousandths of
a second against 16, on the same machine in the same quarter of an hour, the earlier commit checked out beside the
later one. A skin that may be left out anywhere has to be worked out in full before it is known whether anything
hides it. Nobody looks into a head most of the time, and nobody should pay for it then.

It was found only because the cost of a frame is measured for every place the camera stands, and because the
earlier commit was measured beside the new one: the machine was warm that day and every number was high, so the
numbers alone said nothing.

**What is not right yet.** The second skin is made when the head is first looked into, and the frame it is made in
comes late: once, for a moment, as the view opens. While a head is looked into, a face that fills the picture
costs what it did.

**Also considered.** Taking the triangles of the skull out of the skin's own list while the head is looked into:
no skin to work out at all there, and an edge that follows the triangles, where the cut is a line drawn at a
height.

## Glass over the scene is asked to look, and is never taken down for it

8 December 2026

**Decided.** The glass over the scene keeps a picture of what is behind it, and is asked to take a new one when the
scene has changed: eight times a second while something in the scene is seen to move, once a second while the
sleeper only breathes, and once more when a movement has ended on a frame that was not looked at. The asking is
the glass kit's own lighter way of being told that what lies under still glass has changed. Nothing about a
piece of glass is changed for it, and no piece of glass is taken down while a night plays.

This replaces the way of "The glass looks at a scene that only breathes once a second", which kept the once a
second and got it by the wrong means.

**Why.** While a night played, the interface flickered. A night was played in a real window on the machine it was
seen on, and filmed: the brightness of the transport bar stepped a hundred times in a minute, in pairs a frame or
two apart, once a second. The glass kit has a setting that makes a layer look on every frame. The once-a-second
look had been made by turning that setting on for a moment each second, and the kit takes a layer down and puts it
up again whenever the setting changes: for a frame or two each piece of glass was its plain stand-in. Nine pieces
of glass, twice a second.

Asked instead, the glass does not blink: the same film shows no step in a minute, at the speed of a clock and at
thirty times it. It also costs less. Taking nine layers down and up twice a second had been most of what the
page's own thread did for the glass, and the first way of asking that was tried (telling each piece of glass to
measure itself again) cost more still: glass told that goes on drawing, and takes eight pictures a second. Told
that what is under it has scrolled, it takes one.

**How it is held.** `npm run soak` counts how often a piece of glass over the scene is taken down while the night
plays, and fails on any. On the commit before this one it counts over a thousand in a minute. It can be run at
speed and in a larger window (`-- --speed 30`, `-- --size 2560x1440`), where the rows about frames are told and not
judged: the frame's budget is for a window of 1440 by 900.

**What is not right yet.** While something moves, the glass's picture of the scene is up to an eighth of a second
old: seen through frosted glass during a camera's move, not seen to lag, but it is not every frame. The film was
made in the largest window this machine's own screen has (1470 by 836 at two device pixels); a window wider than
the screen can be emulated, and the film of one is not to be trusted: its pictures are not what a screen would show.

**Also considered.** Leaving the glass looking on every frame for as long as a scene is shown: no setting changes,
and a third of the frames of a playing night were lost to it, which is why it was given up in the first place.
Never looking at a scene that only breathes: the cheapest, and the glass would show the room as it was before the
lamp went out for as long as nothing else moved.

## The traces open as tall as their rows need, and a larger window's room goes to the sleeper

8 December 2026

**Decided.**

- The traces open as tall as their rows need to be read, in pixels and not as a share of the window: what four
  rows take in a window of 1440 by 900 (396 px), and 16 px more for each row past four. Never more than 44 % of the
  window's height, which is what they opened at in every window before; never less than the fifth of it that a hand
  can give them. Once a hand has moved the edge, the hand's share is kept.
- The camera is told what stands along the top of the window (the page's name, the row of buttons) as well as how
  far up the traces reach. One who sits is put below the row where the row would be over them, which it is in a
  window as narrow as a phone. The picture of the bed is moved down until the head is clear of the row, and no
  further.
- In a window narrower than 640 px the page's name is its mark alone, the row holds five buttons (comparing with
  the laboratory and, at night, the standard sites are left to the search), and the things to say in the fitting
  room are one row that a finger moves along.
- The stage says where the sleeper's head and shoulders are in the window (`subject()`): the box about the scalp,
  the chin, the two shoulders and a band's electrodes.

**Why.** On a large monitor the sleeper hardly showed. The traces took 44 % of every window, so a taller window
gave most of its extra height to rows that did not need it: at 2560 by 1440, four rows of a night were 634 px
tall. They are 396 px now, in that window and in any other that is 1080 px tall or more, and what was given back
is the sleeper's: the bed is seen whole where it was cut at the duvet, and one who sits is half as tall again.

Looking for the sleeper at six sizes found two faults that nobody had looked for. At 390 px the row of buttons
had grown to seven, went onto a second line, and lay over the page's name and the sleeper's head. At 1280 by 720
at night the head lay under the buttons. Neither is so now.

**How it is held.** The end-to-end run looks for the sleeper at 390 by 844, 1280 by 720, 1440 by 900, 1920 by
1080, 2560 by 1440 and 3440 by 1440, in the fitting room and at night, in one page that is resized. At each:
nothing that takes a press is over the head, the band or the shoulders, and none of them is off the window; one
who sits takes at least half the height that is free, and one who lies at least a fifth of it and a tenth of the
window's width; the buttons are one row, clear of the name; the traces take no more than 44 %; and four rows are
396 px tall in a window of 1080 px or more.

**What is not right yet.** At night the sleeper is seen with the whole bed, and the head and shoulders are a small
part of that picture at every size: about 15 % of the window's width. The picture cannot be larger without losing
the foot of the bed, where a leg that moves is seen; a nearer place for the camera is one press away. On a phone
the fitting room still gives the traces more of the window than it gives the sleeper. In a window 2160 px tall
the traces are at the least a hand can give them, a fifth, so their rows are taller there after all.

**Also considered.** The traces beside the sleeper in a wide window, and not under: more room for both in a
window three times as wide as it is tall, at the cost of a second layout and of traces a third as long. A
smaller share at every size: it would have changed the two sizes the page was made at, for no gain there.
Standing the camera nearer the head at night in a large window: the legs would leave the picture, and what the
body does in the night is half of what is shown.

## The note in the view inside the head can be closed

8 December 2026

**Decided.** The note that says what the view inside the head is ("A model of fifteen patches of cortex ... It is
not a picture of single cells.") has a button that closes it. Closed, it stays closed from one visit to the next,
and a small button, "About this view", stands in its place for as long as the head is looked into: the statement
that it is a model is one press away. Forgetting what the page keeps opens it again. The same is so of any note
that stands over the scene for as long as a view is on show; this is the only one today. In a window as narrow as
a phone the note stands over the traces and not beside the buttons, where it would lie over the head it is about.

This changes "Inside the head is the cortex as the engine models it, made by rule": there the line was on screen
for as long as the head was looked into. What is kept from it is that the view is never shown without the means to learn what it is.

**Why.** A note that cannot be closed is read once and is in the way after that, and over a small window it covers
what it describes.

**How it is held.** End to end: the note is closed with a key, and the focus is then on the button that brings it
back; after the page is loaded again the head is looked into, the note is not there and the button is; the button
brings the note back, with the focus on the button that closes it, and it is open the next time the page is
loaded; at 390 px the note lies above the traces and below the middle of the head. The accessibility checker
visits the view with its note and with the note closed, at each of its sizes.

**Also considered.** Closing it for the visit only: it would come back each time, which is what was in the way.
Putting the statement into the button's own words ("A model: about this view"): more to read on a small button,
for something one press away. Moving the sleeper out from under the note on a phone: for as long as the note was
open the sleeper would be a third as tall.

## What the page is waiting for is said on the stage

8 December 2026

**Decided.** One line over the scene, just above whatever covers the lower part of the window, says what the page
is waiting for whenever it is waiting: "Starting Remulator" from the page's first paint, before its own code runs;
"Starting the 3D scene"; "The 3D scene 3.1 of 9.2 MB", with a bar and the way to stop it; "Building the 3D scene";
"Loading the controls"; "Making the night". Where it can be known how far along a thing is, that is said, in
figures and as a bar. Where it cannot, three dots come and go, and stand still where movement is not wanted.
Whoever begins something that can take over half a second says so in one place (`stage/waiting.ts`): what is
added later says it there too.

A wait that is known to be long is said at once. Any other is said once it has lasted a quarter of a second, so
that on a quick machine nothing flickers.

The line beside the buttons that told how much of the sleeper's files had come is now only for a scene the
visitor has stopped: it says that what is seen is a still, and fetches the files after all.

**Why.** While the 3D was set up the page looked ready and was not: a still of the sleeper, a small line at the
top right while the files came, an outline where the traces would be, and nothing at all while the scene was
built from the files. The stage is where the eye is, so that is where it is said.

**How it is held.** End to end, with the line slowed to six megabits a second, the processor to a quarter of its
speed, and the engine's own code held back. Twenty times a second, from before the page's code runs, through the
first load, the fitting room, the night, another band and another night, what is waited for (the controls, the
scene, the night) is set against what is on the page to say so. No stretch longer than half a second has
something waited for and nothing said: 203 ms was the longest measured. Each line is said in its own words, and
nothing is said once nothing is waited for.

**What is not right yet.** How far along the building of the scene is cannot be said: it is a few long pieces of
work on the page's own thread, and nothing can be drawn between them. Nor how far along a night is: the engine
does not tell. A scene that cannot start at all, on a machine with neither WebGPU nor WebGL 2, leaves the still
with nothing said of it.

**Also considered.** A bar across the top of the window: out of the eye's way, which was the fault. A spinner over
the sleeper: it says that something is happening, and not what. Saying every wait at once: on a quick machine a
line would flash by at most presses.

## A skin shows its years by rule, and the second sleeper is the oldest

8 December 2026

**Decided.** A sleeper's skin is given the sleeper's age, in years, from the engine's cast, and shows it by rule.
It shows none of it at thirty-five or less and all of it by eighty. What it shows:

- Lines, where a face folds. Furrows across the forehead; two or three lines up between the brows; lines that fan
  out from the corner of each eye; fine lines under the eyes, up the upper lip and aslant on the cheeks; bands
  round the neck. Each family is counted along the way that crosses it, wanders from straight as the seed
  decides, and begins to show at its own share of a skin's years.
- Folds, where one part of the face meets another: from beside the nose down past the mouth, and from the
  corners of the mouth down beside the chin. A fold is a broad, shallow hollow, and has no edge.
- A fine creasing everywhere, deeper for more years.
- Colour: more blotched, brown spots scattered where a slow noise gathers them, paler lips, darker skin under
  the eyes, less light out of the bottom of a narrow line, and a duller surface.

The lines, the folds and the creasing are one more picture beside the head, `relief.png`: middle grey is the
skin's own level and black lies a millimetre below it. The head's file names it and says how deep its black is.
The stage adds it to the relief it already works out for pores, so the lamp shades a line as it shades a pore.
A skin that shows no years has no such picture, and its other pictures are as they were, number for number.

The second sleeper built is Kai, who is seventy-four: the oldest first, because age was what the route to a
head did worst. His head is that of seed 37, picked from the same 54 heads as the first sleeper's for the shape
of an older face, and built 56.5 cm round as the cast has it.

Straight and wavy hair worn short now bends over and lies: it stands 8 mm, and of every length past that only
an eighth stands. Three centimetres of straight hair stood three centimetres out from the head, all round it.

**Why.** The head model gives a shape, and a shape of seventy-four with a skin of thirty is nobody. Age is in
the cast because the engine uses it: lighter sleep, fewer slow waves, earlier waking. The body that does those
things should look as if it does.

**How it is held.** Tests of the skin: no years shown at thirty-five, all at eighty, more between; a young skin
is the same pictures as before and has no relief; an old one is level over most of the skin, furrowed on the
forehead, unlined on the lips and on anything that is not outer skin, and level away from the skin; more years
are more and deeper lines; an old skin is more blotched, spotted, duller and paler at the lips; the seed decides
where the lines wander and the spots fall. Tests of the hair: straight hair of two and of three centimetres
stands about one; curly and coily hair stands by its length.

**What is not right yet.** The lines are a relief and not a shape: seen against the light at the edge of the
face, a furrow does not notch the outline. Hands and feet show no years. Thin hair is drawn as a close crop
with the scalp between: it does not part or lie in a direction. An ear in front of the lamp glows more on a
fair skin than an ear does. These ride with the look round the other sleepers share.

**Also considered.** Lines as part of the head's shape: the head model has no directions for them, and a
furrow is finer than its mesh. A photograph of old skin: no photograph of anyone is in a sleeper. One set of
lines drawn once and laid on every old head: every head would wear the same face of lines.

## The site opens on a page of words, and the workbench is the Studio at its own address

8 December 2026

**Decided.** The site is two pages. At its root is a first page of words: what Remulator is, who it is for, what
it does and what it does not claim, a night drawn as a line, and one action, twice: "Open the Studio". The
workbench is called the Studio, and stands at `/studio/`.

- The first page loads nothing of the Studio's: no 3D, no engine, no glass, no picture of a sleeper. With its
  stylesheet and its script it weighs under ten kilobytes as a host sends it, and the build says what it weighs
  against that. It is whole with no script at all: its script only lets what is below the first screen arrive
  as it is scrolled to, and does nothing where less motion is asked for. Its two drawings are made by rule, not
  by the engine, and the one of a night says so beside it.
- Its foot names who makes it, with a link, and says that everything shown is simulated and none of it is
  medical advice. It also says that a classifier can still tell a simulated night from a real one: the page
  that invites is held to what the validation reports say.
- A link to a night that was given out while the workbench stood at the root still opens that night. The root
  sends an address that carries a night on to the Studio, by a small script that runs before anything is drawn.
- The still, the tab's mark and the sleepers' files stay at the root, and the Studio asks for them from one
  folder up: every address in the site is relative, so it works at a domain's root and in a folder of one.
  The host sends `/studio` on to `/studio/`.

**Why.** A visitor who arrives cold was put straight in front of a sleeper and a deck of traces, with thirty
megabytes on their way. A page that says what the thing is, in ten kilobytes, can be read on any line and by
anyone, and leaves the Studio one press away for whoever came for it.

**How it is held.** End to end: the first page asks its own origin for at most seven things and for none of the
Studio's; it weighs ten kilobytes or less; it has the one action twice and the name in its foot; nothing spills
sideways from 390 px to 3440 px; with scripts off nothing is hidden; the action opens the Studio. An address of
the root with a night in it lands in the Studio on that night, with that sleeper, that seed and that device, and
the first page's words are never drawn on the way. The accessibility checker visits the first page at each of
its sizes. The Studio's own shell is still weighed apart.

**What is not right yet.** The first page has not been looked at in Safari or Firefox, or on a real phone. It has
no picture for link previews and no canonical address. Between its first drawing and its last it is type alone.

**Also considered.** The Studio left at the root and the words at `/about/`: every link already given out would
keep working with nothing done, and the visitor who arrives cold would still be put in front of the sleeper.
A picture of the sleeper on the first screen: the still is four times the page's whole budget. Sending old links
on from the host: a host is not told the part of an address after the `#`.

## A sleeper's meshes are packed with nothing rounded, and the page may compile WebAssembly

8 December 2026

**Decided.** The pack step writes each built sleeper's files again as the site is sent them, in a folder of
their own. Its meshes (the sleeper's and the bed's) are packed by meshoptimizer as they are: no number is rounded
to fewer bits, no vertex is merged or dropped, and the order of a mesh's corners is kept exactly. Rows of a fixed
width are packed as rows, the order of corners as an order; a view whose rows are not a multiple of four bytes
wide cannot be packed and is copied. Every packed view is unpacked again in the same step and compared with what
went in, byte for byte: a pack that does not come back does not get written. Everything else in a sleeper's
folder goes as it was built.

The page's policy now lets the page's own scripts put WebAssembly together (`'wasm-unsafe-eval'` among its
script sources): the unpacker is that. It opens nothing else. No text is run as script, no script comes from
anywhere but the site, and the policy's test says so in as many words.

**Why.** Packing must not change what is seen, so only packing that gives every number back was taken. What it
saves is modest and is said plainly: a sleeper's meshes go from 3.41 MB to 2.45 MB, and from 1.73 MB to 1.64 MB
as a host that compresses sends them; the bed's from 0.89 MB to 0.76 MB sent. A sleeper is 0.2 MB lighter on the
wire, of 6.8. Numbers that are not rounded do not pack much smaller than a host's own compression already
makes them. Rounding them is where the rest is, and that is a change to what is drawn, to be weighed by
looking, not taken by default.

**How it is held.** Unit tests: a packed mesh comes back bit for bit; rows and the order of corners are each
packed in their own way and what cannot be packed is copied; the description says a reader must know the
packing; the same mesh packs to the same bytes each time. `npm run pack:proof` takes the six standard shots of a
sleeper as built, three times, and as packed, and counts the pixels that differ: for both sleepers the packed
shots are no further from the built ones than the built ones are from themselves (a few dozen pixels of 1.3
million, in one or two places, differ between any two drawings of the same files). The end-to-end run plays
whole nights on the packed files.

**Also considered.** Rounding positions to sixteen bits and normals to eight, as the packer's own tool does by
default: several times smaller, and every vertex moves. Leaving the meshes as built: the page would need no
WebAssembly for them, and the pictures still would. Draco: smaller still, always rounds.

## A sleeper's pictures stay as they were built: packed, each one changes what is seen

8 December 2026

**Decided.** No picture of a sleeper is sent as KTX2. The pack step can send one that way (as UASTC, which loses
nearly nothing, or as ETC1S, which is smaller and loses more), by a table kept beside the asset tools
(`tools/assets/packing.json`), and the stage can read one. The table names none. The rule it was held to: a file
whose packing changes a shot stays as it is.

Each kind of picture was packed on trial, and the first sleeper was set beside himself in the six standard
shots. Two drawings of the same files differ in a hundred pixels or so of a picture's 1.3 million, in one or two
places. Every trial moved at least one shot further than that:

| What was packed                                 | How   | The shot it moved most | Pixels that differed | By at most, of 255           |
| ----------------------------------------------- | ----- | ---------------------- | -------------------- | ---------------------------- |
| The skin's colour                               | UASTC | the face at dawn       | 30 %                 | 3 (7 in the fitting room)    |
| The skin's colour                               | ETC1S | the eyes               | 47 %                 | 21                           |
| How dull the skin is, and how open to the light | UASTC | the eyes               | 4.2 %                | 14 (16 on the sleeping face) |
| The same                                        | ETC1S | the eyes               | 17 %                 | 61 (69 with the band)        |
| The eyes                                        | UASTC | the eyes               | 0.5 %                | 9 (29 with the band)         |
| The hands and feet                              | UASTC | the fitting room       | 1.1 %                | 17                           |
| Where the face flushes, how thick the flesh is  | UASTC | the eyes               | 0.2 %                | 5 (12 in the fitting room)   |

Nor is a packed picture smaller where it loses nearly nothing. With every level of detail below it, as a packed
picture must carry them, the skin's colour is 1.30 MB as UASTC and 1.14 MB as the PNG; the dullness picture
2.34 against 1.86; the eyes 0.29 against 0.22. As ETC1S they are 0.15, 0.35 and 0.07 MB. What UASTC would give
is on the graphics card and not on the wire: a quarter of the memory, and no unpacking on the page's own thread.

**The worker that would unpack them.** The 3D library's reader of KTX2 pictures makes its worker in the page,
from text, and the transcoder's glue inside it writes small functions out as text and has them run. The page's
policy allows neither, in a worker as on the page. So the worker is written out as a file of the site's own when
the site is built, and the two makers in the glue are replaced there by ordinary functions that do the same
work: the form the glue's own maker, Emscripten, gives when it is told that text may not be run. The build
stops if the glue has changed and a maker is not found. The site is sent these files only where the table names
a picture.

**How it is held.** Tests: the reader of PNGs gives back what was written, whichever way a row was packed; the
tone of a skin's picture is read as the stage reads it; the worker's glue runs no text, and the build stops
where it would. `npm run pack -- --trial name --table file` packs by another table into a folder of its own,
and `npm run pack:proof -- --trial name` sets it beside what is built.

**What is not right yet.** "Changes what is seen" is here "differs by more than the same files do from
themselves, give or take two levels and thirty-two pixels". The skin's colour as UASTC differs in many pixels
and by very little; whether that is seen is a judgement to be made with the pairs in front of the eye, and
with another measure the table would name it. The levels of detail of a trial were made by the tool's own
filter and not as the graphics card makes them from a PNG: part of what was measured may be that.

**Also considered.** Sending the pictures as UASTC regardless, for the memory: it is what the rule was written
against. Letting the page run text as script, so that the library's own worker could be used: the policy says
no, and its test says so. A transcoder built without that glue: a download, and no need of one.

## A first visit is asked one question, and the answer says what is shown first

8 December 2026

**Decided.**

- The page has one setting for how much it shows at first, a level: Beginner or Expert. A first visit is asked for
  it before anything else, in one card: "How comfortable are you with sleep recordings?", with two answers, "New to
  them" and "I read them". It is not asked again. It is changed at any time in the first row of Settings and by two
  actions of the search, and it is kept in the browser with the rest of what the page keeps, and forgotten with it.
  Where a browser lets the page keep nothing, it is asked on each visit and holds for that visit.
- The level says what is shown first and nothing else. The engine is never told it: one setup makes the same night,
  and the same link to it, at either level.
- Nothing is locked. Whatever an expert is shown first is one press further for a beginner (a "More", or the
  search, which lists every action), and what a beginner is told in plain words is one press away for an expert.
- There is one screen, not two. Each part of the page asks one table what to show first (`session/levels.ts`); no
  part is written twice, and no other file reads the level.

What differs:

| Where                            | A beginner is shown first                                                    | An expert is shown first                                                               | The other is reached by                                  |
| -------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| A first visit                    | Three steps (a sleeper, a band, the fitting room), then a night with a guide | The workbench at once: the first sleeper, the forehead band, an ordinary night at rest | Settings: the guided night. The search: the fitting room |
| A stage's name                   | In words, with its letter after: "Deep sleep (N3)"                           | Its letter: N3                                                                         | The letter is beside the words                           |
| The line over the traces         | What is happening: "Deep sleep. Large slow waves fill a fifth or more of…"   | The epoch and the rule that scored it                                                  | A press on the line: "Why this stage?", "In plain words" |
| The tools over the traces        | How tall the traces are, and the marks                                       | Also the length of a page, and which way is up                                         | "More" at the end of the row                             |
| The fitting room's traces        | The band's own rows                                                          | The laboratory's rows under them                                                       | The comparison, from the search or its button            |
| The buttons along the top        | The camera, inside the head, the search, Settings                            | Also the comparison, the standard sites, a link to the night                           | The search. A button joins the row once it is asked for  |
| The sheets                       | Their first rows, with "More" folded                                         | "More" open                                                                            | The fold                                                 |
| How a band is worn               | Three choices in words: worn well, a little loose, worn badly                | Its size, three sliders, and each electrode's contact                                  | "More" in the Band sheet                                 |
| The number that makes the night  | Under "More" in the Night sheet                                              | Among the Night sheet's rows                                                           | The fold                                                 |
| Keys that act alone (S, R, M, …) | Off                                                                          | On                                                                                     | Settings                                                 |

The three ways a band is worn each set its four numbers, in the size made for the head. Worn well is as the band
was designed to sit, its tightness 0.5 on a scale from slack (0) to tight (1). A little loose is 0.25. Worn badly
is 0.12, with the band 12 mm up the head and tilted 8° back.

- The fitting room can be gone back to from any night: from the search, and from the Band sheet where a band's fit
  is set. The same sleeper sits up, awake, with the band on, and does what is asked. The way out is back to the
  night, which is where it was left, at rest.

**Why.** The page had been made for someone who reads sleep recordings. Its first screen gave a stage as a letter,
scored an epoch by a rule in the laboratory's words, and offered a switch for which way is up before saying what a
trace was. A newcomer met all of it at once, and a reader of recordings was walked through three steps and a guide
that told them what a spindle is. One page cannot open well for both without knowing which it has, and there is
nothing to know on a first visit but what the visitor says: so it asks, once, and the question costs one press.

Nothing is locked because a learner becomes a reader, and because a page that hides a thing teaches that the thing
is not there. Two levels and not three: whoever is between them is served by the lower one with everything a press
away. One table, because two copies of a screen drift apart; the test that nothing else reads the level is what
keeps it one.

Keys that act alone are off for a beginner because a letter pressed by mistake should not change the night under
someone who does not know that letters do things. A visitor who was here before there was a level keeps the keys
as they had them.

The fitting room had been a step of a first visit and nothing more: whoever was given no steps would never have
met it, and nobody could have gone back to it. It is where a band is seen on the head it is worn on, and where
closing the eyes shows at the back of the head.

**How it is held.** Tests: whatever a beginner is shown first, an expert is shown too; only the setting's own
files name the level; one setup gives the same configuration, the same link, the same stages and the same page of
what the band records at either level; every reason the engine gives for a stage has plain words; keys that act
alone follow the level until they are set by hand.

The end-to-end run asks the question before anyone is chosen, and answers it as a beginner. It then finds: in the
fitting room, the band's rows alone and four buttons along the top, a letter that does nothing, and the standard
sites and the laboratory's rows each a search away, with a button in the row from then on; the guide, with stages
in words; at night, the line in plain words with the rule a press away, two tools with two more behind "More", the
band's fit in three words with its numbers behind "More", and the night's number behind "More". The level is then
changed in Settings, nothing is asked, and the same night is found as an expert has it. A second visitor answers
as an expert: the workbench at once, at lights-out and at rest, with no step and no guide; then the fitting room
from the search, with the laboratory's rows, and back to the moment of the night that was left. The sleeper is
looked for at six window sizes at both levels. The accessibility run checks both levels' screens at three sizes,
and reaches what each level folds away with the keyboard alone.

**What is not right yet.** A mark, a channel's label, a number and a unit cannot yet be asked about where they
stand, and a beginner is not yet told that they can be. The guide is offered once, on a first night, and not again
for the first night of a new kind. For a beginner the band's four numbers are three presses from the night (the
Band sheet, its second part, "More") where everything else is two at most. In a window as narrow as a phone a
stage is given in words without its letter, and the comparison and the standard sites are a search away at either
level. The plain words were written and have not been tried on anyone who is new to sleep recordings.

**Also considered.** Asking nothing, and opening for a beginner with a switch in Settings: a reader of recordings
would have spent their first minute on three steps and a guide, and might not have found the switch. Guessing the
level from what a visitor does: there is nothing to go on at first, and a screen that changes under a hand because
of a guess is worse than a question. A third level between the two. A separate page for each level. Ending the
steps for someone who changes to Expert in the fitting room: they sit there already, and say good night when they
are ready; one who changes before a sleeper is chosen or a band is fitted is shown the workbench.

## A thing on the page says what it is where it stands

8 December 2026

**Decided.**

- Whatever the page shows can be asked about, and answers beside itself: a small panel with what the thing is, in
  fixed words for someone who has not read a sleep recording, and under that what is true of this one at this
  moment, in the engine's own numbers. A spindle's answer gives its frequency, its length and its size; a
  channel's, how its two electrodes touch the head just then.
- A thing whose only work is to be read answers a press: a mark over the traces, a channel's label, the stage
  beside the clock, the number of the scale, the line that says which way is up, the subject of a guide's caption.
  A control does its own work at a press. It says what it is for at a press that is held, at a question mark
  typed while it has the focus, and at a press made while the question mark is held down.
- One table holds everything that can be asked about and what is said of it (`learn/askable.ts`): each kind of
  event the engine names, those no night holds yet among them; the five stages; every channel of every device;
  the four states of an electrode's contact; every device; every unit the page writes a number in; every action
  of the page. A channel's answer is made by rule from the device's own file: where its two places are, in words
  (`learn/sites.ts`), what that part of the head shows, and what the place it is measured against adds.
- A mark is a few pixels tall, and a label's row may be 23: each is given the room a finger needs, 44 px, so they
  lie over one another, and a press among them is taken for the nearest.
- An event's answer has "See another", which takes the night to the next one of its kind.
- A beginner who has not yet asked about anything is shown "What is this?" where the pointer is over such a
  thing. Once they have asked, it is not shown again.
- A sheet is its own surface, and an answer does not reach into it. In the Band sheet, what each word of contact
  on show means, and what a kilohm is, are written under the list.

**Why.** The page showed things it did not explain: a mark whose name was in a tooltip, a channel called AF7, a
scale in µV, a stage that was a letter. The guide explains six moments of one night, in its own order; a question
comes wherever the eye is, and in the visitor's order. A page of terms would answer it somewhere else, and
without the one thing a simulator can add to a book: this one, here, in its own numbers, with another a press
away.

The words are fixed and the numbers are the engine's, so nothing that is said is made up, and all of it can be
tested: it needs no key and no model of language. What a control is for is said as well as what a thing is,
because "why is negative up?" is as fair a question as "what is a spindle?".

**How it is held.** Tests: every kind of event the engine makes has an answer, and so have the four it names for
nights to come, every stage, every channel of every device, every state of contact, every device, every unit and
every action; a thing's text is read back as the same thing, and what is not on the list is not asked about; no
answer speaks of single cells; a spindle's answer carries that spindle's numbers, and another spindle's its own;
every site a device listens at has words written by hand, and every other site of the standard system has words
by rule, with odd numbers on the left; an answer stands clear of its thing and inside the window.

The end-to-end run asks about the stage (the answer is a dialog with a name, the focus goes into it, Escape gives
the focus back, and the thing is marked while it is open), a channel's label (its two places, and how they touch
at that moment), the number of the scale, the line that says which way is up, and a spindle (its own numbers;
"See another" takes the night on to the next). It presses just under a mark, and between two labels. It asks
about a control in each of the three ways, and finds that none of them does what the control does. A beginner is
shown the hint once, and not after they have asked. The accessibility run checks the answers as screens at three
sizes, and asks and puts away with the keyboard alone.

**What is not right yet.** An answer says what a thing is, and not yet what this band sees of it: "largest over
the centre of the head, which this band does not cover" needs the event measured through the lens. What is drawn
on the stage cannot be asked about (an electrode of the band, a patch of the cortex); nor can the hypnogram's
rows, the times along the ruler, or anything in a sheet beyond the Band sheet's words of contact. An answer
covers part of what is near its thing: the tools over the traces, when a mark is asked about. A channel's answer
is five sentences, which is long for a panel. A press that is held has been tried with a mouse and not with a
finger. There is no "the lesson on this" yet.

**Also considered.** Tooltips, which the marks had: they do not open under a finger or for a keyboard, and have
no room for "this one". A way of asking that is switched on first: one press more each time, and a mode to
forget one is in. A list of terms on a page of its own. Answers written by a language model: it needs a key, it
can be wrong, and the fixed words would still have to be there for whoever has no key; where a key is given, a
line to ask further is planned on top of these.

## A lesson goes to the thing, in the night on show

9 December 2026

**Decided.**

- Learn is the dock's fourth item, beside Sleeper, Band and Night. Its sheet lists the lessons by part, each with
  what it leaves the visitor able to do, and says which have been taken.
- A lesson is data, not a screen (`learn/lessons.ts`): what it leaves one able to do, three to six steps, one
  thing to try, the words to know, and two questions. A step is a rule over the night's own account of itself
  that finds a moment where the thing is true (the first spindle of settled sleep; the largest slow wave of the
  first stretch of deep sleep; a minute in which the band, worn well, touches well at every electrode), with a
  caption of fixed words and, under it, that moment in its own numbers.
- A lesson is taken over the night on show. The night goes to each moment, the camera stands where the thing is
  seen, and the caption is over the scene. A step may set the page for as long as it is on show: the band, how
  it is worn, the laboratory's rows under the band's, the head looked through, a page of ten seconds. What the
  visitor had set is back when the step is left.
- While a lesson is taken, who sleeps, what with and when are held, and the dock says why. The transport, the
  tools over the traces, and asking about a thing work as they always do.
- A night that lacks a step the lesson needs says so, and offers the lesson's own night: the first sleeper's
  ordinary night, which a test holds to have all that every lesson shows. The visitor's night is kept, and is
  back when the lesson is left.
- After the last step comes a sheet: what can now be done, the thing to try, each word to know in the words it
  is said in anywhere on the page, and the two questions. A question is answered as soon as a choice is made,
  with its reason, in the night's own numbers where it has any. Nothing is marked. A lesson taken to its end is
  remembered as taken, with the rest of what the page keeps, and is forgotten with it.
- A lesson has an address: the Studio's, with `#learn=` and the lesson's name. It opens the lesson in its own
  night, so that whoever follows a link sees what whoever sent it saw. The first page links to the first lesson.
- The guide of a first night is the first lesson: the same moments, found the same way.
- There are fourteen lessons. Eight on a night: a night at a glance; awake; falling asleep; settled sleep; deep
  sleep; REM sleep; arousals, awakenings and turning over; how a page is scored. Six on the band as a lens: what
  each band covers; what a forehead band sees well; what it sees badly, or not at all; contact; what is not the
  brain; staging from a band.

**Why.** A page to read can only describe a spindle. Here one is a press away, in a night the reader can stop,
turn back and listen to with another band: so a lesson goes to the thing and says what to look at, and the
describing is left to the answer that the thing itself gives when it is asked about.

A step is found by rule, and not kept as a time in a chosen night, so that a lesson works on any night, on the
sleeper the visitor chose, and after the engine has changed: nothing in a lesson is written for a particular
night, and what a night does not hold is left out and said. The lesson's own night is there so that a lesson
never fails, and so that a link shows everyone the same thing.

The setup is held while a lesson is taken because several steps set the band themselves: a band changed by hand
under a step that has set another would be shown to change nothing. The questions are not marked because
scoring oneself against the truth is a part of its own, to come with scoring a stretch of night; here a wrong
choice costs nothing, and its reason is the lesson.

**How it is held.** Tests: every lesson lands, with no step it needs missing, on eight nights of the first
sleeper and on a night of each of the six sleepers; its steps are in the order they come, inside the night, each
with a caption, a place for the camera and, where it sets a band, a band there is; its words to know, and what
its captions offer to be asked about, are things that can be asked about; a step on a spindle is where the engine
says a spindle is, with that spindle's numbers, and another night gives other numbers under the same words; the
lesson on contact shows the band worn three ways in the same minute, and worn badly it resists more; each lesson
asks two questions whose answer is among the choices; the answers of a night are read off that night; a lesson's
address names that lesson and no other; what is kept of lessons taken is kept once each, and read back only if
it is a list.

The end-to-end run opens a lesson by its address (its own night, its first step, the night in REM sleep, the
dock held); goes on a step (a page of ten seconds, the dart's own numbers, its subject asked about) and back;
reaches the end (the words said there, a wrong choice and a right one answered with the reason); finishes
(remembered as taken, the address and the dock the visitor's again); reads the sheet (two parts, eight lessons
and six, one taken); opens every one of the fourteen over the first night with nothing lacking, each under its
own address; takes the lesson on what each band covers (five bands in turn on the same moment, the head looked
through, the visitor's own band back afterwards); and takes a lesson in a night forty minutes long, which says
that it holds nothing of it, goes to the lesson's own night, and comes back. A newcomer follows the first page's
link: the one question, then the lesson. The accessibility run checks the sheet, a step and the end as screens
at three sizes, and takes a lesson with the keyboard alone.

**What is not right yet.** Twelve lessons are not written: the signals (what a channel is, the eyes, the chin,
the heart, the body), breathing, a night with a condition or after a substance, dreams, and scoring a stretch of
night oneself. The words were written and have not been tried on anyone who is learning. A step says what to
look for and does not point at it: the mains hum and the wandering line of the lesson on what is not the brain
have to be found by eye. The night plays on from a step's moment, and on a page of ten seconds the thing has
gone by in ten. The fitting room is something the lesson on being awake sends the visitor to try, and not a step
of it: a lesson cannot yet ask the sitter to close their eyes. Some questions are of knowledge and not of the
night on show. What is kept is which lessons were taken, and not what was answered.

**Also considered.** Pages to read, apart from the Studio. Moments kept as times in one chosen night: they would
break with every change to the engine, and would show one sleeper. Letting the setup be changed while a lesson
is taken. Marking the questions now. A lesson that plays by itself, like a film: the visitor's hand on the night
is what a simulator has that a film has not.

## All six sleepers are built, and each new one was looked at once by someone who had not seen it

9 December 2026

**Decided.**

- All six sleepers of the cast are built: Maya (24, wavy hair worn loose), Sam (31, a coily crop), Noa (38,
  straight hair worn loose), Leo (52, a shaved head), Ada (63, locs) and Kai (74, a thin grey crop). Each is a
  recipe: a seed, a size round the head, a tone of skin and a colour of hair. Who each is (an age, a sex, a build)
  is the engine's to say, and the asset tools read it there.
- Each new sleeper's six standard shots were given once to a reviewer who had not seen the work, with the list
  of what a photograph of each shot would show. What the reviewer named first was worked on; then the next
  sleeper was built. No shot of any sleeper was classed as passing for a photograph: most were "dated", one of
  Leo's "good real-time", and some of Maya's and Ada's "broken" before the work below.
- What was changed for them, each by rule and for every sleeper it applies to:
  - **Hair that lies.** Straight or wavy hair long enough to bend over is combed back: the head is ruled in rows
    about the line through it from front to back, and each hair is a line that rises off the scalp as it goes.
    It was a field of dots. (Kai.)
  - **Light hair.** Grey hair shades the scalp under it a quarter as much as black, and is not much darker at
    its roots. Brows give back no more than 16 % of the light and lashes 7 %, whatever the hair on the head does:
    on a head of white hair they are grey and dark, and were chalk. (Kai, Ada.)
  - **Loose hair.** The broad ribbon under each lock's hairs had cut edges: at a temple it stood as stepped
    black blocks, and on a pillow as blades. It now thins to nothing at either side, unevenly, and ends
    raggedly; it has more of the hair's colour; and a lock is nearly twice as wide at its tip as at its root, so
    that locks lie among each other and not apart as ropes. The hairs of one lock wave more nearly together.
    (Maya, Noa.)
  - **Locs.** No two are of one thickness, and each is thinner toward its tip. The hairs matted into one are
    not of one colour: strands of the darker and of the lighter wind round it, one loc is darker than the next,
    and hair that has gone grey is darker at a loc's tip, which grew before it did. They were tubes of one grey.
    Matted hair gives back almost none of a lamp's light as shine: a lamp behind the head drew white shards at
    the temples. And a loc comes back to its full thickness further from a band's edge than a hair does. (Ada.)
  - **A shaved head** keeps a faint shadow where its hair would grow. (Leo.)
  - **Brows.** A woman's are painted finer, by the asset tools, from the cast's own word. A brow's hairs are
    drawn a little thicker, so that from close they are more nearly lines than dots.
  - **Light through skin.** Fair skin lets through no more of a lamp behind it than dark skin does: an ear with
    a lamp behind it was a lantern. The first sleeper's skin is as it was.

**Why one look each.** The reviewers of the first sleeper named much the same things at every pass, and so did
these: what gives a picture away is no longer one sleeper's fault but the kit's. A second and third look at
each of five sleepers would have named the same list fifteen times. One look finds what is particular to a head
(thin grey hair, long loose hair, locs under a band), and those are what was worked on.

**How it is held.** Tests: hair that is straight and long enough to bend lies, and coily hair and stubble do
not; grey hair shades the scalp less than black and is no change for dark hair; brows and lashes are no lighter
than their limits and keep their hue; a finer brow lies inside the fuller one; the thinnest loc is still more
than half the rule's thickness, and no strand of one is black. Every sleeper said to be built is
one of the cast and has a recipe. `npm run pack:proof` found what is sent of Maya, Noa, Leo and Ada to draw
the same as what was built, in all six shots. The end-to-end run seats each of the six in turn: their files arrive, their
hair is drawn as the kind it is (worn long, a crop, or none), and the band is on their head, clear of the skin.
The first sleeper's first frame still matches its still.

**What is not right yet.** These were named by more than one reviewer and were not worked on.

- **Cloth has no cloth in it.** The top and trousers are smooth shells with ripples for folds and no hem, seam
  or collar that stands; the duvet's edge has no thickness, and the pillow does not dent or crease.
- **Brows and lashes are marks.** They are drawn in layers over the skin, and from close a hair is still a row
  of dots; lashes are even ticks.
- **Loose hair is ribbons.** It reads as hair from the side and on a pillow, and as strips from in front. It
  throws little shadow on what it lies on.
- **Locs are still tubes:** their outline is hard, with no loose hairs about it, and on the crown their broad
  feet read as scales. Where one is rooted just above a band its foot stands a little through the band's upper
  edge. No ear shows through hair worn long.
- **Skin is one material.** No pores are seen at the distance of the eyes shot, the highlight down a nose is a
  hard streak, and nobody reads as old as they are: lines lie on a face that has not changed its shape, and
  hands and necks show no years.
- **The bedroom has no surfaces:** no weave, grain or wrinkle, a window with nothing beyond it, and moonlight
  that falls on the wall and not across the bed.
- **The band reads as a hoop** and not as knit, its tab stands off the head behind the ear, and it lies close
  over the brows.
- **The body sits and lies as a figure does:** upright, both sides alike, fingers spread; asleep, face straight
  up.

**Also considered.** A look loop for each sleeper as long as the first one's: five passes each. Building only
the heads that are easiest to draw: the cast is who the engine's sleepers are, with the hair they have.

## A band is made for the kind of electrode it holds

9 December 2026

**Decided.** Every device that is worn is drawn as its own band, and which band follows from one word of
the device's file: the kind of electrode it has. There are four, each an original design that is of no maker's.

- **Fabric electrodes:** a soft strip knitted in ribs, the colour of stone, 26 mm wide all the way round, with a
  tab behind each ear it listens behind and the box of its workings over the middle of the forehead. This is
  the band there was.
- **A patch of gel:** a slim dark strap, 14 mm wide round the head and 28 mm over the forehead, where the patch
  is. The patch sticks by itself, so the strap has only to keep the wires still. Its pale edge shows 2 mm
  beyond the strap, above and below.
- **Dry pins:** a padded band of plain cloth, 30 mm wide at the front and the back, where its pins are, and
  18 mm over the ears, with a strap over the top of the head from ear to ear. Pins have to be pushed through
  hair, and a band that presses at the back rides up without something over the top. The box sits on that
  strap, on top of the head, clear of a pillow.
- **Wet felts:** a stiff hoop 12 mm wide, of the same dull plastic as its box, with a thin arm up to every place
  that is off the hoop. Each felt is in a round holder, on the hoop or at the end of an arm, and reaches from
  it down to the skin, through whatever hair is there. The box is at the back.

Three rules hold for all four.

- **The strip covers its electrodes.** The ring of a head's sites is not flat: over the ears it dips some
  millimetres below the flat a tight band lies in. Where an electrode on the strip would be at its edge or off
  it, the strip is let out to it over 16° of the head to either side, by rule, so that there is band all round
  every electrode.
- **Its lower edge is level** all the way round. A strip that is narrower over the ears is narrower from above.
  Hair is pressed under it as far up as the strip is wide over the ears and at the back.
- **What reaches off the strip lies on the hair** and does not press it: a tab, an arm, the strap over the top.

**Why by the kind of electrode.** What holds an electrode to a head is what the electrode needs: cloth has to
lie flat, gel sticks, pins have to be pushed, felts have to be held each in its place. A device file already
says which it has, so a file for a new headband is drawn with no code written for it, and a band is never
drawn as something its electrodes could not work in.

**How it is held.** Tests lay each band on an egg with ears: none of it is inside the skin, with hair under it
and without; there is a seat for every electrode the engine listens at; there is band below and above every
electrode that lies on the strip; the lower edge is level to within 2 mm and the widths are the make's; the
patch shows beyond the strap and stops short of the ears; the strap goes over the top from side to side with
the box on it; the hoop has an arm for every place off it and its box at the back. The end-to-end run puts all
four on each of the six sleepers in turn: every one has a place for each electrode and lies clear of the skin.

**What it costs.** A head is now looked at from the jaw to its top, where it was looked at to 50° above its
middle: a strap or an arm may reach the top. That is done once for each sleeper, when a band is first put on
them, and takes about 58 ms where it took 33.

**What is not right yet.** A tab still stands off long hair behind the ear, where a wearer would tuck it under.
The strap over the top lies on locs and loose hair without parting them. Tension shows in nothing.

**Also considered.** A model for each device, drawn by hand: a contributor's device would then have no
picture, and a drawn product is easily a copied one. The same strip for every device, as it was: a headset of
fourteen felts was a cloth band with fourteen cloth tabs. A strip that follows the ring of sites and not a flat:
no band that is drawn tight lies so.

## A laboratory's kit is glued on where it listens, with its leads to a box in the room

9 December 2026

**Decided.** A sleeper recorded by the sleep laboratory is drawn in its kit, as one in a band is drawn in the
band. It is an original design, of no maker's, and all of it is laid by rule on whichever head is there.

- **A cup at each place on the head the engine listens at:** ten, for the laboratory's montage. Over the scalp
  a cup is under a square of gauze, 22 mm across, that lies on the hair as the hair lies; on the face and
  behind the ears it is under a strip of paper tape narrower than itself, so that its gold shows to either
  side. Each of the cover's points is laid over the skin under that point, and the whole faces the way the
  skin does there: beside an eye that is not the way out from the middle of the head.
- **A lead from every cup,** each of its own colour, the short way over the head to where they are gathered,
  behind the top of it: clear of a pillow for one who lies on their back or on a side.
- **The bundle** of them goes on from there to **a box,** which hangs where the room has a place for it: on
  the board at the head of the bed, over the pillow, and in the fitting room on a pole behind the sitter's
  left shoulder. The bundle is one line that leaves the head partly the way the head faces there, partly
  toward the box and partly upward, and comes into the box from below. It is drawn again whenever the head
  has moved, by writing its points over.
- **A cannula,** for a device that listens to the breath at the nose: a piece under the nose with a prong up
  into each nostril, and a tube from each end of it across the cheek, over the top of the ear where the ear
  meets the head, down behind it, and round to the back of the neck, where the two are drawn together. The
  nose is found as the foremost skin down the middle of the face, and an ear as where the furthest skin
  stands off the nearest.
- **A clip on the left forefinger,** for a device that reads the blood's oxygen: it goes with the last bone of
  the finger, and its lead crosses the back of the hand and goes up the sleeve at the wrist.

Which of these a device has is read from its file: cups from its kind of electrode, the cannula and the clip
from the kinds of its channels. The mark over each cup says how it touches, as on a band.

**Why draw it.** The laboratory is what every band is compared with, and what it costs to be recorded by one
is part of the comparison: ten things glued to the head, a tube under the nose, a wire to the wall. A sleeper
with nothing on, beside traces of nineteen channels, said the opposite.

**Why these choices.** Gauze is drawn on the hair and not at the scalp, where the cup is: hair is not parted
in the drawing, and a square sunk in it would be seen as four corners. The box is in the room and not on the
sleeper: a box worn on the chest would be lain on, and one on the bed moves with nothing. The cannula goes
round the back of the neck and not under the chin: the head is mapped from the jaw up, and the tubes stay on
the part of it that is known.

**How it is held.** Tests glue the kit to an egg with ears: a cup's foot is on the skin where the engine
listens; gauze is over scalp and tape over face; no point of a cover or a lead is inside the skin; a cover's
middle is over its cup and its corners down; gauze rides on hair and tape does not; a lead is not much longer
than the straight line; the cannula's piece is as far below the nose's tip as it is made, its tubes pass above
the ear's top and meet at the back of the neck. A cable runs from one end to the other, leaves each as it is
told, and is not drawn again unless an end has moved. The clip's own axis is the finger's last bone, whatever
way the hand is held when it is put on. The end-to-end run glues the kit to each of the six sleepers.

**What is not right yet.** The leads from the back of the head pass between the head and the pillow, and a
thread of one may show there. Locs and loose hair lie over the gauze where they fall, and are not moved aside
for it. There are no belts round the chest and abdomen, no electrodes on the chin, the chest or the legs, and
no microphone at the throat: the channels they would feed are simulated all the same. The clip is on the left
hand, which is under the duvet in most of a night.

**Also considered.** A cap of cloth with the electrodes sewn in: a laboratory's montage is glued, and the cap
would be a band by another name. Drawing only marks where the laboratory listens: the see-through head already
shows the standard sites, and marks alone say nothing of what is worn.

## A night's parameters are asked for in one place, and a cause is a list of changes to them

9 December 2026

**Decided.** Whatever makes a night unlike a healthy sleeper's ordinary one (a condition, something taken
before bed, later a level of a transmitter) reaches the engine in one way: as a patch, which is a list of
changes to parameters by the names they are registered under. A change multiplies a parameter, adds to it,
or sets it; a patch has an amount, from none of it to all of it, and may have a course, which says how much
of it there is at each second of the night.

- **One module turns causes into patches** (`model/causes.ts`), and it is the only one that reads a
  night's conditions and substances. A test reads the engine's source and fails if another does.
- **One module holds a night's parameters** (`model/tuning.ts`). Whatever builds a part of the night
  says which second it is at and reads each group of parameters as it is then. The groups are copies of
  the registered ones, kept up to date in place; the sleeper's own numbers (their arousal rate, the size
  of their slow waves) are worked out from them again whenever one has moved.
- **A group knows its parameters by name without being told.** A file of parameters marks a group, and
  the group's fields are matched to the numbers that were named last, in order. Of the engine's 399
  parameters, 244 are in such a group: those that shape the night and its events. A change to one that is
  not (the head's conductivities, a device's electronics) is refused by name, so that a patch that would
  do nothing cannot pass for one that did.
- **What a parameter is at a second depends on that second alone.** So the past stays fixed: a patch that
  comes on at 03:10 changes nothing before 03:10, and the night taken up at that second with the patch is
  the patched night run straight through.

**Why this way.** A condition written as code of its own is a second simulator inside the first: it has
to be kept in step with every later change to the first, and what it does cannot be listed. Written as
changes to named parameters it can be: each number in a condition's table has a source, the table is the
whole of the condition, and two conditions together are their two tables one after the other. The same
door serves a mechanism layer later, which would work the tables out from levels in place of reading
them.

**How it is held.** With no patch every parameter is the registered number, and four whole nights (two
with events, one with a sleep debt, at four ages) were hashed before and after the engine was moved onto
this: the drivers, every event table, the tracks, the stages and half a minute of a laboratory's signals
are the same to the bit. Tests: a patch of no amount, and one whose course is nothing all night, leave
the drivers identical to the saved state of every second; a patch that triples the arousal rate about
doubles the arousals; a patch that comes on in the fifth hour leaves the first four identical and is the
night branched there; a change to a parameter that is not there, or not in a group, is refused.

**What it costs.** A night's score takes as long as it did: about 50 ms. A night with a patch that
varies works its parameters out again for each second it steps, which about doubles the time its slow
drivers take (14 ms where it is 7).

**Also considered.** Gains: a fixed list of things the engine lets a cause turn up or down over the
night (arousals, depth, REM). It is less to write and it decides in advance what a cause may be. Passing
the patched numbers down as arguments: every function between the configuration and the number would
carry them. A condition as a subclass of the night: see above.

## A sound wakes a sleeper as often as noise laboratories count, which is seldom

9 December 2026

**Decided.** How a sound is answered in sleep is set against two laboratories that play recorded traffic
to people asleep and count what each sound did, and the engine's thresholds were moved a long way to meet
them.

- **What they count.** A sound whose loudest moment is 45 dB at the pillow is followed by an epoch scored
  awake about 7 times in 100, where 5 in 100 quiet minutes are; at 55 dB about 10; at 65 dB about 22. An
  arousal begins within a minute of 24, 32 and 47 in 100 such sounds, where it does in about 21 of 100 quiet
  minutes. From deep sleep the odds of waking are about half those from N2, and from REM about four fifths.
- **What the engine had.** A threshold of 45 dB in the lightest sleep and 75 dB in the deepest, varying by
  7 dB from one sound to the next. Played the same sounds, it woke a sleeper in N2 on 53 of 100 at 65 dB,
  aroused them on 88, and all but never in deep sleep. It was a guess, and marked as one.
- **What it has now.** Thresholds of 74 dB in the lightest NREM sleep, 83 dB in the deepest and 79 dB in
  REM, varying by 17 dB from one sound to the next; a sound 6 dB over its threshold wakes outright; one not
  long after another is dulled by 6 dB, fading over ten minutes. The numbers are tuned and say so: no paper
  gives a threshold, only how often sounds of each loudness did what.
- **What a sound is.** One that lasts some seconds, as a car going by or a voice in the next room does, its
  loudness the loudest moment at the pillow. That is what the laboratories played. A sound that begins
  at once (a door slammed) wakes more easily than its loudness says, and the engine does not yet tell the
  two apart.

**Why so seldom.** A threshold that varies by 17 dB means that the same sound is slept through nine times
and arouses the tenth: what a sound does depends far more on the moment than on the sound. That is what the
counts say, and a visitor who drops a sound of 65 dB on a night will most often see nothing, or a K-complex.

**How it is held.** `npm run validate -- --suite conditions` plays sounds of 45, 55, 65 and 75 dB in turn,
one every twelve minutes from the start of an epoch, to 600 nights at 25 and 45, looks at a quiet moment
between each two, and scores them as the laboratories do: nine rows, all inside their ranges
(`docs/validation/conditions/report.md`). Each target names its source and what of it was read word for
word.

**What is not settled.** The coefficients of both laboratories' models lie in tables past the part of each
page that could be read word for word: they were not read word for word, the two agree with each other
and with the field studies' ratio that was read in full, and they are marked as not read until someone has
looked at the tables. How likely a soft sound is to call up a K-complex without
arousing has no row: the one figure read (a tone every five seconds) is of sounds too close together to say.

**Also considered.** Keeping the old thresholds for sounds that begin at once and adding these for sounds
that rise: there is no count for the first kind that was read. Thresholds from studies that play a tone
louder and louder until the sleeper wakes: none could be opened, and what they measure (the loudness at
which a rising series wakes) is not what one sound does.

## What is asked of the sleeper's body happens a moment later, with the heart first

9 December 2026

**Decided.** A visitor can have the sleeper's body do four things at a chosen moment: move a leg, grind the
jaw, talk, and turn over. Each is made by the same rule.

- **The body stirs before it is seen to.** In recordings the heart quickens from about a second before a leg
  moves, and slows again from about five seconds after it began. So an act is seen a second after the moment
  it is asked for, and the heart begins at the asking: nothing before the asking is changed, which is the
  engine's rule for everything a visitor does.
- **A leg movement** lasts from half a second to five, shows in the muscle of the leg that moved and a little
  in the other, quickens the heart, and brings an arousal about three times in ten. It happens to one who
  lies awake too.
- **Teeth grinding** comes with an arousal: the brain and the heart stir, and a second later the jaw closes
  again and again, about once a second, for some seven seconds. It shows in the muscles that close the jaw:
  the temples most, where a band on the head has electrodes, and the chin. One who lies awake does not grind.
- **Sleep talking** lasts one to four seconds, opens and closes the mouth, shows at the chin, and brings an
  arousal more often than not.
- **Turning over** is a turn to another way of lying, with an arousal for one who sleeps.
- **One shape serves the picture and the recording.** How far an act has got at a moment is one function,
  and both the muscles' signal and the body that is drawn read it: the jaw that is seen to close is the jaw
  whose burst is on the trace.

A healthy sleeper's ordinary night has none of these by rule. They are there to be dropped on a night, and
for conditions to bring: periodic limb movements, bruxism and the rest will change how often they come, and
nothing else.

**What was read, and what was not.** The length a scorer counts as a leg movement and the timing of the
heart about one are from a paper that was read (Guggisberg and others 2007). That the jaw's rhythm is about
1 Hz, that it is heralded by the brain and the heart, and that an episode lasts some seven seconds are from
a review that was read (Yap and Chua 2016). How often a leg movement or talk brings an arousal, how much the
heart quickens, how long one closing of the jaw lasts and how long before it the arousal begins are from no
source that could be opened: each says so in the list of parameters.

**How it is held.** Tests ask for each of the four at forty settled moments of a night: each is seen a second
later and lasts as long as it may; a kick shows in its own leg and not the other, in the body that is drawn,
and in more heartbeats over the next six seconds, with none changed before the asking; grinding closes the
jaw as often as it is long, for the share of each second the parameters give, and loads the temples more
than the chin and the legs not at all; a turn leaves the sleeper lying another way. Asked in light sleep, in
deep sleep and in REM, each leaves the night before the asking the same to the bit, signals included, and
four of them asked one after another make the night that had all four from the start.

**Also considered.** Making the body move at the moment of asking and the heart with it: simpler, and wrong
by a second in the one thing recordings are clear about. A table for each kind of act: they are one kind of
thing, and a condition that brings two of them (bruxism with its leg movements) reads one table.

## The kept nights sum what a night holds, by name, and not the state saved at each second

9 December 2026

**Decided.** Four ordinary nights are kept as checksums, and a test fails when an ordinary night is no
longer the night it was. What is summed is now a list written out by name: each second of the slow
drivers, the named columns of each table of events, the tracks, the stages, and half a minute of a
laboratory's signals. Two things are left out on purpose.

- **The state saved at each second.** It is how a night is taken up again from any second, and the tests of
  that hold it. A new field in it (whether a breathing event is under way, say) changes no night.
- **Columns that are not in the list.** A table may come to say more about each of its events (how much air
  a breath moves). In a night that has none of what the column is for, every row says the same, and the
  night is the night it was.

The checksums were taken again for this, with nothing in the engine changed between the old ones and the
new: the same four nights, summed by the new list.

**Why.** The test is there to catch a change to an ordinary night that nobody meant. Summing everything
the engine keeps made it fail for changes that are not that: room made in a table for a condition's events.
A test that fails for those is taken again without a thought, and then catches nothing.

**Also considered.** Summing only the signals: they are the night as it is recorded, and half a minute of
them cannot say that the fifth hour changed. Summing every column that is there, and taking the sums again
whenever one is added: see above.

## Breathing that stops is an event of the night, written into its breaths

9 December 2026

**Decided.** An apnea or a hypopnea is made where arousals are made, in the slow drivers of the night, and everything
that shows of it follows from the breaths it is written into.

- **A rate, which is nothing in a healthy sleeper.** In each second of sleep an event may begin: a throat that closes
  or narrows, or an effort to breathe that stops or wanes. Each has its rate, and both are zero as registered. Events
  come more often on the back, less often in the deepest sleep; a closing throat more often in REM sleep, an effort that
  stops less often there. How long an event is to last is settled when it begins. It ends when that time is up, with an
  arousal of its own a little over half the time, or at once when anything else arouses the sleeper.
- **Written into the breaths.** A breath says how hard the body works at it, how much of that work moves air, how far
  the chest goes out as the belly does, and how loud it is. In an obstructive apnea the work grows breath by breath,
  none of it moves air, and the chest is drawn in as the belly goes out; in a central one there is next to no work; a
  hypopnea lets a part of the air through, noisily. The airflow sensors, the two belts, the microphone and the body
  that is drawn read the breaths and nothing else.
- **The oxygen and the heart follow.** The oxygen at the lungs begins to fall once air has been short for some
  seconds, falls for as long as it is short, and comes back within a few full breaths. A fingertip reads what left the
  lungs 18.5 s earlier (Kwon and others 2014), so its lowest point comes after the event is over. The heart slows
  through an event and quickens when air moves again, by what Jordan and others (2011) measured.
- **A condition is two lines.** Obstructive sleep apnea raises the rate at which the throat closes, and makes the
  sleeper snore; central sleep apnea raises the rate at which the effort stops. The events come as the square of the
  severity, so that a third of the way is mild, two thirds moderate and all of it severe, by the index a scorer counts.
- **The mask is a switch on the timeline.** A mask with air under pressure is put on or taken off at a moment of the
  night, like any other event a visitor adds, and is a change of parameters from that second on: the throat is held
  open and does not snore, and the effort to breathe stops about half as often in severe central sleep apnea (Bradley
  and others 2005). An event of a closed throat that is under way ends in that second. Nothing before the switch
  changes.
- **What is listed is what a scorer would count.** Among a night's events an apnea or a hypopnea runs from the first
  breath that is short of air to the first that is not, and is listed if it lasted ten seconds and, for a hypopnea,
  ended with an arousal or took three percent off the oxygen. An event that was cut short before that, or a shallow
  stretch that did neither, happened and is not counted, as on a real recording.

**Why.** The engine's rules decide the form. Nothing may look ahead: so the length of an event is fixed when it
begins and only ever cut short, a breath is settled when it starts, and the oxygen answers late by its nature. A
condition may only change parameters: so there is one rate to raise. And the labels must be what a scorer measures on
the trace, which is why the listed event is the one the breaths show and the count is the rule's.

**What it does not do.** The breathing between central events does not wax and wane as in Cheyne–Stokes breathing:
the events come and go abruptly, as in central sleep apnea without heart failure. Under the mask a sleeper with
obstructive sleep apnea has no events at all, where people keep a few. The oxygen between events is a healthy
sleeper's. Effort-related arousals and the flattened flow of a narrowed throat are not made. Several numbers (how
much effort grows, how far the chest is drawn in, how fast the oxygen falls in a person) are set by eye or by tuning
and say so in the list of parameters.

**Also considered.** A model of the loop that makes such events in people (ventilation, carbon dioxide, the threshold
of arousal, the gain of the loop): truer to the mechanism, with runs of events arising by themselves, but a second
path through the engine beside its drivers, and far harder to hold to the published figures a rate can simply be set
to. Events laid over a finished night: they could not arouse the sleeper, and a night with apnea is above all a broken
night. The mask as a setting of the whole night: it could not be put on at half past two, which is the comparison
people want to see.

## Nine more conditions, each a short table and the signs it is known by

9 December 2026

**Decided.** Insomnia, narcolepsy, REM sleep behaviour disorder, periodic limb movements, bruxism, sleepwalking and
sleep terrors, nightmares, depression and jet lag are each a list of changes to named parameters, scaled by a severity
from none to severe. None has a path of its own through the engine. Where a condition needed something the engine
could not yet do, the engine was given it as a parameter that is nothing in a healthy sleeper:

| What the engine can now do                                                                                                         | The parameter                                                  | Which condition moves it       |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------ |
| Go into REM sleep within minutes of falling asleep                                                                                 | `rem.at_onset`                                                 | Narcolepsy                     |
| Cut the first NREM episode short                                                                                                   | `nrem.first_share`                                             | Depression                     |
| Run its body clock behind the clock on the wall, and wake more where that clock pushes harder than it ever does in a night at home | `clock.offset`, `awakening.clock_gain`                         | Jet lag                        |
| Wake out of REM sleep more readily, with the heart racing                                                                          | `awakening.in_rem`, `heart.out_of_rem`                         | Nightmares                     |
| Move a leg every twenty seconds or so, in runs                                                                                     | `periodic.*`                                                   | Periodic limb movements        |
| Grind the teeth when an arousal comes                                                                                              | `grinding.with_arousal`                                        | Bruxism                        |
| Keep tone in the chin through part of REM sleep, jerk a limb or talk there                                                         | `muscle.rem_held`, `limb.rem_per_hour`, `talking.rem_per_hour` | REM sleep behaviour disorder   |
| Rouse the body out of deep sleep while the cortex sleeps on                                                                        | `partial.*`                                                    | Sleepwalking and sleep terrors |

Each condition is held to the one or two signs it is known by, measured on its nights against the same sleepers'
nights without it (the rows `conditions.*` of the validation). Where a source gives a number, the number is the
target: 31 minutes to fall asleep in insomnia; REM sleep within 15 minutes on 46 to 55 % of nights of narcolepsy and
under 1.5 % of nights without; 18 % of three-second stretches of REM sleep with the chin active; 15 to 30 s from one
leg movement to the next and more than 15 an hour; 5.4 episodes of grinding an hour, of 7 closings each. Where only an
abstract was read and it gives a direction, the target is a floor of this project's own and says so.

**Choices that are not obvious.**

- **Bruxism adds no arousal.** The study the numbers come from found no difference in any measure of sleep between
  people who grind and people who do not. So an episode comes with an arousal the night had anyway, and the hypnogram
  of a sleeper with bruxism is that sleeper's hypnogram without it, epoch for epoch.
- **A dream that is acted out does not wake the dreamer.** The limb that jerks and the words that are said in REM sleep
  bring no arousal.
- **Tone is kept in REM sleep a few seconds at a time.** The scoring rule for REM asks for low chin tone over more
  than half an epoch. A recording of this disorder is a known difficulty for that rule; the engine does not get round
  it by scoring such nights differently. It keeps the tone in short stretches, so that most epochs are still REM by
  the rule, and the published measure (the share of three-second stretches with any activity) is met.
- **An arousal out of deep sleep is no arousal of the cortex.** Nothing touches the depth of sleep: the slow waves
  go on, no arousal is scored, and the epoch stays N3, while the chin wakes, the body moves and the heart races.
- **Jet lag is a journey east.** Its one severity is hours, up to six, by which the body clock is behind the clock
  on the wall: the case a read source describes. A journey west and a night shift are the same parameter with
  another sign or more hours, and are not offered by this condition.
- **Leg movements grow as the square of the severity,** like apnea, so that the middle setting already has the
  fifteen an hour by which the condition is defined.

**What they do not do.** Narcolepsy has no cataplexy and nothing of the day. Insomnia is what the recording shows,
with none of the gap between how a night was and how it felt. The legs do not move in a sleeper who lies awake.
Depression and nightmares change sleep and say nothing of mood or of what is dreamt. One night of jet lag is the
first night: getting used to a place belongs to runs of nights.

**Also considered.** Deriving each table from levels of transmitters (orexin for narcolepsy, the clock for jet lag):
a layer that can stand on top of these tables later and produce them, and is not needed to make them. A scoring
rule of its own for REM sleep without atonia: its text is in no open source.

## What a sleeper took is a dose, a time of day, and a table

9 December 2026

**Decided.** Coffee, alcohol, cannabis, a sleeping pill, an antidepressant, melatonin, and the nights after
stopping something that held REM sleep down are each given as how much and when: two cups at nine, three drinks at
ten. Like a condition, each is a list of changes to named parameters and nothing else. What is new is time: how
strong the changes are at each second of the night follows from when the substance was taken and how the body
clears it.

- **A unit is an everyday one.** A cup, a drink, a tablet, a usual daily dose. Nothing is given in milligrams.
  Each unit after the first does half as much again as the first did, so that a large dose takes no number of the
  engine past nothing.
- **Coffee, cannabis and a sleeping pill rise and then halve.** Each is at its strongest some time after it is
  taken and loses half of that in a set time: six hours for caffeine, which is what the saliva of the nine men of
  Landolt and others (1995) shows.
- **Alcohol is cleared at a steady rate, and sleep pays for it afterwards.** It acts twice: while it is in the
  blood, sleep comes fast and deep and holds, and REM sleep is held off; from the moment the last of it is cleared,
  for some hours, sleep is restless and REM comes back. The two are separate lists, each with its own course, which
  is how one substance makes the two halves of a night unlike each other (Ebrahim and others 2013).
- **What is taken every day has no time of day.** An antidepressant, melatonin and the lack of a habit are as
  strong all night as the dose.
- **The time is the last time the clock showed that hour before lights-out,** unless the hour falls inside the
  night, in which case it is that moment of the night, and nothing before it changes.
- **Three things the engine could not do before:** quick eye movements in light NREM sleep (while the chin holds
  its tone, so that a scorer does not take them for REM), more spindles than a sleeper would have, and a body clock
  moved earlier.

Each is held to what is published of sleep after it (the rows `conditions.caffeine.*` to `conditions.withdrawal.*`).
Three targets are a source's own numbers: a sleeping pill in insomnia brings sleep 4.2 minutes sooner and makes
it 61.8 minutes longer (Holbrook and others 2000), and melatonin 7.06 minutes sooner and 8.25 minutes longer
(Ferracioli-Oda and others 2013); these are measured on sleepers with moderate insomnia, as the trials were. The
rest are directions read in abstracts, with floors of this project's own.

**What it does not do.** No one is told how much is safe: the units are there to set a scene, and the sizes are
tuned to published sleep, not to a person. Tolerance, a habit of years, and what two substances do to each other
are not made: two substances are two tables, added. A sleeping pill here is of the kind that acts where
benzodiazepines do; the newer kinds that block orexin are not. The faster EEG rhythm such a pill brings is not
made, because the background of the EEG does not yet read a night's own parameters.

**Also considered.** Levels of transmitters, from which these tables would follow (caffeine as less adenosine):
that layer can stand on top later. A dose in milligrams for a body weight: more exact than anything else in the
table, and an invitation to read the simulator as advice.

## The room is a cause like any other, and a night hands its sleep pressure to the next

9 December 2026

**Decided.** Three things about nights that are not the sleeper's own.

- **The room changes parameters, past a level.** A quiet, dark, cool room changes nothing. A steady noise over
  35 dB, a light over 1 lux and a temperature over 24 degrees are each a list of changes to named parameters, as
  a condition is, sized by how far past the level the room is. Noise counts by the ten decibels. Light does most
  of what it does at its first few lux: 5 lux and 10 lux did not differ in the study read, so a dim light is given
  six tenths of what a light left on by the bed does, and a brighter one does no more. Heat counts by the degree
  up to a hot night of 32. Cold changes nothing: the sleeper lies under bedding, and with bedding the stages are
  as they were (Okamoto-Mizuno and Mizuno 2012).
- **A night owes the next what its pressure says.** No ledger of hours slept against hours needed is kept. The
  engine already carries sleep pressure through the night; the pressure the sleeper wakes with, and the hours awake
  until the next lights-out, give the pressure the next night begins with. That is written into the next night as
  the hours of extra waking it is worth. After a full night and a usual day it is about half an hour, which is
  nothing to speak of; after four hours in bed it is seven or eight. The night that follows is the same sleeper in
  the same room with the next seed, and what was dropped on the first night is not carried over.
- **Two nights that share a beginning make it once.** A branch asks the night it came from for every block of
  sources that ends before the event, with two blocks to spare, and makes its own from there. A chain of branches
  shares down the chain.

The room and the night after are held to what is published, like the conditions (rows `conditions.room.*` and
`conditions.debt.*`): more arousals in noise, lighter sleep with a light on, less deep sleep and REM in heat, and
after a short night more deep sleep early, sleep that comes sooner, and slow wave activity about a fifth higher on
a recording (Brunner and others 1993: measured here at 12 % over three sleepers).

**What it does not do.** REM sleep that was lost is not owed: only the pressure for deep sleep is carried, so the
night after a short one has, if anything, a little less REM, where people have more. A steady noise does not mask
the sounds a visitor drops on the night. Light does not move the body clock. A cold room matters to a sleeper
without bedding, and this one has it.

**Also considered.** A ledger: hours needed less hours slept, carried and paid back by a share each night. It needs
a number for the sleep a person needs, and a healthy sleeper given eight hours in bed sleeps seven: the ledger
would have every ordinary night in debt. The pressure the engine already has says the same thing without the
number.

## The room is heard only when asked, and what is heard is made from the body

9 December 2026

**Decided.** The page can play what the sleeper's room sounds like: the breath going in and coming out, a snore,
the silence of a breath that has stopped and the gasp after it, and a sound the visitor makes in the room.

- **Nothing sounds until a loudspeaker is pressed.** The page makes no audio context before that press, so there
  is nothing that could play. A check in the browser counts the contexts a played night makes: none, and one once
  the button is pressed.
- **It is made, not recorded.** Hiss through a band for the breath, a fluttering tone for a snore, a thump and a
  clap for a door. No file of sound is fetched or shipped.
- **Its loudness is the engine's.** The body's record of a moment says how much air is moving and how loudly the
  sleeper snores. The breath is as loud as the air that moves: so an apnea is silent though the chest works, and
  the breath that ends it is the loudest of the night, with no rule about apneas anywhere in the sound.
- **It is heard at the night's own speed.** Paused, or played faster than a clock, the room is silent: a breath
  played at thirty times its speed is not a sound of anything.
- **A sound made in the room is heard as the playhead passes it,** once, at the moment it was made, louder for a
  louder one. A jump over it plays nothing.
- **On a screen as narrow as a phone the loudspeaker is behind the search,** with the other things the bar has no
  room for.

**Also considered.** Recorded breathing and snoring: truer to the ear, and a file whose licence has to be found and
kept, for a sound that could not follow this sleeper's own breaths. Playing faster nights at a raised pitch: a
curiosity, and a noise.

## A clock left behind is measured against the usual bedtime

9 December 2026

**Decided.** A body clock that runs behind the clock on the wall adds awakenings where it pushes harder toward
wake than it does at the usual bedtime (`clock.bedtime`, 23:00 by the body clock of an average chronotype), and
only by as much as the shift adds to what the same sleeper has at the same moment of a night at home.

**Why.** The rule before this one measured the push against the hardest push of the sleeper's own night at home.
For a sleeper of average chronotype in bed at eleven the two are the same number, and those nights are unchanged
to the last sample. They part for a sleeper whose own clock leans:

- **Someone whose clock runs late** is in bed, at home, while it still pushes close to its hardest. Nothing a
  journey brought into the night could push harder than that, so jet lag did nothing to them, and their night was a
  little better for it. Now the six hours cost them sleep as they cost everyone, and the wake falls where their
  evening falls: later in the night than for most.
- **Someone whose clock runs early** has a night at home that begins well past the evening zone. Measured against
  that, a shift of six hours cut an old sleeper's night to under two fifths of the time in bed. Measured against
  the usual bedtime it costs them a sixth of it.

What a late sleeper loses at home by going to bed before their clock is ready stays where it was: in how long
sleep takes to come. It is no part of jet lag, and is taken off so that the slightest shift adds the slightest
amount.

**Also considered.** The difference from the night at home, moment for moment: it puts the wake in the second half
of the night for everyone, against the one source read. Leaving it: the sleeper the first page opens the list with
has a late clock.

## What a night is given, what is done to it, and the night it is put beside

9 December 2026

**Decided.** How the conditions, what was taken, the room, the mask and the visitor's own events are set and seen
on the site.

- **The Night sheet opens on six nights to start from** (an ordinary night, a short one, the night after a night
  awake, moderate sleep apnea, two drinks at ten, jet lag), then lights-out, the alarm, and one condition with how
  severe it is. A night to start from is only a set of the settings below it: choosing "Moderate sleep apnea" shows
  obstructive sleep apnea, moderate, in the row under it. Everything else is under "More": another night, the
  night's number, sleep owed, the night after, side by side, how the sleeper lies, and three folds (every condition
  and the mask; everything taken, with the time of day where that matters; the room). A fold with something set in
  it opens by itself, and says how many are set.
- **Severity is four words** (none, mild, moderate, severe), a third of the way apart. A dose is a count of
  everyday units: cups, drinks, tablets.
- **Each setting says in one line what it does, and a test holds it to that.** For every condition at every
  severity, every thing taken, each setting of the room and each of the rest, the night made with it differs from
  the ordinary night in its stages or in what happened. One does so only on some nights (a sleeper who walks in
  their sleep does not do so every night), and its line says so; the test looks at twelve nights for it.
- **Where a condition is named, the page says what it is.** The sentence (a simulator for learning and research,
  every signal simulated, not a diagnostic tool, no medical advice) stands in the Night sheet under the condition,
  and in the sheet that sets two nights side by side whenever the night has a condition or a mask.
- **A plus on the bar lists what can be made to happen at the playhead:** a sound, a call to wake, a breath that
  stops, a leg kick, teeth grinding, sleep talking, a turn, and the mask put on or taken off. The bell beside it
  still makes a sound at one press. The list is a plain panel of frost, since words do not go on clear glass. Each
  thing in it is also an action of the page, found by typing; on a screen as narrow as a phone the plus is not on
  the bar, and typing is how they are reached.
- **The page says what came of it from the night's own record,** not from what was asked. A breath asked to stop
  in a sleeper who is awake, or under the mask, is reported as nothing having come of it.
- **A mask put on and taken off at one instant is no event.** The engine orders the two by the moment and then by
  which it is (on wins), so that two logs of the same events are one night; the page, which knows the order things
  were done in, takes the first of the pair back out instead of writing the second.
- **Side by side sets the night beside another that differs in one thing:** the night before the last thing done
  (the two share everything up to that moment), the night with or without the mask, the night with nothing given,
  or the night after. Each is a whole night, made by a second engine in a Worker of its own while the first goes
  on playing, and closed with the sheet. The two are shown as hypnograms on one clock and as ten figures of a
  sleep report, from the same summaries the validation reads. The other night can be gone to.
- **A mask is offered beside a night only to a sleeper whose breath stops,** or who wears one: on anyone else the
  two nights would be the same night.
- **The night after is the next number with the sleep this one leaves owing,** as the engine works it out from the
  pressure the sleeper wakes with, to a tenth of an hour. What the sleeper has and takes goes with them; what was
  done to the first night does not.

**Also considered.** Both hypnograms on the bar itself: two rows of twenty pixels are not read. A tree of every
branch a visitor has made: one comparison at a time is what is looked at, and a link already keeps any night.
Keeping "another night" in the first view: with one condition and its severity there, that would be six things
to set, and the first view of a sheet holds five. The glass kit's own menu: it is clear glass, and this is a list
of words.

## On the stage, the mask and the band are where the night has them

9 December 2026

**Decided.** What the sleeper on the stage shows of the things that happen in a night, and what was added to the
body's record for it.

- **The stage draws the body's record and nothing else, as before.** What is new is in the record. A struggle for
  breath: the chest is drawn in while the belly goes out (the stage lets a chest go a little under its rest for
  it), and the brow is drawn as the efforts grow. The breath that ends it: the deepest there is, with the mouth
  open and the head coming up a little. And whether a mask is worn at that moment.
- **A mask is drawn where the night says one is worn:** from the second it is put on to the second it is taken off,
  in bed. It is an original design, of no maker's: a soft cushion under the nose, a frame of sleeved tubing over
  the cheeks and up the sides of the head to a swivel at its top, a strap round the back, and a hose from the swivel
  to a small pump on the bedside table. It is found on each head from the head itself, as the laboratory's cannula
  is: the nose, the ears, the top.
- **It lies over the band.** Where the frame crosses a band's strip it is lifted by the strip's thickness, and
  where the box of a band's workings sits at the top of the head the swivel sits further forward. Under a headset
  with arms, parts of the two still meet: a mask and a fourteen-channel headset are not worn together with care,
  here or anywhere.
- **The hose is one smooth line from the head to the pump,** drawn again whenever the head has moved, as the
  laboratory's bundle of leads is. It lies on nothing: where a real hose would rest on the pillow, this one passes
  just over it.
- **A band is drawn where the sleeper's turns have carried it.** The contact model already let a worn band ride a
  millimetre or two up or down the head at each turn; the night now says how far it has ridden by any moment, and
  the band and its electrodes are drawn there. A laboratory's cups are glued on, and do not move.
- **Inside the head nothing was added.** A sound that calls up a K-complex is seen as the engine makes it: one slow
  wave that starts at the front and crosses the cortex. An arousal is seen as the alpha rhythm coming back for its
  length, strongest at the back. The cortex is tinted by what the engine says it is making, and by nothing else.

**Also considered.** A full-face mask: it hides the mouth, which is where snoring and the gasp show. A hose from
the front of the mask: it would lie across the chest and the duvet, which the stage cannot yet lay a thing on.
Moving the band by more than the contact model does, so that it is easier to see: what is drawn is what the
engine says.

## Five groups of neurons, each a level that changes the engine's own numbers

9 December 2026

**Decided.** How a night is played with through the groups of neurons that hold a sleeper awake or asleep, and
what that is in the engine.

- **Five groups, each with a level.** Orexin; the wake groups that make noradrenaline, serotonin and histamine,
  as one, since they move largely the same numbers of a night; the preoptic group; adenosine; the clock. A level
  goes from none of it (0), through a healthy sleeper's (1), to twice as much (2).
- **A level is a patch of changes to the engine's own parameters, and nothing else.** It reaches the engine in the
  one place where a condition and a substance do. With every group at 1 there is no patch, and the night is the same
  night to the last sample: a row of the validation holds that by a checksum of each night. No hypnogram is made
  anywhere but by the drivers and the scoring rules. This is no second simulator.
- **Narcolepsy and coffee are levels.** Narcolepsy has no table of its own: it takes as much of the orexin group as
  it is severe. Coffee takes a share of adenosine's signal for as long as the caffeine lasts, a cup at its strongest
  0.3 of it. The nights of both are the nights they were before, event for event, and a row of the validation holds
  a night with no orexin to be a night of narcolepsy at its most severe.
- **Levels combine as levels.** What takes of a group has its share of what the others leave, and the group's level
  is what it is set to, times what is left of it. None of a group twice over is none of it: narcolepsy at its most
  severe, with the group set to twice, is still a night with no orexin. Applied one after the other, the two tables
  would make such a night worse than either, which nothing in a brain does.
- **The sizes.** Where a source gives an amount, the level is set to it: with the preoptic group gone, 40 to 50 % of
  sleep is lost, as rats with lesions of it on both sides lose (Arrigoni and Fuller 2022). Where a source gives a
  direction and no amount, the size is this project's own, and the target says so. What twice as much of a group
  does is mostly this model's own guess, and each group says so in its line of doubt.
- **What it says of itself.** Each group carries its sources, every one of them read (an abstract, or the text of
  the article, and it says which), how firm what is said of it is (firm, supported or unsettled), and what the doubt
  is. `docs/science/mechanisms.md` is written from the same data by a script: with what is settled and what is
  being revised, the groups a brain has and the model does not, and what the model cannot show. More than one sleep
  a day is one such thing: the engine makes one night in bed.
- **In the app.** A sheet, Neurons, from the dock. Six nights to start from; the night's ribbon over the ribbon of
  the same night with every group as it is; and five strips of five stops each: none, half, as it is, one and a half
  times, twice. A strip says what the group does as it stands, and where a condition or a substance takes of the
  group, it says so and where the group then stands. The sheet shows no dose of anything. For a beginner the strips
  are folded under the nights to start from. In a window as narrow as a phone the dock has no room for a fifth
  name: the sheet is reached from the Night sheet, and from the search.
- **A level can be set at a moment of the night** in the engine, as an event: everything before it stays as it was.
  The app sets a level for the whole night only.
- **No answer speaks of single cells, as before.** What a trace or a mark is, is still said of what many cells do
  together. A group of neurons is not a single cell: the check that holds the rule lets that phrase through, for
  the button that opens the sheet, and no other use of the word.

**Also considered.** A strip for each transmitter: noradrenaline, serotonin and histamine move nearly the same
numbers of a night, and three strips that do the same thing would teach that the three are one, which no source
says. A network of firing rates stepped beside the drivers, as the published models of the switch are built: only
once a published model's own figures can be made again with it; until then a level as a patch claims no more than
is known. A slider for each strip: the five stops are the levels the validation follows each group through, and
the places between them would claim a precision the tables do not have. Calling the sheet Brain: the head can
already be looked into, and that is where a brain is seen. Doses in milligrams: the sheet speaks of levels, and
what was taken is said in cups and drinks, with a time of day, in the Night sheet.

## Whoever comes for the first time chooses who sleeps, and sees them

9 December 2026

**Decided.** What a first visit is, at either level, and what the stage does while a sleeper is chosen.

- **The steps are the same for everyone.** One question (how comfortable the visitor is with sleep recordings),
  then who sleeps, a band on their head with the fitting room, and good night. Until now whoever read sleep
  recordings was shown a night at once, with a sleeper they had not chosen. Only what follows the steps differs:
  a beginner's first night is guided, and an expert's is at rest with everything in reach. The level is still a
  setting and nothing else: changed part of the way through the steps, it changes what is shown first and not
  where the visit is.
- **Whoever is chosen sits down, to be seen, before the visitor goes on.** A card chooses, and a button under the
  cards goes on, by name ("Go on with Maya"). The first of the six is chosen as the step comes, since they are the
  one who sits there. Among the cards the arrow keys only move, and Space or Enter chooses: choosing fetches a
  sleeper, which is more than changing a setting.
- **The one who sat there sits there until the next is ready.** The room is not left empty while files come: the
  line over the scene says how much has come, and can still stop it. Of several chosen one straight after
  another, each gives up the one before, and only the last is seated. If the files do not come, the room is
  empty, as before.
- **Whoever is replaced is let go.** All that was made of them for the graphics card is freed: their shapes,
  their surfaces, their pictures, their hair and their bed. A test seats the first sleeper, two others, and the
  first again, and the scene then holds no more than it held at the start. Before this a sleeper who was
  replaced stayed in memory for as long as the page was open.
- **The band's step has a way back** to the choosing, at its head, with whoever was chosen still chosen. Each
  step is said as it comes: the keys are at the chosen card, and at the band's heading.
- **In a window as narrow as a phone the cards are names and ages,** three to a row, and what is said of the one
  chosen is under them. With six full cards the sleeper was hidden behind what chooses them.

**Also considered.** Showing an expert the night as soon as they have chosen: their path is shorter, and they
would not have seen the band on the head or the laboratory's rows beside it in the fitting room, which is where
a band is judged. Choosing at a click and going on at once, as before: nobody saw who they had chosen. An empty
chair until a sleeper is chosen: the page would open on a room with no one in it, and the still shown before the
scene is of a sleeper. Fetching at each arrow key: six sleepers fetched to pass over five.

## What the site goes out with, and what it is built from

9 December 2026

**Decided.** What a copy of the site carries beside its own code, and what a build needs to be whole.

- **The licences go out with the site.** `/licences.txt` lists what the site is made with, the credit each
  thing is owed, and each licence in full. It is put together when the site is built: from every bundled
  package's own licence file, from the notices kept in `app/licences/` for what has no file of its own (the
  glass kit, whose licence is not among its copied files, three small libraries that the 3D library carries,
  and the Apache License, which the sleepers' heads are under), and from the credits, which a test holds to
  the assets ledger. A package without a licence file
  stops the build. Settings and the first page each end with a link to it, beside "Report a problem" and the
  source.
- **The sleepers as the site is sent them are in the repository** (`tools/assets/out/packed`, about 50 MB for
  six). They are built from sources that are fetched and from Blender, which a host that builds the site has
  neither time nor room for; what they are built from stays out, as before. The lock names every file with
  its size and its hash, and the build stops if a file is missing or is not the one the lock names: a site is
  never published with an empty room, or with a sleeper that is not the one that was checked.
- **What may build it is capped at the pinned line of Node.** `engines` now reads from 22.18 up to, and not
  including, 25. A host that reads that field builds with the line the project is made on, and not with
  whichever is newest that year, and the host's build begins by printing the version of Node, so the pin can
  be read off every build. This replaces what the first entry says of Node 26: it becomes the pin when the
  toolchain has settled on it, and the cap moves with the pin.
- **The check runs wherever the code goes.** A workflow runs `npm run check` on every push to the main branch
  and on every pull request. The hooks that run it on a commit do not travel with a clone.

**Also considered.** The sleepers as a file of a release, fetched when the site is built: the repository stays
small, and every rebuilt sleeper needs a release made by hand before the site can be built again. Git LFS: each
build and each clone would draw on an allowance that a few dozen of them use up. A credits page inside the
Studio: the list is short, the texts are long, and a plain file holds both and is read by anything. Licence
comments left in the scripts: a bundler drops or scatters them, and nobody reads a script for them.

## What a link to the site is shown with

10 December 2026

**Decided.** Both pages say what a link to them is shown with, where links are shown with a picture: a title, a
line, the page's own whole address, and one picture, `social.jpg`, served by the site itself.

- **The picture is made from the site** (`npm run social`), as the README's are: one of the six sleepers
  asleep, up close, in the bedroom at night, with the band on; under him a strip of that moment's own traces,
  as the Studio draws them; over him the mark, the name, the first page's own headline, which says the night
  is simulated, and the site's address. The moment is found by rule in the night, so the picture is the same
  each time it is made. A second, of the size a repository's page is shown with, is kept in `docs/images`.
- **Whole addresses, written out.** Whoever fetches a page to show a link does not work a relative address
  out, so the pages name `https://remulator.duetdreaming.com`. A copy of the site served elsewhere still
  names that one, which is the address meant.
- **A link to a night is shown as the Studio is.** What follows the `#` in a link never reaches a server, so
  a night cannot have a picture of its own without one.
- **The first page says less at its head:** the headline, one line, the action. That it is for teaching and
  research and that every signal is simulated is said in the headline, in its own section and at the foot.
  The drawn night beside the headline is an ornament and is hidden from a screen reader.

**Also considered.** A picture of the whole Studio: at the size links are shown, the traces and the controls
are too small to read, and a face is not. A picture for each sleeper or each night: one address has one
picture. A PNG: three times the weight for a photograph-like picture, to no gain.

## What a sleeper lives through in sleep, and the trace it leaves

10 December 2026

**Decided.** The engine holds, at each second of sleep, one of three things that no recording shows
outright: nothing, an experience whose content would be lost on waking, or one that would be recalled.

- **It is drawn, not worked out.** Ten seconds at a time, from the stage of the moment, the hour of the
  night and the sleeper's own readiness to recall a dream. What a stretch holds goes on until a draw
  changes it (on average two and a half minutes in NREM sleep and five in REM), or the sleeper moves
  into another stage, wakes, or falls asleep, when it is drawn anew. It changes nothing of how the night
  is slept: the stages, the events and the body are what they were, and nothing in the score reads it.
- **The stage is told as a scorer tells it, from what has already happened.** REM; N3 where the sleep
  is deep; N2 where a K-complex or a spindle a scorer would see has come since the last arousal; N1
  where none has. Depth alone could not do it: the depths of what a scorer calls N1 and N2 overlap by
  a third. Nothing looks ahead, so the past of a night stays fixed when something is dropped on it.
- **Its shares are those of the DREAM database by stage** (table 4, 1,550 awakenings), held by the
  dreams suite to the interval the table itself is known to: 1.96 standard errors of each share. The
  shares of N1 and N2 are drawn a few points apart from the table's (92 and 54 % against 88 and 56),
  because a scorer calls some moments N1 that are counted N2 here, and the other way: what comes out by
  the scorer's stage is the table's. A moment the scorer calls sleep at which the sleeper is in truth
  awake is reported as a waking moment, which holds something.
- **Later in the night more is recalled in N2 and N3, and not in N1 or REM**, after a serial-awakening
  study that read it so in seven sleepers. It gives the direction only; the size (the odds a sixth
  higher for each hour) is this project's own.
- **The trace.** While something is lived, activity under 4 Hz is smaller at the back of the head (by
  about a quarter over the occipital patches, less over the parietal, almost nothing at the front), and
  activity from about 20 Hz up a little larger, coming and going over eight seconds. It is drawn in the
  background, in the slow waves, and in the view into the head alike. The source gives where and in what
  direction, not how much: the sizes are this project's own, set so that two channels of a sleep
  laboratory's montage tell an experience from none about as well as the source's rule did with 64, and
  a forehead band, which has nothing at the back of the head, cannot.
- **The model's number goes from 0 to 1,** since what a device records at the back of the head changes.
  The kept nights were taken again on purpose: their scores are the same to the last checksum, and only
  their signals moved. A link made before says, when it is opened, that it was made with another model.

**Also considered.** Working the experience out of the slow waves themselves (an experience where the
back of the head has few): it would make the trace the cause and not the effect, and the shares could
not be held to the table. Drawing it once for each epoch: it would change at the epoch's edges, which
nothing in sleep does. Waking the sleeper to ask, in the suite: it would change the night that is
measured; asking without waking reads what an awakening at that moment would find.

## What a sleeper says when called awake

10 December 2026

**Decided.** A call to wake is also a question. A sleeper woken by it says what was going on, and what
they say is read from the dream layer at the last second before they woke.

- **What is said is the engine's; the words are not.** The engine holds whether there was a dream they
  can tell, one they cannot, or none, and of one they can tell: how long it is told as (from how long it
  had gone on: under a minute short, from four minutes long), how vivid, and whether it is told as
  something lived through, seen and heard, or as thought. From REM it is more often long, vivid and
  lived through; from N2 and N3 short, faint and between the two, as a study of serial awakenings found
  (by levels, with no numbers: the sizes are this project's own). The same call always gives the same
  report, and nothing before the call changes.
- **The line over the traces says only those facts:** "Asked, they told a dream: long, vivid, lived
  through, seen and heard." Words that fit them, a short dream in the first person, are made up from a
  few built-in sentences, and are shown only where there is room to say beside them that they are an
  invented story. A sleeper called while awake says they had been awake.
- **The suite calls the sleeper awake every twenty minutes,** as such studies do, and the night changes
  with each call: what is told from N2 and from REM must still fall inside the table's intervals.

**Also considered.** Writing the words into the line over the traces: two sentences there push the
page down at every call, and the label that they are invented would be the first thing cut. Drawing
the report's shape afresh at waking, with no link to how long the dream had gone on: a dream cut short a
minute in would be as long as one that had run through a REM period.

## A lucid dream, and the signal of the eyes that shows it

10 December 2026

**Decided.** A dream in REM that would be recalled can turn lucid: the sleeper knows it is a dream. A
sleeper who was asked before sleep to signal it moves the eyes on purpose, left, right, left, right, and
back, a few seconds after it begins.

- **How often is the sleeper's own.** Each sleeper has a readiness to dream lucidly, from 0 to 1. It is
  spread over the slots of REM dreaming a night holds, and grows with the hour, so most lucid dreams come
  in the second half of the night. A readiness of 0.15 gives a lucid dream on about one night in five.
  The sizes are this project's own: the study it is held to chose its sleepers for dreaming lucidly, and
  found a dream shown by its signal in a quarter of its sessions.
- **The signal is movements of the eyes, as large as they go** (30 degrees each way), half a second
  apart. They join the eyes' own movements, so the scoring rules, the traces, the body and the view into
  the head all show them; a night of a sleeper who was not asked to signal is the night it was.
- **What a detector must do.** On a frontal band, three or more movements of more than 100 microvolts of
  the left-right difference within 0.3 seconds, each the other way from the one before, 0.25 to 0.9
  seconds apart. The dreams suite holds it to finding nine signals in ten, and to fewer than one false
  detection in two hours of REM sleep.
- **A woken lucid dreamer says so.** The report of a dream that was lucid when the call came says that
  they knew it was a dream.

**Also considered.** A lucid dream with its own trace in the EEG (more activity near 40 Hz at the front,
as one study reported): it was not read, and the signal is what laboratories go by. Signalling at every
lucid dream: a sleeper who was not asked has no reason to, and an ordinary night would change.

## A question put to a lucid dreamer, and its answer

10 December 2026

**Decided.** A question can be put to the sleeper at any moment, as a sound, with a right answer from
one to four. A sleeper whose dream is lucid at that moment may answer it by moving the eyes to the left
and back as many times; at any other moment there is no answer.

- **How often, and how well, is the study's.** Of questions put while the dream is lucid, about 18 % are
  answered rightly, 3 % wrongly, 18 % with movements that cannot be read, and 61 % not at all, as in the
  four laboratories that first did it (158 questions). Their shares are of questions put in sessions with
  a lucid dream; here they are of questions put while the dream is lucid, which is when their
  experimenters put most of them, after the dreamer's signal. One of the four laboratories gave most of the
  right answers: what is here is the four together.
- **An answer is movements of the eyes,** as large as a signal's, half a second apart, a few seconds after
  the question; one that cannot be read is a few small movements. They join the eyes' own, as the signal's
  do, and a question changes nothing else of the night: the stages and the dreams are what they were.
- **Questions are put as sounds that change nothing yet.** What a sound or a light does to a sleeper,
  whether it is taken into the dream, calls up a K-complex or wakes them, is the cueing that comes next.

**Also considered.** Answers to questions put outside a lucid dream, now and then: the study counted none
there that could be read. Answers by the muscles of the face, as one laboratory took them: the eyes are
what every device here can see.

## The Dreams sheet

10 December 2026

**Decided.** What the sleeper lives through has a sheet of its own, Dreams, in the dock beside Neurons
(and like it, reached on a phone from the Night sheet and the search). Its first view:

- **Now, in truth and as the band could read it.** One line says what is going on in truth (dreaming, a
  dream they could or could not tell if woken, lucid, not dreaming, awake). The next says what a simple
  rule on the fitted band's own channels makes of the last 20 seconds: slow activity at the back of the
  head against the front, against the same rule at a dozen moments of this night's sleep. A band with no
  electrode at the back of the head (the forehead band, the frontal band) says that it cannot tell, and
  why. The rule is read from what the band records, never from the truth, so it can be wrong, as it is in
  the first seconds of a dream, before its mark has come.
- **Wake and ask.** The sleeper is called awake at the moment the night is at, and what they said is
  listed: the engine's facts, and words made up to fit them, said beside them to be invented.
- **Lucid dreams,** folded: whether the sleeper was asked before sleep to signal a lucid dream with the
  eyes (carried by a link), and a question to put, with its answer from one to four, and what came of
  each.

A report is read from the second the call took effect in: the last second of sleep. Reading the second
before it made a dream that began in that second count as none.

**Also considered.** The meter as a gauge with a number: the ratio means nothing without its night, and
a number invites more trust than a simple rule deserves. The words of a dream in the line over the
traces: there is no room there for the label that says they are invented.

## A dream's mark in the view into the head

10 December 2026

**Decided.** In the view into the head, the patches where a dream leaves its mark take the clay of REM
sleep on the ribbon, as far as the mark has come: fully over the back of the head, a little over the
sides and the crown, not at all at the front. It is a flat tint laid under the others, so a slow wave
still shows over it, and it comes and goes over the same eight seconds as the mark in the recording.

In bed, the back of the head lies on the pillow, and no place of the camera there shows it. That is left
as it is: a camera place behind the head would show the pillow.

**Also considered.** A glow at the back of the head: nothing in this view glows, and a glow says more
than a model knows. A colour of its own: clay already means REM sleep on the ribbon, where most of what is
recalled is dreamt.

## A cue, and what it does to a dream

10 December 2026

**Decided.** A cue can be given at any moment from the Dreams sheet: a soft sound, which comes through the
room, or a light on the closed eyes or the band's vibration, which come only from a band that has them (of
the five, the frontal band has a light and a vibration, and the dry headband a speaker). A band that has
no light cannot flash one, and the sheet says so.

- **A cue given during a dream that does not wake the sleeper may be taken into it:** about a third of
  sounds in REM sleep, a quarter of lights and a fifth of vibrations, and half as many in NREM sleep. From
  then on the dream holds it, and a sleeper woken while it lasts says that the cue was in it. These shares
  are this project's own.
- **A cue in REM sleep makes a lucid dream more likely** for five minutes after it, six times, as a study of
  cues learnt before sleep and given in REM sleep found in a direction; that study was located and not
  read, and the sizes are this project's own.
- **A sound is a sound**: whether it calls up a K-complex, an arousal or an awakening is what every sound
  does, by its loudness and the depth of the sleep, as the conditions suite holds. A light or a vibration
  wakes no one here.

**Not yet.** Sound aimed at a phase of the slow oscillation, closed-loop: it changes the slow waves and the
spindles themselves, and comes as a piece of its own. The light of a cue on the eyelids in the 3D.

## Clicks aimed at the slow oscillation

10 December 2026

**Decided.** A night can have a soft click aimed at each slow oscillation of its deep sleep, as in studies of
closed-loop sound: at its up state (in phase) or at its trough (out of phase). The Dreams sheet sets it, and a
link carries it.

- **In phase, a click calls up the next slow oscillation,** a little larger than one would be by itself, a
  moment after the first ends; the spindles that ride slow oscillations' up states come with it, because
  they ride whatever oscillation is there. Out of phase, a click calls up nothing, and the night is the night
  it was. That is the direction the study found, in its abstract, for the oscillation and its spindles;
  by how much is this project's own (over a whole night, about a third more slow waves, and a few percent
  more spindles).
- **Only waves in sleep at least so deep are aimed at,** and only those that come by themselves: a wave a
  click called up calls up no other, so the train stops after one.
- **What the study measured most, memory, is not here:** nothing is learnt before the night.

**Also considered.** Two clicks for each oscillation, as the study gave them: the second lands on the up
state of the wave the first called up, and would call up a train without end here.

## The sleeper woken on a schedule

10 December 2026

**Decided.** Besides waking the sleeper by hand, the Dreams sheet can have them woken every 20 or every 40
minutes, from half an hour after lights-out until a quarter of an hour before the alarm, as studies of serial
awakenings do. Each is a call like one made by hand: the sleeper wakes, is asked, and the night goes on, as
changed as a night with that call would be. A link carries the schedule. The sheet lists what was said up to
the moment the night is at.

**Also considered.** A schedule at a stage, every REM period, say: a laboratory wakes at a moment it sees,
by the scorer's stage, and that is the visitor's own Wake and ask.

## A band's light on the closed eyes

11 December 2026

**Decided.** A cue of light from a band that has one shines on the closed eyes for five seconds, coming on
and going out over a third of a second; a cue given while it is still on keeps it on. The engine holds this
in the body's record of each moment, as it holds a mask, so the scene draws what the engine says and
nothing else.

- **In the scene** the frontal band's box has two small windows on its lower edge. While the light is on
  they glow in the cue colour, and a beam from each lights the eye under it: the lid, the brow over it and
  the side of the nose, falling off as a lamp a few centimetres away does. It is light, not a glow drawn on
  the skin. The beams are in the bedroom from the start and out until a cue, so nothing is built in the
  middle of a night.
- **A band with no light shows none.** A light given while one band is worn stays in the night if the band
  is changed, as every event does; the scene shows it only from a band that has the windows.
- **How long the light shines is this project's own.** It is a setting of a real band, and a few seconds
  is taken here.

**Also considered.** One beam from the middle of the box: to reach both eyes it had to spread so wide
that it lit the cheeks, the chin and the neck. A tint on the lids alone: it reads as a glow, which the
scene does not use for light.

## Three lessons on dreams, two of them in a night of their own

11 December 2026

**Decided.** The lessons have a third part, Dreams:

- **Where dreams are.** A dream that could be told, in REM sleep, and the same moment through the forehead
  band, which cannot tell; one in settled sleep; and a moment with nothing at all, in deep sleep where the
  night has a long enough one, else in settled sleep. Each is found where the engine put it, as every step is.
- **A lucid signal.** The second a dream turns lucid, the signal of the eyes a few seconds later, the same
  signal through the forehead band, and the darting of REM sleep that goes on after it, which a signal is
  told from.
- **A cue in the night.** The same soft sound every eight minutes, at 40 dB as a cue of sound from the Dreams
  sheet is: one in deep sleep that stirs nothing, one answered with a K-complex, one that rouses, and one in
  REM sleep that the dream takes in, which nothing in the traces shows.

What follows from it:

- **A lesson whose thing no ordinary night holds is taken in a night of its own, at once.** No ordinary night
  has a lucid signal, since no one asked the sleeper for one, or a sound every few minutes. The lesson on the
  signal is taken in the first sleeper's ordinary night with the sleeper asked to signal and readier to dream
  lucidly (0.3: a lucid dream on about one night in three, near the quarter of sessions of the study the
  signal is held to); the lesson on a cue, in the same night with the sounds. It is so from the list as from a
  link: the visitor's own night is not offered first, because it cannot hold what the lesson shows.
- **A lesson's own night takes nothing of the visitor's but the band and how it is worn.** Before, a schedule
  of calls, a lucid signal or clicks set on the visitor's night came into it.
- **The night says whether a dream holds a cue,** at each moment, as it says whether it is lucid, so that a
  lesson can find the one a sound came into.
- **The sounds and the readiness were chosen so that the night holds every step with room to spare:** five
  K-complexes, a dozen sounds in deep sleep that stir nothing, and four taken into dreams of REM sleep. A test
  holds each lesson's own night to have all it shows, so a change to the engine that takes a step away is
  caught there.

**Also considered.** Sending the visitor to ask for the signal, or to give cues, and come back: the lesson
would wait on an hour of the night. Sounds in REM sleep only, as the lesson's subject is: the same sound met
differently by each stage is the half of the lesson that the traces can show. A sleeper of the cast who
dreams lucidly: none does more than now and then, and one sleeper for the lessons keeps their nights alike.

**How it is held.** Tests: every lesson taken over the visitor's night lands as before, the one on where
dreams are among them; each of the two with a night of their own lands on it, and an ordinary night has no
signal; the lessons' own nights hold nothing of the visitor's but the band; the dream steps are at moments
the engine put a dream in, or none; the signal's step opens on the signal; the sound the dream took in is in
REM sleep and marked so by the night. The end-to-end run lists three parts and seventeen lessons, and opens
each, the two in nights of their own, at its first step with nothing lacking.

## Five lessons on the signals

11 December 2026

**Decided.** The lessons have a part between the night and the lens, The signals, each over the visitor's own
night, with the sleep laboratory's rows beside the band's:

- **What a channel is.** A fast spindle in C4-M1, for the two electrodes a row is the difference between; the
  largest slow wave of the first deep sleep, in microvolts from trough to peak; a K-complex that came by itself,
  for negative drawn up.
- **The eyes.** A glance made awake, the two eye rows swinging opposite ways; a blink; the slow roll of the
  eyes as sleep comes; a dart of REM sleep.
- **The chin.** Its tone awake, in settled sleep, and in REM sleep three pages long or more, read from the
  night's own account of the chin second by second; and an arousal, in REM sleep where the night has one.
- **The heart.** A beat, on a page of ten seconds; the rate in the first deep sleep against lights out; the
  quickest and slowest beat of a minute of REM sleep; the rate before and with an arousal. The laboratory is
  set for its steps, as no band has an ECG.
- **The body.** How the sleeper lies at lights out, from the laboratory's Position row; a turn, the rows on
  the head swinging as the electrodes are knocked; a later turn onto the back, where the throat closes more
  easily, where the night has one; a leg, where the night has one. An ordinary night has no shift of the body
  that is not a turn: the engine's sleepers turn when they move.

What follows from it: the kinds of eye movement the lessons look for are named once, with the helpers that
find moments, and the roll of sleep onset is among them.

**Also considered.** A lesson on each of the laboratory's rows: the breathing rows belong with breathing, in
the part on conditions, where an apnoea shows what they are for. Numbers of an average night in the captions:
a caption holds no number, and the numbers under it are this night's.

**How it is held.** The tests that hold every lesson over the visitor's night hold these: each lands on all
eight of the first sleeper's test nights and on every sleeper's, with three to eight steps in the order they
come, captions without a number, and two questions answered from the night. The end-to-end run lists the part
and opens each lesson at its first step.

## Eighteen lessons on breathing, conditions and things taken

11 December 2026

**Decided.** The lessons have a part between the lens and dreams, Breathing, conditions and substances:
breathing, on a night of moderate obstructive sleep apnea, with the laboratory; one lesson for each of the
other ten conditions; one for each of the seven things that can be taken. Each is taken in a night of its own:
the first sleeper's ordinary night with that condition or that thing, and nothing else, so that what it
shows is there. Both kinds of sleep apnea are set to moderate, which shows their sign plainly; every other
condition to severe (leg movements set to moderate came to 13 an hour in this night, under the 15 that is
taken as significant).

- **Its first step is lights out,** with what the night was given in the Night sheet's own words, how severe
  or how much and when, and, wherever a condition is named, the line that this is no diagnosis.
- **Each lands on the sign its condition or substance is known by,** as the conditions suite measures it:
  belts that lie still in a central apnoea and the next one a minute or two on; sleep that takes long to come
  and does not hold; REM sleep within a quarter of an hour of sleep and a night broken all through; a chin
  that keeps its tone in REM sleep (twice its slack level for three seconds, the suite's own test), a limb
  that jerks and words; leg movements in series, one with an arousal; grinding with its arousal, and the same
  moment through the forehead band; the body roused out of deep sleep while the head goes on in slow waves,
  with the heart; an awakening out of REM sleep with the heart racing; REM sleep early, and the waking of the
  last two hours; after a journey east, waking in the body's evening and little REM sleep, which the body
  clock gives most of in its early morning; sleep slow and light after coffee; fast and deep after drinks,
  and restless once the body has cleared them, at the hour the engine's own rate of clearing gives; spindles
  and sleep that holds on a sleeping pill; darting eyes in settled sleep, legs in series and late REM on an
  antidepressant; melatonin's few minutes, and the waking it does not prevent; REM sleep back early after a
  habit is stopped.
- **Cannabis is the lesson on what one night cannot show.** What it does to sleep, in the sources as in the
  engine (sleep a little sooner, REM periods a little shorter), is smaller than one night differs from the
  next: in the first sleeper's night it came with more REM sleep than without. The lesson says so, gives this
  night's numbers, and asks the visitor to count, in Side by side over other nights, how often there is less.
- **The sleeping pill and melatonin are taken by a sleeper with moderate insomnia,** as the sources measure
  what they do.
- **What a single night cannot show, it does not say it shows.** A caption says what a condition or a
  substance does; the numbers under it are this night's; the comparison with the same night given nothing is
  the thing to try, in Side by side.

**Also considered.** Lessons over the visitor's own night where it has the condition: a lesson would wait on
what the visitor set, and most nights have none. A comparison inside the lesson, with the same night given
nothing: the lesson would need a second night made beside it, and Side by side already does that. Another
night number for a lesson whose sign the first night shows weakly: every lesson keeps the same night, the
first sleeper's, and says what its night does not show. Jet lag landing on the first half of the night
against the second: in this night the two came out within a minute of each other, though the suite finds the
first half the more broken over a hundred nights.

**How it is held.** Tests: every condition and every thing that can be taken has its lesson, in the first
sleeper's night with that and nothing else (insomnia under what is taken for it); each lesson's night holds
all it shows; its first step is lights out, and says it is no diagnosis wherever a condition is named. The
end-to-end run lists the part with its eighteen lessons and opens each at its first step, with nothing
lacking.

## Five lessons on how sleep is switched

11 December 2026

**Decided.** The lessons have a part on the five groups of the Neurons board, How sleep is switched, one
lesson for each group, each in a night of its own: the first sleeper's ordinary night with that group turned
down or up and nothing else. Its first step says where the group stands and that the board is a teaching
model, in the board's own words.

- **Orexin, none of it:** REM sleep within minutes of sleep, and a night broken all through. The switch
  between wake, sleep and REM sleep is loose; most people with narcolepsy have lost the cells that make it.
- **Wake tone, twice as much:** sleep slow to come, a quicker heart in deep sleep, a broken night. The groups
  of wake tone and the preoptic group quiet each other, so that the switch tips one way and stays.
- **The preoptic group, none of it:** sleep still comes, and does not hold; about half of it is lost, as in
  animals whose preoptic group was lost.
- **Adenosine, twice as much:** sleep at once, and deep sleep in plenty, as after a day twice as long.
- **The clock, its swing twice as wide:** still awake halfway to sleep, and sleep when the pressure of the
  hours awake outweighs the push of the clock: the two-process model.

Each was set where its sign shows plainly in the first sleeper's night. The clock is turned up, not off: a
night without it differs from an ordinary one by little more than one night differs from the next, and what
it shows best, a journey that costs nothing, is the thing to try. The clock also lengthens REM sleep toward
morning here, and its lesson does not land on that: in the first sleeper's night the longest stretch of REM
sleep toward morning was longer with no clock than with the clock doubled, so one night cannot show it.

**Also considered.** The presets of the Neurons board as they are: coffee is already a lesson of its own, and
a night without the clock shows little in one night. Saying how the groups are made of cells: the lessons
speak of groups and what they do, as the board does, and name no single cell.

**How it is held.** Tests: every group has its lesson, in the first sleeper's night with that group alone
turned down or up; each lesson's night holds all it shows; its first step names the group, where it stands,
and the teaching model. The end-to-end run lists the part and opens each lesson at its first step.

## Scoring a night by hand

11 December 2026

**Decided.** A night can be scored by hand from the Score sheet in the dock: an hour of it from the page on show
(or the last hour, where less than an hour is left), one page of 30 seconds at a time, with the five buttons of
the bar that takes the transport's place. Choosing a stage says it of the page and goes on to the next. The focus
is put on the bar as scoring begins, and while it is there W, 1, 2, 3 and R say a stage, H gives a hint, Z takes
back the last stage said and G grades; anywhere else on the page they do so where single keys are turned on.

While a stretch is scored nothing on the page says what the engine scored: the line over the traces gives the
page's number and asks for its stage, the marks of what happened are hidden, the bar's ribbon shows only what has
been said, the look inside the head is held, and nothing can be done to the night. The laboratory's rows are on
show beside any band, since the rules score a page on them. The sheets that set up the night, and the lessons,
wait until scoring stops.

Grading compares what was said with the stages the engine's own rules gave the same pages: the share that agrees,
Cohen's kappa in the words it is commonly read in (Landis and Koch, 1977), a table of what was said for what, and
each page scored otherwise, with the rule that scored it and a press that goes back to it. Once graded, each page
says what it was given and what the engine scored, and the marks can be shown again.

A hint comes a step at a time: a question to ask of the page, where to look, then part of the reason. Each of the
engine's rules has its three, and none names a stage: the answer is given by the grade, never by a hint. What has
been scored of a night is kept in the browser under a name made from the model's version and all that makes the
night, so that a stretch left half done is there to go on with and is never graded against another night; so are
the last twenty grades, listed in the Score sheet. Clearing the saved data in Settings clears both.

The traces ask the engine for one page at a time, and pages turned past while an answer is on its way are never
asked for: a scorer who presses keys quickly is not kept waiting behind pages already left.

**Also considered.** Scoring the device's own channels: a forehead band has no chin and no back of the head, which
the rules read, and the engine's stages come from the laboratory's view. Giving the answer as the last step of a
hint: a learner who has the answer a press away stops looking. A group of stage buttons whose arrows choose:
choosing a stage moves to the next page, so the arrows only move between the five, as they do wherever a choice
moves the visitor on. Stopping the making of a page in the engine once it is no longer wanted: a page is made in
one go, with no point at which to stop.

**How it is held.** Unit tests: a scorer who agrees on every page gets a kappa of 1 and misses nothing; one who
picks at random gets a kappa near 0; one who says the same stage of every page gets 0 however often it is right;
every page missed carries the rule the engine applied to it; every rule has three hint steps and no step of any
names a stage; what is kept reads back as it was, and nothing else. End to end, an hour of a night is scored with
the keyboard alone, with no stage and no mark on the page, half of it before the page is loaded again; it is
graded, a page missed is gone back to, and the stretch scored again as the engine scored it agrees on every page.
The accessibility checker reads the Score sheet, a night being scored with a hint, and the grade.

## A lesson that ends in scoring

11 December 2026.

**Decided.** Lesson 26, the one lesson in a seventh part, "Score it yourself", is taken over the night on show. It shows twelve pages, six minutes, from four pages before sleep begins: some wake, its end and some sleep. It points at where a scorer looks, and its end offers "Score these 12 pages" as the main action, with Finish as the other way out. Scoring them leaves the lesson, which counts as taken, and begins scoring those twelve pages, as the Score sheet does. The grade that follows shows each page scored otherwise, with the rule that scored it and the way back to it: the learn notes' "the pages that were missed shown again".

**Why these twelve pages.** Sleep onset is where a first scorer is most often wrong: the page where alpha gives way to slower waves, a slow roll of the eyes, and soon a vertex wave or a first spindle. Four pages before the first page of sleep put that change in the middle of what is scored. Where a night begins with sleep, or ends too soon, the pages are moved to fit inside it.

**The lesson's questions.** They ask about what holds on any night, not about the twelve pages: a page that is 18 seconds of alpha is wake, and what kappa says that the share agreeing does not. Asking about the pages themselves would give their stages away before they are scored.

**Also considered.**

- A lesson with a night of its own. Any night has a sleep onset, and scoring the visitor's own night keeps what is scored theirs.
- Grading inside the lesson. Score already grades, keeps a stretch half done, and lists past grades; a second way of doing it would differ in small ways.

**How it is held.** A unit test finds the twelve pages on two nights and checks that wake and sleep are both among them. The end-to-end run takes the lesson, scores the twelve pages as wake, grades them, and goes to a page scored otherwise.

## The mystery sleeper

11 December 2026.

**Decided.** The Score sheet introduces a mystery sleeper: someone whose night in the sleep laboratory is shown with its stages, its event marks and its condition out of sight. The visitor scores as much of the night as they like, then grades it. Grading first asks what the sleeper has, from the eleven conditions the engine models. Once that is said, the sheet tells what they have and how severe it is set. It says what else their account of their nights fits, and lists the moments of the night that show the condition, each with a way to go to it. Then it grades the stages scored. The line that the app is a simulator and not a diagnostic tool stands wherever a condition is named: the naming, the debrief, and the list of mysteries named.

**The cases.** There are forty-four: four for each condition, spread over the six sleepers, half moderate and half severe. Each is the first night, counting on from a number, that holds every moment the condition's lesson cannot do without. A test makes all forty-four nights again and finds those moments in each. The moments the lesson shows through another band are left out of the debrief, which keeps to what the laboratory hears.

**What they say.** Each condition has a short account, in the sleeper's words or those of whoever shares the room. It fits that condition and one or two more: tired however long the night, a restless bed, waking at four. The night is what tells them apart. A test checks that no account holds a condition's name or the words it goes by, from a list kept with the conditions. A later writer of case histories is to be checked against the same list.

**Their night, and the visitor's.** While the mystery is unnamed, the sleeper's night is on show in place of the visitor's own. The visitor's night is what is kept for the next visit, and no link to the mystery's night is offered, since a link carries its condition. The setup sheets are held, as they are while any night is scored. Once the condition is named, the mystery's night becomes the visitor's own, as it stands. One left unnamed is kept in this browser, with its pages scored, and the Score sheet offers to go on with it. The next mystery is one not yet named, of a condition met least often so far, chosen at random among those.

**The whole night.** A mystery is scored over the whole night, from lights out to the alarm, rather than over an hour. The moments that show a condition fall anywhere: a sleep-onset REM period within minutes of sleep, an awakening out of REM sleep near dawn, too little REM sleep after a journey east. No single hour holds them all. The visitor is not asked to score every page: the grade covers the pages scored, and a mystery can be named with none.

**Also considered.**

- An hour around the moments that show the condition. It hides what an hour cannot hold, and tells the visitor where to look.
- The naming apart from the grade, in the Score sheet. Asking at the grade keeps one way to finish, and the stages are not shown before the condition is named, since they show some conditions plainly.
- A diagnosis-like report: an apnoea index, a limb movement index. It belongs with the event marking that scoring does not yet have.

**How it is held.** Unit tests cover the cases, their nights, the accounts, and the order mysteries are met in. The end-to-end run meets a mystery and finds nothing on the page that names a condition. It scores pages, reloads, and goes on with the same mystery. It names the condition wrongly on purpose, checks what it is told, goes to a moment that shows it, and finds the mystery listed. The accessibility run checks the mystery's card, the naming and the debrief at three window sizes, in both looks.

## A kit for someone who scores sleep

11 December 2026.

**Decided.** `npm run kit -- --out <folder>` writes a folder that someone who scores sleep can open without the app, in the tools they already use:

- Three whole nights of the laboratory's nineteen channels, as EDF+. An ordinary night of a young sleeper, a night of severe obstructive sleep apnea, and a night of moderate periodic limb movements in an older sleeper.
- A printable page of forty epochs from those nights, to score blind.
- The answers, in a folder of their own.
- A page that says what is where.

The nights' files note only the lights going off and on. A recording made with `blind` leaves out all that a scorer would write: stages, arousals, positions and sounds. Its samples are byte for byte those of the scored recording.

**The answers.** For each night there are four files:

- the stage of every epoch, with the rule that decided it;
- what a scorer would write beside the traces, as the scored recording carries it;
- the night's whole truth, as the night command writes it;
- who slept and what they had, kept in one table for the three nights.

For the blind set there is each epoch's stage and rule, and where in which night it comes from. The answers are tables (CSV), which any spreadsheet or script reads. Every file that names a condition is in the answers, and the instructions and the printed page say the signals are simulated and that the kit is not a diagnostic tool.

**The blind set.** It holds forty epochs: eight of each stage, spread evenly over the three nights, in an order taken from a hash of where each comes from, so that neither the stage nor the night can be read from where an epoch stands. Every one was scored by a rule a scorer can apply to that epoch alone. An epoch scored by what came before it (N2 or REM that continues, the epochs after an arousal) cannot be scored as the rules score it on a page of its own. The first and last two epochs of a night are never taken.

**The page.** Each epoch is drawn as SVG on a page of its own: F4-M1, C4-M1, O2-M1, E1-M2, E2-M2 and the chin, as they were recorded, through the filters each header names. A line marks each second, with a stronger one every five, negative is drawn up, and a scale bar stands beside each channel. A large wave runs into the rows beside it, as slow waves do on any screen that is scored from, and is cut only past the height of a row: cut at two-thirds of a row, the slow waves of a young sleeper's N3 lost their peaks. EEG and EOG are drawn at 2 µV for each unit of the drawing, about 7 µV a millimetre printed landscape on A4, and the chin at twice that gain. For each column of the drawing the lowest and highest samples are kept, in the order they came. That keeps a spindle and a K-complex at printed size and keeps the file near 5 MB. The page has no script. A last page holds a score sheet.

**How it is held.** Unit tests cover:

- the choice of epochs, by stage, rule, night and order;
- the tables and the drawing, and that the drawing holds no stage;
- the instructions;
- that a blind recording notes only the lights and records the same samples.

A check in `tools/validate/checks/kit/` reads every night of a kit with MNE-Python. It finds the nineteen channels and nothing scored, reads samples, and checks the answers against the nights.

**Also considered.**

- PDF for the blind set. It would need a library or a browser to write it; a page printed from any browser does the same.
- The answers as EDF+ annotation files. Fewer tools read those than read a table.
- More nights. Each is about 190 MB; three are enough to stage from and keep the kit near 600 MB.
- The nights' own scored recordings in the answers. They would double the kit's size for what the tables already hold.

## Marking events while scoring

11 December 2026.

**Decided.** While a night is scored by hand, four kinds of event can be marked: arousals, apneas, hypopneas and leg movements. These are the events a scorer marks on a clinical record. Spindles and K-complexes are not among them: they decide a stage but are not counted as events.

**How a mark is made.**

- Drag across the traces of the page on show. The drag opens a small form that offers the seconds it began and ended at. Choose the kind there, then mark it.
- The bar's own button, or the E key, opens the same form for the middle of the page. From there the seconds are typed and the kind is chosen with the arrow keys. That is the way for the keyboard and for one press at a time. A drag is never the only way.

M was already the key that shows and hides the engine's marks, so marking took E, for event.

**How marks are shown and kept.**

- A mark is drawn over the traces as a pale band with its name on it. It is a neutral fill, because the one accent colour is kept for the main action.
- Z takes back the last mark as it takes back the last stage. The form lists the marks on the page, each to be taken off.
- Marks are kept in the browser with the stretch's stages.

**How marks are graded.** Marks are graded with the stages, against the events the engine counts on the pages that were scored:

- arousals the scoring rules score;
- breathing that stopped or grew shallow, where a scorer would count it;
- leg movements.

An event is found when a mark of its kind lies over any part of it. A mark that lies over none is extra. Two marks over one event, one on each side of a page's edge, find it once. The Graded sheet gives, for each kind, how many the engine counts, how many were found, and how many marks lie where it counts none. Each event missed is listed with a way back to its page.

For this, the engine says of each arousal whether its rules count it. An arousal shorter than three seconds, or one that comes too soon after wake, is not marked by a scorer. Grading against every arousal the engine made would count those as missed.

**Also considered.**

- Requiring a mark to cover most of an event. This is fairer for long apneas, but it asks for a precision the page's thirty seconds do not give: an apnea often runs over the page's edge.
- Grading against every page of the stretch. Events on pages never looked at would count as missed.
- Spindles and K-complexes as marks. They would be graded against what the engine made, which is more than a scorer can see. The stage already grades them.

## Real or Remulator

11 December 2026.

**Decided.** Real or Remulator is a page of its own, at `/real/`, reached from the Score sheet. It shows two pages of 30
seconds, scored as one stage, one above the other. One was recorded from a sleeper in a sleep laboratory. The engine made
the other. The visitor says which is real, and is then told: which one was, and each page's stage. Each pair chosen is
counted in the browser, in all and by stage. Once there are ten pairs, the count is weighed against a coin, by a
binomial test at 5 % in each direction. The real page chosen more often than a coin would says that something gives the
engine away. Chosen less often, it says that the engine's page looked the more real.

**The real pages.** They are twenty pages of one night of the Bitbrain Open Access Sleep dataset (OpenNeuro ds005555,
version 1.1.3). That dataset is CC0, and its credit is given on the page.

- The night is sub-103: a woman of 25, with all five stages and both eyes recorded. It is the night already used to draw the
  reference's traces.
- Four pages of each stage, as the dataset's scorers scored them, were picked at random with a fixed seed. They were picked
  among the pages in which none of the six channels is flat or at the limits of its range: the reference's own rule. A
  page with movement or sweat in it is kept, since a scorer sees those too.
- The six channels are F4, C4, O2 and the two eyes, each against the left mastoid, and the chin: the montage a scorer
  stages from, as this laboratory recorded it.
- Each channel is taken through the filters of the engine's copy of that laboratory, as the engine works them out, run
  from the start of the night. That is a high-pass at 0.15 Hz on the head, and on the chin a high-pass at 10 Hz and a
  mains notch.
- The recording keeps each electrode's standing offset: O2 sits about 170 µV off zero, and the left eye about 530 µV.
  Drawn as recorded, those rows would leave their places on the page and give the real page away at a glance.

The pages ship with the site as 16-bit samples of a tenth of a microvolt: 1.8 MB, fetched only by this page. The tool
that cut them, `tools/validate/reference/excerpts.py`, fetches the night, checks its licence, and deletes the recording
once the pages are written.

**The engine's pages.** They come from a night made in the browser when the page opens: Maya, 24, the sleeper of the real
one's age and sex, in an ordinary night in a quiet, dark room, through the engine's copy of the same laboratory. Each
pair takes a page of the real page's stage from that night, never its first or last, and none twice while others are
left. The real pages come in an order of their own, each once before any comes again. Which of the two is shown first is
drawn for each pair. Both are drawn as the Studio draws a page: the same rows, scales and grid, with the seconds from the
page's start along its foot. A time of night along the foot would tell the two apart.

Once the page is open it needs no network: the real pages come in one file, and the engine runs in the page.

The page's scripts weigh 142 kB gzipped when it opens, against a budget of 150 kB; the engine's worker, 92 kB, comes
after. Most of the weight is React and the part of the engine the page shares with the Studio: the catalogue of
devices, the cast of sleepers, and how a band is worn, from which the page builds its night and names its rows.

**Also considered.**

- Pages made ahead of time and shipped beside the real ones. They would stop being the engine's as soon as the engine
  changed.
- Both pages through a scorer's display filters (0.3 to 35 Hz on the head). Run over 30 seconds from rest, those filters
  leave a swing at each page's start unless seconds before it are kept as well. The engine's laboratory filters are
  what the Studio shows.
- The two pages side by side. Each would get half the width, and the seconds a scorer reads would be cramped.
- Asking the engine's worker for the rows and the sleeper, so that the page carried none of the engine: about 65 kB
  less at first, for a second way of naming a device and a sleeper.
- More nights of the dataset, or more pages of this one. Twenty pages are enough to begin with, and each night downloaded
  is a recording of about 200 MB.

## The second grey

12 December 2026.

**Decided.** The second grey of the text is #9e9ea0, a hair lighter than the #9a9a9c of the Night palette it comes
from. It is the colour of a choice not taken in a row of choices, which stands on a track: white at 10 % over a sheet.
A browser lays that ground down in whole steps, as #333335, and #9a9a9c on it is 4.49 to 1, just short of the 4.5 to 1
that text holds everywhere in the Studio. #9e9ea0 is 4.71 to 1 there. A test works every text colour out on that ground
in whole steps, as a browser does, and another holds the first page's copy of the colours to the Studio's.

**Also considered.**

- The opaque tab colour under a choice not taken. On glass it would lie flat, where the track lets the glass through.
- The softer white for a choice not taken. It would stand too close to the chosen one, which is white on a lighter
  pill.
- Leaving the grey as it was. Short is short, if only by a hundredth, and the accessibility checker measured it so.

## The Copilot's models, costs, keys and clients

12 December 2026.

**Decided.** The Copilot is built from the parts that have no screen of their own first: the models and what they cost, the cap on a visit, the keys, the loop of a conversation, the check on numbers, and the clients for the three ways to a model. Nothing in the site uses them yet.

- **Models.** Claude Sonnet 5.5 does the Copilot's own work, and Claude Haiku 5.5 the small jobs: an explanation of what is on screen, a dream told, a question about it. Claude Opus 5.5 and Claude Fable 5.2 may be chosen in Sonnet's place, each with a line beside it on what it costs; Fable's also says that Anthropic serves it only to an organization that keeps conversations for 30 days. Each model works at one effort for a whole visit (Sonnet, Opus and Fable at medium, Haiku at low), because a change of effort empties the provider's cache. The ids, prices and notes are in one file, with the day they were read from the providers' pages.
- **Cost.** A call's cost is worked out from the tokens the provider counted and the prices in that file; where the provider says what it charged (OpenRouter does), that is the figure; a model on the visitor's own computer is counted in tokens only. Before a call is sent, the most it could cost is worked out: the whole prompt written to the cache for an hour, the dearest way a prompt is charged, and the whole allowance of output written. A call that could carry the visit past its cap is not sent, so a visit can never pass its cap, and nothing has to be watched while an answer streams. The cap starts at one US dollar.
- **Keys.** A key is held in memory, in one module, for the visit. It is kept in the browser only if the visitor asks, and then only locked under their passphrase: PBKDF2 with SHA-256 at 600,000 rounds and a random salt, then AES-256-GCM. Each provider's key is its own locked record. Forgetting one key never needs the passphrase, and a key used for one visit only takes the place of a kept one, so an old key never comes back. One passphrase opens every record it locked.
- **The conversation.** Its loop is written out by hand, not left to a provider's library, because a change to the night is a proposal and waits on the visitor: while they read, no request is open and nothing is spent. A provider's trouble is tried once more, and only before anything of an answer has come. One thing the visitor says may set going six calls to a model and eight to tools; a tool whose input is refused twice ends the turn.
- **Numbers.** Every number in an answer must be one the simulator sent, in a form the app itself would write it. A dream is read instead for what would pass it off as a measurement (a clock time, a stage, a quantity of the body), and a block of code may also use the few numbers any program does. "One" and "two" are not read as numbers: they are as often a manner of speaking as a figure.
- **Clients.** Claude is reached straight from the browser through Anthropic's own library for TypeScript, told it runs in a browser so that it sends the header Anthropic requires. When a model has thought before asking for a tool, its reply goes back to it as it came, thinking included, as the provider requires. OpenRouter and a server on the visitor's own computer are reached through a small client of the chat format. No request carries the fields current models refuse (sampling settings, a forced tool, a setting for thinking), and none carries a name for the visitor. Requests to OpenRouter carry none of its headers that name an app: those create a listing of the app on OpenRouter, public unless asked otherwise.

**Also considered.**

- One locked record for all the keys under one passphrase. Changing or forgetting one key would then need the passphrase, or lose the others.
- Watching the tokens of an answer as it streams, against the cap. A model's thinking is counted but not shown as it streams, so the watch would miss part of what is spent; the ceiling on what a call may write bounds it instead.
- A small client of the simulator's own for Anthropic, as for the chat format. Lighter, but the provider's library carries the browser's header, the stream and its failures, and keeps up with new versions of the API. It weighs about 95 kB compressed in a browser build, and will be loaded only when Claude is first called.

**How it is held.** Unit tests, none of which calls a model: each price card, both of Haiku's, cache writes and reads, a cost the provider reports, and the cap; a key locked and opened, a wrong passphrase, a record changed since it was locked, and nothing of a key in storage; a scripted conversation in order, stopped, held to its limits, waiting on a proposal, trying again, and kept from passing its cap; a table of answers against what was sent, code, dreams, and the gate that lets an answer through a sentence at a time; and both clients against a stand-in server on this computer, for the shape of every request, the browser's header, the cache, thinking given back, every failure put into words, a server that cannot be reached, and a check of a key that costs nothing.

## What the Copilot may do in the simulator

12 December 2026.

**Decided.** The Copilot works the simulator through tools, and through nothing else. Each tool reads the night as the interface does and answers with the interface's own numbers.

- **Reading the night.** `get_overview` gives the night in numbers. `find_events` searches its events by kind and time, with a count beside every list. `get_window` gives a stretch: in detail up to five minutes, and up to two hours a page at a time in short. `compare_devices` measures two devices over the same stretch: for each channel on the head, how large its signal is and how its power is shared among the bands a scorer reads. `dream_report_facts` gives what was decided of a dream. `grading_summary` gives Score's own grade, which the Copilot explains and never makes.
- **Moving where the night is looked at.** `jump_to` moves the playhead and `set_speed` changes the speed of play. Each is refused, with the reason, where the visitor could not do it either: in the fitting room, or while a stretch is scored by hand.
- **Changing the night.** `propose_changes`, `add_event` and `branch_night` change nothing themselves. Each makes a proposal the visitor decides on (see "A change the Copilot proposes").

A tool's input has every field required and every object closed, as a provider's strict mode asks, and carries no numeric limit. The limits are checked in the tool. A refusal names the field and what it may be, so the model can put its input right.

**Also considered.**

- Sending the signal itself, sample by sample. A page of one channel is thousands of numbers, and a model asked to read them would guess. The app measures, and the model is sent the measures.
- Letting the model change the night directly. The night is the visitor's: a change waits for them.

**How it is held.** Unit tests on a whole night: each tool's answer, its count, its refusals, and the playhead and speed held where the visitor could not move them. The end-to-end run asks a stand-in model to go somewhere, and checks that the playhead is where it said.

## A change the Copilot proposes

12 December 2026.

**Decided.** A change to the night is a card in the conversation. It shows each setting before and after, or the event and its moment. It has two buttons, Accept and Not now, and nothing changes until one is pressed.

- Everything on the card is drawn from the setups before and after, by the app. None of it is the model's own words, so a card cannot say one thing and do another.
- A value is checked against the same limits as the sheet's own control before the card is made. A value out of range is refused to the model, never shown to the visitor.
- While a card waits, no request is open and nothing is spent. Nothing more can be asked until it is answered.
- If the night was changed by hand while the card waited, the change is not made. The card says so, and the model is told.
- `branch_night` puts a what-if night beside the night on show, first among the nights to compare with. It is named by the app from what it changes.

**Also considered.**

- Making the change at once, with an undo. A change of the night starts it again from its first page, and the visitor would lose their place before deciding.
- Several cards at once. One at a time keeps each decision plain.

**How it is held.** Unit tests: a card from the night as it is, a refusal while the visitor scores, too many changes, a value out of range, a change made, a what-if beside, and nothing done where the night changed by hand. The end-to-end run accepts a stand-in's change and checks the night was changed only then.

## One table of what each setting may be

12 December 2026.

**Decided.** The range of each number and the choices of each choice the visitor can change are written once, in `app/src/session/settings.ts`. The sheets' controls read it, and so do the Copilot's proposals.

**Why.** A proposal is checked against the same limits as the control the visitor would use. Two copies of the limits would drift, and a proposal could then offer a value the sheet cannot show.

**Also considered.** Reading the limits from the sheets' components. They are known only while a sheet is drawn.

**How it is held.** Unit tests: each setting reads the night's value and is refused that same value back, so no card shows a change that is none. Each number is held to its sheet's range and steps, and the tool's description names every setting and its limits in words.

## The reference the Copilot is given

12 December 2026.

**Decided.** Every conversation begins with the same reference: the app's own words on the stages, the rules that scored each page, each kind of event, each device, and each condition and thing taken. It is built from the same tables the interface shows, in a fixed order. For one build of the site it is the same text, byte for byte, about 18,000 characters.

**Why.** A provider keeps a text that begins every request in its cache, and later calls read it for a tenth of the price. A model that knows the simulator's own rules explains a page by those rules, and not by what it remembers of sleep in general.

**Also considered.**

- A reference written for the Copilot by hand. It would drift from the interface.
- The documents in `docs/science/`. They are written for readers, are several times longer, and every call would pay for them.

**How it is held.** Unit tests: the same bytes each time, every scoring rule, device and condition in it, a length between what a cache keeps and what costs little, and no address of any kind.

## What is sent to a model

12 December 2026.

**Decided.** One module builds every request, and what the visitor is told was sent. A request holds only these:

- the instructions and the reference, the same for every call of a visit;
- each thing the visitor said, with the settings and the facts of the stretch in view as they were when it was said;
- the answers;
- the tools' results.

Nothing of the visitor's own goes but their words: no name and no identifier. A line under the input says what is sent and to whom. Under each answer, "See what was sent" shows the request itself, not a description of it.

**Also considered.**

- Sending the whole night at the start. It is large, every call would pay for it, and most questions are about the stretch in view.
- Summing up a long conversation to shorten it. The visitor could no longer see what was sent.

**How it is held.** Unit tests: the order of the parts, the settings a line each, the facts in view, only the reference marked for the cache, and "See what was sent" drawn from the request. The end-to-end run reads it in the panel.

## The Copilot while a night is scored

12 December 2026.

**Decided.** While a stretch is scored by hand, the Copilot gives hints and never the answers.

- The tools read the night only through a view with what is still to be found taken out. While a page is unscored, its stage and its events are not in that view: a spindle or a sawtooth wave says the stage as plainly as its name. While a mystery sleeper's condition is unnamed, the conditions and what was taken are not in it either.
- An answer is read before it is shown. If it names a stage or a mark of a page still to be scored, or a condition while it is unnamed, it is set aside. The app's own hint is shown in its place, which asks rather than tells.

**Why.** A model told not to give an answer can be talked round. What it was never sent, it cannot give.

**Also considered.** Turning the Copilot off while scoring. That would lose the explanations that help a learner most.

**How it is held.** Unit tests: a stage named in any of its forms, a mark on the page found and one that is not let by, every built-in hint let through, and every condition's names found. The session's own test sets aside an answer that gives a page away.

## The Copilot's panel

12 December 2026.

**Decided.** The Copilot is a panel beside the night, not a sheet over it. Its answers are about the traces, so the traces stay in view.

- **Where it opens.** From a button on the top bar, at night and outside a lesson, from "Ask the Copilot" in the search, or from its row in Settings. On a screen 1024 pixels wide or more it stands on the right, and the traces make room for it. Narrower, it covers the lower part of the screen. In a window as narrow as a phone the button is left off the bar, and the search finds it.
- **Setup.** It is set up where it stands: where the model is reached, the key or the server, the model, and the cap on a visit. The first time, it says once what a key adds.
- **The conversation.** Two buttons do the commonest things: explain what is in view, and tell the last dream, which is labelled as an invented story in the sleeper's voice. Enter sends, and Shift and Enter begins a new line. Each answer shows what it cost, and an answer set aside shows the simulator's own words. Closing the panel does not end the conversation: it is there again while the page is open.
- **Keyboard.** Opened, it takes the focus: the field to ask in where it can be typed in, or else the panel itself, so the next Tab is in it. Escape closes it, and the focus goes back to what opened it.
- **Weight.** The panel is fetched when it is first opened, at about 30 kB compressed. Anthropic's library comes only when Anthropic is chosen, at about 95 kB. The first load of the site does not grow.

**Also considered.**

- A sheet, like the others. It would cover the traces an answer is about.
- Setting it up in Settings. A visitor who opened the Copilot would be sent away to give a key, and back.

**How it is held.** The end-to-end run sees the note on what a key adds shown once, sets the panel up with a stand-in on this computer, asks it to go somewhere and to change the night, sees an invented number set aside, reads what was sent, and closes it with Escape. The accessibility run checks the panel as it is before it has a key.

## A model on the visitor's own computer

12 December 2026.

**Decided.** The Copilot can use a model served on the visitor's own computer, in the OpenAI chat form, with no key and nothing spent. Ollama and LM Studio are offered by address. Any address on `http://localhost` or `http://127.0.0.1` may be typed. A check lists the models the server offers, or says in plain words why it could not reach it:

- the server must let the site in: Ollama once `OLLAMA_ORIGINS` names the site, LM Studio once Enable CORS is on;
- a browser that guards such requests, as Chrome does, asks once whether the site may reach apps on the device;
- Safari, like every browser on an iPhone or iPad, does not let a page served over https reach a server on the computer, and says so before anything is tried.

Such a model has no price, so it has no cap: its tokens are counted and shown. A switch says whether it may call tools, for a small model that answers better without them.

**Also considered.** Any address on the local network. The page's policy can allow only an address it names, and a server elsewhere needs a copy of the site built for it.

**How it is held.** Unit tests: the addresses allowed, each browser's note, a check that lists models with a key and without, and every failure's sentence with no status code in it. The end-to-end run uses a stand-in served on this computer.

## Where the page may connect

12 December 2026.

**Decided.** The page's policy lets it connect to itself and to what it holds, as before, and now also to `https://api.anthropic.com`, `https://openrouter.ai`, `http://localhost:*` and `http://127.0.0.1:*`. Nothing else. `[::1]` cannot be named in a policy, so it is not offered.

**Why.** A key in a page is safest where the page can send it to nowhere but its provider. The policy is what holds a script that should not be there to that.

**Also considered.**

- Any address. A key could then be sent anywhere.
- A relay on the site's own host. A server would see every visitor's key, and the site has no server.

**How it is held.** A unit test holds the list, in the header the host sends and in the page itself. The end-to-end run checks that the Copilot reached its stand-in and nothing else.

## Files from the Studio

12 December 2026.

**Decided.** The Files sheet saves the night on show as files another program opens: what one device recorded through
the night, as EDF+ or BDF+ (any of the five devices, the band on show first); the hypnogram and the events as CSV; and
the scenario as JSON. Each is made by an engine of its own, in a Worker of its own, from the same setup. The engine makes
the same night to the last sample from the same setup, so the file is the night on show, and the night on show plays on
while the file is made.

- **The recording** is made a record at a time and kept in pieces of ten minutes of the night, so that the small parts
  are let go as it goes. It says how far it has come, and it can be stopped. It is the engine's own file to the byte, as
  the command line writes it: the end-to-end check saves one from the page and compares it with the engine's, made from
  the same setup in another process, so the night suite's reading of the command line's files with MNE-Python covers it.
- **The tables** are the engine's: the stage of each epoch with its time of day and the rule that decided it, and every
  event but the heartbeats and the breaths, which number tens of thousands in a night and are in the signals. An event's
  numbers are written as `name=value`, by name, and one that stands for something as the engine's word for it: an eye
  movement's kind, an arousal's cause, a position. The kit for scorers already wrote the first table; both now come from
  one module.
- **The scenario** holds the Studio's setup, the configuration the engine makes the night from, the model's version and
  a link to the night. Its form has a version of its own, so that a reader that finds another can stop rather than guess.
- **Sizes.** Eight hours of the laboratory's nineteen channels are about 200 MB as EDF+, and took about a minute to make
  where they were measured; a band of two channels, about 32 MB and eight seconds. The sheet gives the size before
  anything is made.
- **Where it is kept away.** While a mystery sleeper is met, since the scenario would name them; and in a lesson or while
  a night is scored, as the other sheets that set up a night are.

**Also considered.**

- Making the file in the engine that holds the night on show. It answers one question at a time, so the traces would wait
  for the whole file.
- Writing the file straight to disk where the browser can (the File System Access API, in Chrome and Edge): less held at
  once, but a second way to save, for two browsers, with a prompt of its own. The browser keeps a large file's pieces, on
  disk where it needs to.
- The date of the visit in the file's header. A night has a time of day and no date: the engine writes 1 January 2026
  unless told otherwise, as the command line does, and the same date keeps the same night's file the same.

## Words behind a question mark

12 December 2026.

**Decided.** The words under a setting's name stand on one line, or out of sight. Where they fit on one line they are
shown. Where they do not, the line goes and a question mark beside the name holds the words. The same holds for the line
under a sheet's title, and for the longer notes of the Dreams, Neurons, Score, Band and Settings sheets.

- **Shown.** While the pointer rests on the question mark, or the keyboard brings the focus to it. A press keeps the
  words until the mark is pressed again, Escape is pressed, or a press lands anywhere else. Escape puts the words away
  and leaves the sheet open.
- **Heard.** A screen reader hears the words as the question mark's description, without opening anything.
- **Measured where they stand.** Whether words fit is measured as the page is drawn, and again whenever their width
  changes, so a phone has more of them behind question marks than a laptop.
- **In a switch's row.** The whole row is the switch's label, and a button inside a label would become what the label
  names. There the question mark is only to be seen: the words stay in the label for a screen reader, and are shown
  while the switch has the keyboard's focus.
- **Above the sheet.** The words stand in the page's top layer, so a sheet's edge does not cut them off. A sheet still
  opens with the focus on its close button: on the question mark by its title, a sheet opened from the keyboard would
  show its note at once.

What stays in view: wherever a condition is named, the line that says every signal is simulated, for learning and
research, and is not a diagnostic tool or medical advice, now short enough for one line of a sheet on a laptop; the
Neurons sheet's line that calls it a teaching model; the Copilot's note on what each provider keeps of a conversation;
and its warning that a passphrase is never stored, so that a kept key cannot be opened without it. A row can be told to
keep its words in view for such a warning.

**Why.** Two or three lines of grey under every setting made a sheet a wall of words and pushed the settings down. The
words are still one hover or press away, and the lines a visitor must not miss are not hidden.

**Also considered.**

- A question mark for every line, short or long. A line that fits is quicker to read where it stands.
- Shortening every line to fit. Some of them need their words.
- The browser's own tooltip, from a `title`. It shows only to a pointer, after a wait, and the keyboard cannot reach it
  or keep it open.

**How it is held.** The end-to-end run: a line that fits has no question mark; one that does not has a question mark
whose description is its words; a hover shows them, a press keeps them, Escape and a press elsewhere put them away with
the sheet left open; the keyboard shows them; a press on a switch row's question mark leaves the switch as it was; at
390 px a line that fits on a laptop is behind a question mark; a beginner's first view counts no question mark as a
thing to set. The accessibility run checks a sheet with words shown. A unit test holds the line on what the site is to
100 characters.

## A scenario made again from the command line

12 December 2026.

**Decided.** `npm run night -- --scenario <file>` reads a scenario saved from the Studio's Files sheet and makes its night
again: the same night, by the hash of its truth, recorded by the device it was recorded by in the Studio and worn as it
was there. With `--device` another device records it, worn as it was designed to be; with `--device all`, every device.

- **The lens goes in the scenario.** Beside the configuration of the night, a scenario now holds the lens: the device,
  how it was worn and the room. Without it the night would be the same, but a recording made from it would differ from
  the Studio's wherever the band was not worn as designed.
- **What makes a night is not given beside it.** A scenario holds the seed and everything else that makes its night, so
  the command refuses `--seed`, `--sleeper`, `--fit` and the rest beside `--scenario`, and says which were given.
- **What is refused.** A scenario of another form, or made by another model of the engine: either would make another
  night. The command says which, rather than making what it can.
- **Where it is read.** The engine reads a scenario, so the command and any other program read it one way; the Studio
  writes it.

**Also considered.**

- Options beside a scenario that change its night: a sound added, another seed. The file written would no longer be the
  scenario's night, and nothing in it would say so.
- Reading the Studio's setup rather than the configuration. The setup is the Studio's own way of keeping a night, and
  would tie the engine to the Studio's code.

**How it is held.** Unit tests: the engine reads a scenario, and refuses another form, another model, text that is not
JSON and a scenario with no night; the command's arguments, with what is refused beside a scenario; a scenario written
by the Studio and read back makes the same night, by the hash of its truth, through the same lens. The end-to-end run
reads back a scenario saved from the page and makes the night on show again, by hash.

## Notes in the Copilot's panel

12 December 2026.

**Decided.** Set up, the Copilot's panel keeps to a name, a question mark and a control for each row, with a line under
the control only where it must be seen. Each of its longer notes is one line, with the rest behind a question mark at the
line's end.

- **What each provider keeps.** The link to the provider's own page stays in view. What it keeps of a conversation, and
  when that was read, is behind the question mark beside the link. For a server on this computer the line says that
  nothing leaves the machine.
- **A key in a browser.** "Use a key with a spending limit" stays in view. Behind its question mark: anything else running
  in the page or in the browser profile can read a key, and a limit set at the provider caps what it can spend. It is
  not said for a server on this computer, where a key spends nothing.
- **A dearer model.** What it costs beside Claude Sonnet 5.5 stays in view. That Claude Fable 5.2 works only for an
  organization that keeps conversations for 30 days is behind the question mark.
- **The browser and this computer.** That the browser will ask, or that Safari cannot reach the server, stays in view.
  The whole of it is behind the question mark.
- **The first time.** The note on what a key adds is one line, with the list behind its question mark.

The warning that a passphrase is never stored stays in view in full. This changes "Words behind a question mark", which
kept the note on what each provider keeps in view.

**Why.** Set up, the panel had four paragraphs of grey between its controls, and read as crowded. The line kept in view
is the one a visitor must act on or must not miss. The rest is a hover or a press away, and a screen reader hears it as
the question mark's description.

**Also considered.**

- Each note whole behind the question mark beside its row's name, as a setting's own words are. The rule for a key and
  the cost of a dearer model would then be out of sight.
- Each note cut to one line. The reasons and the sources need more than a line.

**How it is held.** The end-to-end run: set up for a provider's key, and again for a server on this computer, no words in
the panel take two lines; the rule for a key is in view, and its reasons are its question mark's description; the first
note's question mark holds what a key adds. The accessibility run checks the panel in both. A unit test holds each
browser's line to 50 characters.

## The live stream, paced by the bridge

12 December 2026.

**Decided.** The Studio streams the night on show, live, to the bridge: one Python file, run with uv on the visitor's
own computer, that republishes the night as Lab Streaming Layer. `npm run stream` does the same from the command line.

- **The bridge keeps the time.** The page says hello with the device's streams and the pairing code. The bridge welcomes
  it, then asks for samples a little at a time, by its own clock, a quarter of a second ahead of it. The page answers
  each ask with binary blocks of 32-bit floats, exactly the samples asked for, and the bridge pushes each sample at its
  own moment on the Lab Streaming Layer clock: the start, and its number over the rate.
- **A cue is played where nothing has been sent.** A sound a program asks for is played at the first whole second of the
  night not yet sent, since the night hears a sound by the second. No sample is ever sent twice, or changed after it was
  sent: what a program reads is one night from end to end, and the same night as `npm run night` makes with that sound.
- **The stream has its own engine.** The page makes the night again in a Worker of its own, from the night on show as it
  was when the stream began. The night on show can change while the stream goes on; each cue is added to it too, for as
  long as it is still the night being streamed.
- **The night on show follows.** It plays from where the stream begins, at its real pace, so what is seen is what is
  being sent.
- **The page opens the socket**, on the press of Connect. Chrome asks the visitor before a site reaches this computer,
  and asks for nothing a Worker opens.

**Also considered.**

- The page pushing samples by its own timers. A hidden tab's timers can be slowed to once a minute; the bridge's clock
  is not.
- Samples as JSON numbers: several times the size, and a float's last bits at the mercy of printing.
- A cue at the moment the bridge has reached. The page has sent a lead ahead of it, and those samples would be changed
  after they were sent.
- The stream drawn from the night on show's own engine. Every change to the night on show would change the stream.
- A lead of a second, or of a tenth. A second makes every cue late by as much; a tenth leaves a busy page no time.

**How it is held.** Unit tests: the protocol's messages and blocks, the streamer against the engine sample by sample,
for every stream of the laboratory and asked for in uneven pieces; a cue played at the first whole second not yet sent,
asked for whole or mid-second; the page's stream with the engine in its thread and a stand-in socket. The bridge test
streams from the command line and reads it with Lab Streaming Layer: the samples are the engine's to the bit before a
cue and after it, and the cue is in the night made again with it. The end-to-end run streams from the built site.

## Stream names

12 December 2026.

**Decided.** The streams are named for Remulator and the device, `Remulator-EEG (forehead-4)`, with the real device's
types, labels, units, rates and format. `--names openmuse` names the forehead band's streams as OpenMuse 0.1.8 names the
real band's, `Muse-EEG (simulated)` with its channels labelled `EEG_TP9` to `EEG_TP10`, for code that finds a stream by
its name. Its motion, light and battery are named the same way: `Muse-ACCGYRO`, `Muse-OPTICS` and `Muse-BATTERY`.

**Why.** A stream named as a maker's own, from the first, could be taken for it. Most code finds a stream by its type,
and needs no option.

**Also considered.** The real device's names from the first; OpenMuse's older `Muse_EEG`. Only facts are taken from
OpenMuse, which has no licence file.

## Safari and the live stream

12 December 2026.

**Decided.** The Live stream says plainly that Safari cannot reach the bridge from the site, and that a copy of the site
served from the same computer can. Nothing more is built for Safari.

**Why.** Safari blocks a request from an https page to the computer it runs on as mixed content, and has no prompt that
would let it through (WebKit bug 171934). A copy served from `localhost` makes no such request.

**Also considered.** The bridge serving a copy of the site itself. It would be one more thing to keep in step with the
site, for one browser.

## What the bridge lets in

12 December 2026.

**Decided.**

- **Where.** The bridge listens on 127.0.0.1 only: 5290 for a page, 5291 for cues. Both can be moved.
- **Who.** A page may connect from this site, from a copy served on the same computer at 5200 or 5201, or from an
  address given with `--origin`, and must give the pairing code the bridge printed. After five wrong codes it makes a
  new one. One stream at a time.
- **Cues.** The command port answers `POST /cue` with JSON alone, and refuses any request that carries a browser's
  `Origin` or `Sec-Fetch-Site` header. A program asks for a cue; a web page cannot. A cue can also be pushed on a Lab
  Streaming Layer marker stream named `Remulator-Cues`.
- **The page's policy** lets it connect to `ws://127.0.0.1` on any port, and nowhere else new: a policy's `http:` source
  does not let a WebSocket through.

**Why.** The origin is what keeps out another site the visitor has open. The code is what keeps out anything else on the
computer that can connect, and makes the visitor say which page is theirs.

**Also considered.**

- Listening on every address. Anything on the network could then stream to it, or ask for cues.
- Cues over the same WebSocket as the stream. A program would have to speak the page's protocol.
- `localhost` in the policy beside `127.0.0.1`. The bridge listens on one address, so the page names one.

**How it is held.** The bridge test refuses a page from another address, a wrong code, a cue with nothing streaming
and a cue from a web page. The end-to-end run sees a wrong code refused, an address where nothing listens, and, with
Chrome told to take a copy of the site for a public one, its refusal said before Connect is pressed and again after.

## A band's other sensors

12 December 2026.

**Decided.** The forehead band's motion, light and battery, the dry headband's accelerometer, and the saline headset's
accelerometer and magnetometer are made from the night, as those devices record them, when a file or a stream asks for
them.

- **Apart from the electrodes.** They draw on random numbers of their own. A recording of a band's electrodes is the
  same, to the bit, with them or without them, and a night that does not ask for them costs nothing more.
- **After the channels.** In a file each sensor is a signal of its own rate, after the channels, so a program that
  finds the channels by their place finds them where they were.
- **BDF+ where a sensor needs more than 16 bits.** The forehead band reads its light in 20 bits, as the real band does,
  and EDF+ holds 16. The command line refuses EDF+ for it, and names the sensor; with `--device all`, each device's file
  is BDF+ where its sensors need it. The Files sheet turns to BDF+ when the sensors are switched on, and switches them
  off if EDF+ is chosen.
- **Always in a stream.** A stream carries them beside the electrodes, as the band's own streams do: one for motion, one
  for the light and one for the battery. With `--names openmuse` they take the names OpenMuse 0.1.8 gives them.
- **The battery once a second.** The real band sends it once in five seconds. A file's record is a second long and
  cannot hold a fifth of a sample, and a stream sends what a file holds.
- **The light gives the night back.** The red and 730 nm pulses are set against the infrared's so that a pulse
  oximeter's usual line, 110 − 25·R, gives back the forehead's oxygen. The slow changes of the blood are put into the
  light by the modified Beer–Lambert law, so the same law reads them out. The forehead's oxygen runs ahead of the
  laboratory's, which is read at a finger.

**Why.** Programs written for the real band use its motion and light as much as its EEG: to find a turn in bed, to read
the pulse, to tell how the band sits. A night that has them is one more thing such a program can be tried on.

**Also considered.**

- Making them from the electrodes' random numbers. Every recording made before would have changed.
- The light in 16 bits, to keep EDF+. The pulse is less than a hundredth of the light, and would be cut into a few
  steps of the converter.
- Records of five seconds, to hold the battery at its own rate. Every signal in the file would change with it.
- The changes of haemoglobin in sleep, in micromoles a litre, from studies of sleepers. No text that could be read gave
  them as numbers, only as figures, so the sizes are stand-ins, and `docs/science/parameters.md` marks them so.
- Keeping the sensors' numbers out of the pages that do not use them, such as Real or Remulator. Each parameter names
  itself as its file is read, as every area's does, so a page that reads the engine carries them all: 6 kB more there,
  at 148.6 kB of its 150. Keeping them out would take a second way of naming parameters, for one area. The sensors' code
  itself stays out of such a page. The next area to add parameters will meet that page's budget, and is the time to
  give such a page a narrower way into the engine.

**How it is held.** Unit tests: gravity in each position; each change of position on the gyroscope, with gravity
somewhere new after it; a dip of the light with each heartbeat; the oxygen read back by the ratio of ratios; the
battery; the files, and the electrodes' signals the same with the sensors and without. The `sensors` validation suite
reads a night of a sleeper with sleep apnea back from its file, as a program for the real band would. The pulse rate is
read from the light against the heartbeats, within 3 beats a minute. The changes of position are read from the motion,
95 % of them at least. The falls in oxygen of 3 points or more are read from the
light as a pulse oximeter reads them, and counted as an index of desaturation counts them: between 0.8 and 1.25 times
as many as the truth's, and 80 % of the truth's shown. These targets are first numbers, set here. Each fall's depth,
read one by one against the truth's, was tried first and left out: an oximeter's reading over a few seconds is not the
truth's lowest point, and the two differed by a point or two. The bridge test finds the three streams, with gravity in
the accelerometer's. The end-to-end run switches the sensors on in the Files sheet and sees BDF+ and the larger size.

## A laboratory rat's day

12 December 2026.

**Decided.** A seventh sleeper, of another kind: a laboratory rat, an adult male Sprague-Dawley on 12 hours of light and
12 of dark. Its recording is a day from lights-on, scored in epochs of 4 s as wake, NREM or REM. Its code is reached
through an entry of its own, which no page of the site imports, and its parameters are named only where a rat is made.

- **Two kinds of wake.** A wake of over five minutes is long: the rat is up and about. Between two long wakes it cycles
  among brief wake, NREM and REM. The split is Simasko and Mukherjee's (2009), read in their abstract.
- **REM as a chance** that builds through the NREM since the last REM, is held off by sleep pressure, and is made
  likeliest late in the light by the clock.
- **Sleep pressure** rises in wake and falls in NREM. It sets how deep NREM is, lengthens bouts of NREM, and in the light
  lengthens a stretch of cycling, so the rat sleeps most soon after lights-on. In the dark the clock keeps it up
  whatever the pressure.
- **An intermediate stage** is marked in the seconds before REM, longer early in the light.

**Why.** Most of what is known of the brain in sleep comes from rodents recorded through implants. A rat whose day is
known lets a program for a rat's recordings be tried where the answer is known, as the people's nights let a program
for a sleep laboratory's be.

**Where the numbers come from.** Read in full: Gradwohl and others (2015), Table 1, for the shares of each state in the
light and the dark in adult rats; Lo and others (2023), Tables 2 and 3, for the mean bouts of NREM and REM, scored in
epochs of 12 s. Read in abstracts: Trachsel and others (1991) for the commonest length of the cycle, and Vivaldi and
others (1994) for the hour about which each state gathers. The means of the bouts and of the stretches are tuned to
those rows. The figures first used for them, from Simasko and Mukherjee, are not in their abstract, and the text could
not be opened. Nor are the slow waves and the time constants first used from Vyazovskiy and others (2007) and Franken
and others (1991) in theirs. For the slow waves, Stenvers and others (2016), read in full, say in words that they are
highest at the start of the light and lowest at its end; their values are only in a figure. The rows hold those words:
above the day's mean in NREM in the first hour of the light, below it in the last three. The pressure's time constants
are tuned to them.

**Also considered.**

- Lo and others' mean bouts of wake as targets: 4.4 min in the light and 9.8 in the dark. Each bout of NREM follows a
  wake or a REM, so a day has no more bouts of NREM than of wake and REM together. With the same paper's bouts of NREM
  (1.6 min) and REM (1.4 min) and Gradwohl's share of REM, that holds only if wake is 58 % of the light or more, where
  Gradwohl gives 43.8 ± 4.6 %. How the paper counted its bouts is not in what was read. The wake's bouts have no
  target; the rat's page gives them.
- Vivaldi and others' vector lengths as targets: 0.22 for wake and NREM, 0.36 for REM. They need a stronger contrast
  between light and dark than Gradwohl's shares, read in full, have. The rat's are 0.13, 0.12 and 0.36, and are given on
  its page.
- Weibull distributions for every kind of bout, with shapes first taken from Stephenson and others (2013). Its abstract
  names exponential, biexponential and power-law fits. Bouts of REM, and of NREM in the dark, are exponential here; NREM
  in the light is a Weibull of shape 0.86, standing in for two exponentials.
- Martelli and others' (2012) delta power of NREM over the whole light and the whole dark as targets: 102.4 ± 0.5 % and
  93.1 ± 1.4 % of the 24-h mean, from their Table 5. The rat's are 88 % and 117 %: its pressure has no clock of its own,
  and the dark's NREM follows more wake. Building the slow waves over four minutes of each bout instead of half a
  minute, tried, brings the two near (about 102 % and 98 %) but flattens their fall through the light. Neither that nor
  a clock acting on the slow waves has a source in what was read. The gap is given on the rat's page.
- Rows for a brief wake of 39 s on average, and for about 5 long wakes in the light and 18 in the dark. No source that was
  read gives them.
- Epochs of 10 or 12 s throughout. Four seconds is the epoch of the open recordings of rats; each row takes its paper's
  epochs where they matter.

**How it is held.** Unit tests: the same day for the same seed; bouts end to end, never two of a kind in a row; REM only
out of NREM and into wake; a long wake over five minutes; more sleep and REM in the light; the intermediate stage only
before REM; NREM deeper at lights-on than at the end of the light; each epoch the state of most of it; the tables of
stages and of truth; the entry kept apart from the site's. The `rat` validation suite holds twenty days against the rows
above, and all pass.

## A rat's signals, its implant and its file

12 December 2026.

**Decided.** A rat's day is recorded as a laboratory records one through a tethered implant: the frontal and the parietal
EEG from screws in the skull, each against one over the cerebellum, and the neck's EMG from two wires in its muscles,
256 samples a second, written as EDF+.

- **Four seconds at a time.** The signals are made in blocks of one of the rat's epochs. Any block can be made on its
  own from the seed, and agrees to the bit with the day played through.
- **The cortex.** Noise shaped for the state: a floor that falls off above a knee, and in NREM slow waves whose power
  follows its depth. The two screws share part of their background, and the slow waves are smaller at the back.
- **Theta** in REM, in the intermediate stage at half REM's power, and through a long wake: at 6.8 and 7 Hz, inside the
  6 to 9 Hz that Wei and others (2019) score as theta, and larger at the back.
- **Spindles** in NREM: 8.4 a minute (Yang and Eschenko 2026), near 14 Hz (Ficiarà and others 2025), kept within 10 to
  16 Hz and 0.4 to 2.0 s (Durán and others 2023). In the intermediate stage they come as a train.
- **The neck**: a tone for each state, swelling and falling while the rat is up and about, slack in REM, where twitches
  break through and the heartbeat shows.
- **The heart** at the medians Va and others (2025) give for each state; its beat moves to a new state's rate over
  seconds.
- **The implant**: the EEG filtered from 0.1 to 40 Hz and the EMG from 10 Hz, as Ficiarà and others filter them; the EMG
  up to 100 Hz, what 256 samples a second can hold, and the band Wei and others read it in. The screws are where Wei and
  others put them.
- **The file**: records of a second, and the lights going on and off as annotations. It holds no stages: a scorer reads
  them from the signals. A day is 135 MB, written a minute at a time in under a minute.

**Why.** A laboratory's own programs read EDF from a rat's implant: frontal and parietal EEG and a neck EMG are what most
of them expect.

**The sizes are stand-ins.** No paper read gives the size of a rat's EEG at a screw, or of its EMG at a wire, state by
state. The parameters page marks them so. The spindles' size is set so that a detector finds about as many as are made,
and the heartbeat's height so that it can be found in the slack neck.

**Also considered.**

- The amplifier's own noise, drawn sample by sample over each block and its lead-in: a day took over five times as long
  to write. The slack neck's figure in REM stands for all that the wires pick up then.
- Sampling at 1 kHz, as Ficiarà and others did: four times the file, for nothing the rows read.
- Twitches from a source. Cui and others (2019) place twitch bursts in the REM of infant rats, fading by the third week;
  in adults, Wei and others' rule names occasional short bursts, and no paper read says how often. Their rate is a
  stand-in.
- Theta's frequency from Kaya and others (2026). Its abstract says waking theta slows after sleep and gives no figure;
  its text could not be opened.
- A lead-in of eight seconds before each block is filtered, as for the people's devices. The 0.1 Hz filter needs
  sixteen to forget where it started, to within a step of the converter.

**How it is held.** Unit tests: every state in a part of a day; the same blocks for the same seed; a block alone equal to
one played through, with no step at the seam; slow waves larger at the front; theta's peaks where the parameters put
them; the spindles' rate, band and lengths; the neck's order by state, and the heartbeat in REM; twitches only in REM;
the implant's filters and seams; the file's header, and its records read back within a step of the converter. The `rat`
suite records three days and reads them back from their files with MNE-Python: theta's peaks, spindles as YASA finds
them, the heart's rate in REM, and the slow waves at lights-on and at the end of the light.

## A rat scored by a laboratory's rules

12 December 2026.

**Decided.** A rat's day is scored a second way, beside its truth: as a laboratory's rules score it, wake, NREM or REM
for each epoch of four seconds, from what a scorer sees in the recording and never from the rat's hidden state. What
the rules read is kept a second at a time, as the signals are made: the neck's tone, the power at the parietal screw in
the slow waves' band (0.5 to 4 Hz) and in theta's (6 to 9 Hz), and the spindles. Each epoch is scored from its own four
seconds, by the first rule that holds:

- wake where the neck's tone is raised for more than half the epoch;
- NREM where theta is weak beside the slow waves;
- NREM still, the stage before REM, where theta runs but spindles come;
- REM where theta runs and the neck is slack for more than half the epoch;
- wake otherwise.

Raised is over 1.5 times the neck's tone in NREM sleep and slack under 0.6 times it, the lines a scorer draws for each
animal; theta runs where its power is over 0.7 times the slow waves' (see "A rat held against recorded days"). Each
epoch keeps the number of its rule.

**Why.** The people's nights are scored by rules from what a scorer sees, and kept beside their truth. A rat's day held
the same way lets a program that scores rats be tried against both.

**Where the rules come from.** Wake where the EMG is raised for more than half of an epoch of four seconds, NREM where
it is lower and the power under 4 Hz is high: Miladinović and others (2019), read in full, the rules their scorers used
(Materials and methods, “Experimental data acquisition”). The bands, delta 0.5 to 4 Hz and theta 6 to 9 Hz, and NREM and
REM parted among epochs that are not wake by the ratio of delta to theta: Benington and others (1994), read in their
abstract. REM's EMG, absent but for short bursts and the heartbeat, and the transition before REM, theta with spindles
of one to three seconds and a low EMG, which counts as NREM where three stages are scored: Wei and others (2019), read
in full (Background, paragraph 4; Methods, “Statistics”). Where the lines fall is this project's, between the levels the
rat's signals are made at.

**Also considered.**

- Scoring from the signals themselves, by a spectrum of each epoch. A day's signals take about a minute to make, and
  its evidence a fraction of a second; over hundreds of epochs of each state, the power the evidence gives each band is
  within 7 % of the signals'.
- Lines set from each day's own spread of tone and power, as Wei and others set theirs, from the top and the bottom
  tenth of each feature over a recording. That reads the whole day, what comes after an epoch included.
- REM with an intermediate tone of the neck, as Miladinović and others' scorers had it. Wei and others give REM an EMG
  absent but for short bursts, and the rat's neck is made slack in REM.
- Five stages, the two kinds of wake and light and deep NREM among them. Most laboratories score three, and keep the
  rest as marks.

**How it is held.** Unit tests: every epoch a stage and its rule, every rule used in a day, the truth matched in nearly
every epoch, the stage before REM scored NREM by its own rule, no epoch changed by what comes after it, and the
evidence within a few per cent of the signals' power and tone. Python tests on hand-made days for each rule and each
line. The `rat` suite scores twenty days: the second reading gives every epoch the engine's stage and rule, and the
rules agree with the truth at a kappa of 0.99, against a floor of 0.91, the kappa at which Wei and others' rule-based
scorer agrees with two experts on wake, NREM and REM.

## A rat held against recorded days

12 December 2026.

**Decided.** The size of the rat's signals is set against three recorded days of real laboratory rats, and held there.
The days are from an open dataset of adult male Sprague-Dawley rats with two screws over the cortex and two wires in the
neck, scored by hand in epochs of four seconds (Ellen and Dash 2021, on Zenodo under CC BY 4.0). Each was downloaded,
measured and deleted; only the numbers are kept, in `tools/validate/reference/rats/`. A real day and a simulated one are
measured by the same code: each epoch sorted into a long wake, a brief wake, NREM or REM by its stage alone, broken
epochs left out, then each screw's power in four bands, how alike the two screws are, the spread of the neck's EMG, and
in REM the heartbeat and the twitches. Nineteen of these are rows of the `rat` suite: the median of the rat's three
recorded days must lie between the least and the greatest of the real three.

Set from them, and marked as tuned on the parameters page: the background of wake and of sleep, each a level and a knee
fitted to the days' median spectra; the power of the slow waves, of theta and of the spindles; how alike the screws are;
the neck's tone in each state and how much an active rat's swells; the heartbeat's height; and the twitches' rate and
size. The scoring rules' line for theta moved with them, from 1 to 0.7 times the slow waves' power. In a long wake theta
has about three-quarters of their power, in the real days (0.40 to 0.81, at the screw where theta is greater) as in the
rat, and with the line at 1 no epoch would be scored wake by its rule for theta.

**Why.** The sizes were stand-ins: no paper read gives a rat's EEG at a skull screw, or its EMG at a neck wire, state by
state. A recording gives both, and one code measuring both kinds of day leaves no difference of method between them.

**What is kept, and why.**

- Which screw holds more of each rhythm. The rat has theta larger at the parietal screw, and the slow waves and spindles
  at the frontal. The files do not say where their screws and their reference were, and in two of the three days theta
  is larger at the channel named frontal. The rows read each rhythm at the screw where it is greater.
- The heart's rate. The real hearts beat 294 to 319 a minute in REM, found in the neck's EMG by the suite's own
  detector. The rat keeps the rates read for female Wistar rats (Va and others 2025), 340 in REM, which the row
  `rat.heart.rem` holds.
- NREM at the parietal channel, which in two of the days holds as much power at 6 to 9 Hz as at 1 to 4 Hz. The rat's
  NREM has no such hump.

**Also considered.**

- Fitting the rat's spectrum to the days', frequency by frequency, as the people's spectra are. With three days whose
  channels may sit differently, the bands a scorer reads made a firmer target than a shape; the shape went only into
  each background's level and knee.
- More days. Three rats, each day its rat's nearest the middle of the forty by its shares, already spread over a factor
  of two or three in several measures. More days would widen the ranges more than they would move the middle.
- Holding each measure near the days' median instead of inside their range. The days differ from each other more than
  the rat's days do, and the rat lies near the median in most measures anyway.
- Holding a twitch's length. The count of twitches depends on where the line is drawn, so the count is held at two lines
  and the size at the lower, which holds their spread of sizes. Their length above the line, 40 to 48 ms in the real
  days, is 43 ms in the rat and is not held.

**How it is held.** Unit tests of the measuring code on signals with known answers: spectra against Welch's, the band
power of white noise, a sine's theta, coherency, the EMG's spread, broken epochs, a heartbeat, and twitches at both
lines. The `rat` suite's nineteen rows `rat.recorded.*`, each between the least and the greatest of the days. The
engine's tests of the rat's signals ask for the contrasts the days show: NREM's slow waves at least twice those of wake,
and REM's theta at least 1.5 times NREM's.

## A species as data

12 December 2026.

**Decided.** What sets one kind of sleeper apart from another, as a laboratory records and scores it, is data in one
place, `packages/engine/src/species.ts`:

- the length of an epoch;
- the stages, in the order of their numbers, each with its name, its plain words, the key that scores a page as it by
  hand, and the colour it is drawn in;
- the order a hypnogram draws them in, from the top;
- the page where the rules that give them are stated;
- the shortest beat of the heart a reader takes as it is;
- what a recording is counted from, and for how long;
- whether a sleeper of it dreams, and whether it can be fitted with a band.

People are the first species: epochs of 30 seconds and five stages, W, N1, N2, N3 and R, a recording counted from
lights-out for the time in bed. A laboratory rat is the second: epochs of four seconds and three stages, W, NREM and REM,
numbered as the states of its day, a recording counted from lights-on for a day. Whatever read an epoch's length or the
stages from a number or a list of its own, in the engine and on the site, reads them from there.

**Why.** The rat is to come into the Studio, which was written for people: the epoch's 30 seconds were written out as a
number across the engine and the site, and the list of the five stages was copied into several files. With each in one
place, the same code can draw and score a rat's day, given its species.

**The heartbeat's guard.** A reader that turns the time between two beats into a rate takes no beat as shorter than a
guard: 0.3 seconds for people, as before, which is 200 a minute; 0.1 seconds for a rat, which is 600 a minute. The guard
makes no claim about the body. It keeps a beat read wrongly from giving a rate past what the heart can do, and a unit
test holds it far above the rates the engine's hearts are set at: 55 to 64 a minute for people at rest, 316 to 365 for a
rat.

**Also considered.**

- A species as an object with methods, its scoring among them. The two scorings share no code: each stays in its own
  module, and the species names the page where its rules are stated.
- The actions that score a page made from the species. The list of actions is written out and typed by its names; a
  unit test holds its scoring keys to the species' instead.
- A colour of the rat's own for NREM. It is drawn in N2's until the rat comes into the Studio.
- The words of the people's pages ("a page of 30 seconds") made from the species too. They are about people; the rat's
  pages will be written in its own words.

**How it is held.** Unit tests: people's epoch and stages and the rat's as the species gives them; each stage of a
species with a name and a key of its own and a row of the hypnogram; every stage's colour a token the page has; the
scoring keys the species'. And by hash, before the change and after it: the Studio's first night as its Files sheet
saves it, two of its recordings, its hypnogram, events, truth and timeline; the night command's laboratory recording with
its evidence, and a band's other sensors in 24 bits; the scoring kit, every file of it; and a rat's day, its stages,
truth, scoring, evidence and four hours of its recording. Each is the same, to the byte.

## The UI library's styles under the page policy

13 December 2026.

**Decided.** The Studio and the glass bench carry `<meta property="csp-nonce" />`, with no nonce. Given that tag, the UI
library under the dialogs adds its styles as constructed style sheets, which the page policy does not govern, in place
of `<style>` elements, which it does. The policy still allows only the glass kit's own style blocks, by hash: one block,
recollected by `npm run policy`.

The page's stylesheet names the library's layer before anything else: `@layer ui-sdk;`. Constructed sheets come after
every stylesheet of the page, and a layer is stronger the later it is first named. Without that line, the library's
reset of a popup's place, size, padding and ground would win over the classes that give a sheet and a dialog their own,
and the sheets lost their place in the first try. With it, the library's styles stay under the page's own, as they were
when the library put its `<style>` first in the page.

The library's styles cannot be allowed by hash. One of its blocks resets the browser's look for each kind of popup the
page has opened, and it grows as a new kind is used, in the order each was first used. A question in a dialog of a new
kind gave the block new contents, and the policy refused them. Any order of opening a sheet, a menu and a question could
do the same.

The walk that collects the hashes opens the Studio's first visit, every sheet and its folds. It had stopped at the
Studio's old address, so it now goes to `/studio/` and answers the question of level first.

**Also considered.**

- A hash for each set of contents the block can have. They depend on the order things are opened in, so they cannot all
  be known.
- `'unsafe-inline'` for styles. Any style put into the page would then apply.
- Opening every kind of popup in a fixed order as the page starts, so that the block is always the same. That would
  depend on how the library works inside, which it does not promise.

**How it is held.** Unit tests: both pages carry the tag, the stylesheet names the library's layer before Tailwind,
and the policy allows no inline style but by hash. The end-to-end run opens Settings and its question on the built site,
where the policy applies: the sheet stands in its place and the question in the middle of the page, and the run ends
with no message from the page. The library needs the browser's popovers, and every browser that has those also has
constructed style sheets.

## A question before forgetting

13 December 2026.

**Decided.** "Forget it all", in Settings, asks first: "Forget it all?" It cannot be undone. The question is the glass
kit's alert dialog. Its focus starts on Cancel, and Escape answers Cancel. Either way the focus goes back to the button,
which reads "Forgotten" once the page has forgotten and asks nothing more.

The dialog is made the app's own by classes alone, since the kit is never edited:

- the main action is clay, as the app's main actions are, in place of the kit's blue;
- both answers have the app's focus ring, since the kit's own ring is given no line style and does not show;
- the page goes darker behind the question than the kit's own dim, which barely shows on a dark page.

**Also considered.**

- A second press of the same button to confirm. It is easily pressed twice.
- The browser's own `confirm()`. It cannot take the app's look, and it stops the page while it waits.

**How it is held.** The end-to-end run: from the keyboard the question starts on Cancel; Escape and Cancel keep every
stored key; the answer that agrees removes them all; and the focus is back on the button, which then asks nothing more.
The accessibility checker looks at the question open.

## A rat's implant as a file of data

13 December 2026.

**Decided.** A rat's implant is a file of data, as a person's device is: its channels, where each screw is on the skull
in millimetres from bregma or which muscle its wires are in, each channel's filters and range, how it reaches the
amplifier, and a fact for each part of that, with its source or called a stand-in. The tethered implant is
`packages/engine/src/rat/implants/tethered.json`. The engine checks a file as it reads it, and refuses it with every
fault it has in one message. The implant's eight rows leave the parameters page; its figures are listed with their
sources on the devices page, after the people's devices. `npm run rat -- --implant-file <file.json>` records a day
through an implant of one's own.

**Why.** An implant is equipment, chosen and described as a device is, and not a part of the rat. Another kind, such as
a telemeter, differs in how it reaches the amplifier and in what it samples, and would be a second file rather than a
second set of parameters. The people's devices already work so, and their page already says where each figure was found.

**Also considered.**

- Keeping the figures as parameters, with a group for each implant: the parameters page would hold equipment beside the
  rat's body, and each implant would repeat its sources.
- One schema for both kinds of file. An implant has no electrode impedance, band, sensors or cues, and its places are
  millimetres from bregma rather than sites of the 10–20 system. The two share the form of their facts and the way
  their faults are told.

**How it is held.** A day's recording through the file is the same, to the byte, as before the implant was a file.
Unit tests: the tethered implant's channels, filters and headers as the file gives them; every part of its description
covered by a fact, and every figure that was read given its source; a file with six faults refused with all six in one
message; an EMG over the cortex, two channels with one label, and a figure read without its source, each refused. The
devices page is checked against the files, the implant's among them.

## A tether's tugs

13 December 2026.

**Decided.** A rat recorded through a cable pulls on it at times while it is up and about, and the screws see a slow
swing that can go past the amplifier's range: a tug. Tugs come only in a long wake, about 53 an hour of it, likelier in
a second in which the neck is busier. Each lasts one to three seconds and is two slow swings of 1 to 4 Hz under a
window, at both screws, smaller or larger at the parietal; most go past ±1000 µV and are cut off there. The neck's
wires are left alone. A tug is added to what the amplifier gives, after its filters. Tugs are drawn from a stream of
their own, so no other draw of the day changes, and an implant that is not tethered has none.

- **A twentieth held measure**: the share of epochs a detector leaves out as broken, because a channel is cut off at the
  edge of its range, is flat, or is far from the power of its class. The recorded days give 0.119, 0.0234 and 0.00954,
  and the row `rat.recorded.broken` holds the rat's median between the least and the greatest. The first of those days
  is high because its frontal channel fails for about three hours. The tugs' rate is set so that the rat's median falls
  near the middle day's: at 53 an hour it is 0.0232 (48, the first setting, gave 0.0213).
- **The broken epochs left out of every row.** The suite's own rows (theta's peaks, the slow waves, the spindles, the
  heart's rate in REM) now leave out the epochs the held measures leave out, as a laboratory leaves out what it marks
  as artefact.

**Why.** A recorded day without one artefact is too clean. Every day of the recorded dataset has broken epochs: its
readme puts the epochs marked by eye as artefact at 4.83 % on average, from 0.15 % to 13.48 %, across its days.
Kalinichev and others (2026) describe what a tether gives a rat's recording: head movement or a passing fault in a
connection makes large transients of voltage, normally a few seconds long, which they left out of their spectra.

**What is not known.** No source read gives a transient's size, how often they come, or in which states. The size
and the swings are stand-ins, and the rate is tuned. The scoring is unchanged: the rules read the rat's signals, which
hold no tugs, and a tug comes in a long wake, which the neck's tone calls wake as a scorer would.

**Also considered.**

- A tug added before the filters, where it enters. Its swings are inside the filters' band, so it would look much the
  same, and it would leave a tail through the lead-in of every block after it.
- Tugs at a steady rate through a long wake. They gather where the rat moves, so their rate follows the neck.
- Unplugging, which the dataset's readme names as the commoner cause of a loss of signal. In an undisturbed day it
  comes at most once, and it is left out.
- Marking the tugs in the file. A laboratory's file does not mark its artefacts, and the dataset's scoring gives every
  epoch a state.

**How it is held.** Unit tests: tugs only in a long wake, at about the rate given, in order of their start; the same
for the same seed; both screws swung, the largest past the range, the neck untouched; held at the edge of the range in
the file; a block made alone equal to one played through, over a tug that runs across a seam; none for an implant that
is not tethered. The row `rat.recorded.broken`.

## A telemetered implant

13 December 2026.

**Decided.** A rat can be recorded through a second implant, `rat-telemetered`: a transmitter under the skin, which sends
by radio to a plate under the cage. It is a file of data beside the tethered one, and differs from it in four ways.

- Its one EEG channel reads the frontal screw against the parietal one, with no reference: the transmitter has two
  channels, and the neck has the other. A file says so with `against` on the channel, naming the other screw and where
  it is. The engine takes the one screw's signal less the other's before the filters, as a differential amplifier does.
- Its screws are where Gradwohl and others (2015) put them: 1.1 mm ahead of bregma and 1.1 mm to the side, and 3 mm
  behind it and 1.5 mm to the side.
- The transmitter passes 1 to 50 Hz within ±1.25 mV (Lundt and others 2016), and a laboratory's filters (Gradwohl and
  others 2015) leave 1 to 40 Hz of the EEG and 10 to 50 Hz of the neck's EMG.
- It has no tugs, since it has no cable.

The engine makes a rat's signals at 256 samples a second, and the transmitter Lundt describes is sampled at 250. The
file gives 256, and its fact on the rate says so.

**Also considered.**

- A frontal and a parietal channel, each read against a reference, as the tethered implant has them. The transmitter
  has two channels, and one of them is the neck's.
- 250 samples a second. A rat's signals are made at 256, and another rate would need them resampled.

**How it is held.** Unit tests: the channels, their filters, ranges and screws as the file gives them; the channel
between the screws equal to the frontal less the parietal, each read through the same filters, to a thousandth of a
microvolt; no tugs; the labels and filters in the file's header; and the checker's faults for `against`. The devices page
lists both implants.

## A rat's day in the Studio, on a bench of its own

13 December 2026.

**Decided.** A laboratory rat is chosen in the Studio on the Sleeper sheet, from a card set apart below the six
people, and its day is shown on a bench of its own. The bench has an engine of its own, in a Worker of its own, which
reads the engine's rat entry (`@remulator/engine/rat`); a person's engine is not started for it, and a person's bench
and engine are as they were.

- **The day.** A ribbon of the 24 hours from lights-on, its rows wake, REM and NREM, with the hours of light on a
  lighter ground; a page of traces of one epoch, four seconds, longer at the faster speeds as a person's is; play,
  speed, the next REM period and the keys of a person's ribbon. The page marks the spindles, the neck's twitches and
  a tether's tugs. Over the traces, the epoch by the number the day's tables give it, and the rule that scored it. The
  stage said is "Awake, briefly" in a brief wake, which the rat wakes to where it lies: in the cage only its eyes
  change, and they are small.
- **Whose stages.** The ribbon, the stage said, the next REM period and the day's shares are the stages the rules give
  the signals, as a person's hypnogram is. The simulator's own stages, which no laboratory has, are in the day's
  tables, beside the rules' and the rule that gave each.
- **Its scales.** A screw's EEG is drawn 250 µV to half a row and the neck's EMG 150 µV, from the day's own swings. On
  a page of four seconds the EEG's largest swing is about 140 µV awake and in REM, and 260 µV in NREM sleep (340 µV on
  one page in ten, with the spindles); the neck's is about 75 µV in a long wake (140 µV on one page in ten), 35 µV in a
  brief one and 10 µV asleep. So a rat's NREM sleep fills its row and its wake and REM about half of it. The height of
  the traces is changed as on a person's bench, from half to four times, and reaches a rat's EEG as it does a person's;
  the neck keeps its scale, as the chin does. A row's half is drawn three-quarters of a row high, so that a trace's
  largest swings may cross into the next row; the neck's are dense, and at 150 µV a long wake keeps to its own row on
  three pages in four, while the largest twitches of REM, about 30 µV, still stand out of a neck that is all but still.
  250 and not 200 gives each height a scale bar of its own (500, 200, 100 and 50 µV), as a person's 75 does. Positive
  is up, as rodent recordings are shown; a person's EEG keeps negative up.
- **Its sheets.** Sleeper (the seven cards, and the day's shares asleep in the light and in the dark), Day (another
  day, its number, when the lights come on), Implant (tethered or telemetered, each channel with its filters and range)
  and Files (the recording as EDF+, its size said before it is made, and the three tables). Settings are the app's.
- **The room.** The bedroom is not set out for a rat. Until its cage was drawn, the day was shown in a plain dark room,
  with a line that said so; the cage is drawn now, on a stage of its own (below).
- **The link.** A day's link has a form of its own, `#day=1.`, so a person's links are read as they were. The day on
  show is kept between visits as its link, and so is which bench was out; both are forgotten with everything else, and
  a day forgotten is not kept again as the page is left.
- **What it does not do yet.** The Copilot is not offered on the rat's bench; its reference says where the rat is. Its
  things say what they are in a rat's words (below).

**Also considered.**

- One bench for both, switching by species. A person's bench is made of a band, a fitting room, dreams, neurons,
  lessons and scoring by hand, none of which a rat has; a bench of its own leaves all of them as they were.
- Negative up, as a person's EEG. Rodent recordings are shown with positive up.
- The person's chin scale, 40 µV, for the neck. Awake, a rat's neck swings past it into the EEG's rows.
- 60 µV for the neck. Drawn three-quarters of a row each way, its swings reached half into the parietal row, and on a
  phone covered it.
- 100 µV, from the neck's largest swing on a page of every wake together, brief and long, about 55 µV. A long wake
  swings further: its swings reached past the neck's row on six pages in ten, and as far as the middle of the parietal
  row on one in ten.
- 200 µV. A long wake would keep to its row on nine pages in ten, but REM's largest twitches would stand an eighth of a
  row high, and most of them a few pixels.
- 200 µV, nearer a person's look, with deep sleep past its row. Its half and its whole round to the same scale bar.
- A scale wide enough for every NREM page, 350 µV or more. Its wake and REM would be drawn a third of a row high, and
  the height control already gives 500 µV to whoever wants the spindles whole.
- Pages of ten or thirty seconds. A rat is scored in epochs of four seconds, and a page is one.
- The simulator's own stages on the ribbon. The line over the traces would then give a rule for a stage the ribbon
  does not show, on the epochs where the two differ, and a person's bench shows the rules' stages.

**How it is held.** Unit tests: the rat's engine through its Worker's protocol, a stretch equal to the engine's own
blocks with its marks, the file byte for byte and its size known before it is made, the tables; a day's link both
ways; the ribbon's rows and light; a rat's scales, its EEG positive up and a scale bar for each height; the kept day;
the day's shares. End to end: the rat chosen below the six, its day on a bench of its own, the height of its traces, played,
its next REM period, a spindle and a twitch marked, the lights off at twelve hours, its link opening the same day to the
pixel, another day and the other implant, a table saved, the day kept for the next visit, a person chosen back, and the
day forgotten. The accessibility checker on the bench and each of its sheets, at both sizes and in both looks, and the
day reached, followed and set up with the keys alone.

## A rat's things say what they are, in a rat's words

13 December 2026.

**Decided.** On a rat's bench, its stage, the label of each channel and each mark over its traces say what they are when
pressed, as a person's do, and its controls say what they do to a day when held or asked about with a question mark. The
words are a rat's own: three stages scored by its rules, screws in the skull and wires in the neck, spindles, twitches
and tugs. A mark says when it is on the day's clock and how long it lasts. They are in the same list of things that can
be asked about as a person's (`app/src/learn/askable.ts`), under names of their own (`rat-stage`, `rat-channel`,
`rat-mark`, `rat-control`), so that nothing of a person's answers for a rat's thing: a rat's REM is not a person's R,
and its Play runs a day, not a night. The same layer shows the answers on both benches, and the same tests hold every
answer to being a sentence that names no single cell.

- **What it does not do.** A rat's mark has no "See another": the bench holds the marks of the page on show, not the
  day's, and the next of a kind would be a question for the rat's engine that it is not yet asked. A rat's channel says
  nothing of how its screws touch: the engine gives a screw no contact to lose.

**Also considered.**

- The person's words for the controls the two benches share by name: Play, the next REM period, a link. They speak of a
  night, a sleeper and a band, and of REM coming ninety minutes after sleep begins; a rat's comes about every ten minutes
  of sleep.
- A layer of answers of the rat's own. One layer, and one list of what can be asked, keep the two benches alike for
  whoever has learned one of them.
- Words for each channel made from its implant's file. A channel there carries its filters but not where its screws are,
  and saying them would bring the rat's implant code to a person's bench. The five channels' words are written out, and
  a test holds each to the filters in its implant's file.

**How it is held.** Unit tests: each stage's names, every channel of both implants named with its filters, a mark's time
and length, texts read back as the same thing and nothing else taken for one, and no word of a night or of a person's
head in what a rat's stage, channel or mark is said to be. End to end: the stage, the neck's label and a twitch pressed,
and Play asked about with the question mark, the focus given back. The accessibility checker with a rat's stage and a
channel answered, and the keyboard run asking about the stage from the keys.

## A rat's cage, on a stage of its own

13 December 2026.

**Decided.** A rat's bench draws the rat's cage above its day, on a stage of its own (`app/src/stage/cage-stage.ts`),
from a cage built by rule (`app/src/stage/cage.ts`): a clear tub of aspen chips on a steel shelf, under a wire lid with
a hopper of food and a water bottle. A tethered implant's cable comes down through the lid from a swivel on an arm; a
telemetered implant's receiver lies under the tub. The room is dark and plain, as the fitting room is: one soft lamp
from the upper left while the day's lights are on, a lamp behind the cage to draw its clear edges, and a dim red lamp
while they are off. The stage shares what is not a person's with the people's: the tiers, the camera's limits and its
easing, the hand that turns it, the frames' pace, and the copy of the scene the glass reads. The cage is put in the
part of the window the day leaves free, as a sleeper is. Nothing in it moves by itself, so it draws a frame only when
the camera is turned, the window changes, or the lights go on or off.

- **The clear tub.** It is drawn as clear plastic is seen: nearly gone where it is looked through straight, and plain
  where it is seen edge-on, with the room's bright parts in it. Nothing bends the light through it, on either renderer.
  The bright parts are a small scene of the room's lamps, made into the scene's environment once, as the stage starts;
  it is the first environment on the site, and the cage's alone. In the dark, it is not seen.
- **The bedding.** A layer that fills the floor to the walls, a little deeper along them, with its edge down to the
  floor, so that through the walls it is seen as a layer and not as a mat that floats. Its chips are pale and dry, and
  differ little enough in colour that, from the bench's distance, they do not make a pattern.
- **The lid, the hopper and the bottle.** The lid's wires are steel, and so thin from the bench that a sharp highlight
  on each would come and go across the lid in bands: a highlight is spread by how far a wire's surface turns within a
  pixel, as a camera would blur it. The hopper's ends are sheet steel; its pellets are dull, rough and a pale greyish
  brown, as pressed chow is. The bottle lies in a wire cradle on the lid, all but full of water, its spout through the
  lid.
- **The swivel's post** stands behind the cage's far end, and its arm reaches over the middle of the lid. Behind the
  middle, the post was seen through the clear tub beside the cable, as a second cable.
- **The shelf** is brushed steel, and the lamp's highlight on it is a soft sheen: polished, it was a pool of light
  beside the cage, brighter than the cage.
- **Nearer.** As a hand brings the camera nearer, what it looks at comes down from the middle of the cage, level with
  the lid, to the middle of a rat curled up on the bedding, 7 cm up, and the camera comes down with it. Looking at the
  middle of the cage from near, the lid's wires filled the picture and the rat was cut off at its foot.
- **What it does not do yet.** The rat. Until it is drawn, the cable's end lies on the bedding, and a line under the
  cage says that the rat is not drawn yet.

**Also considered.**

- A third room in the people's stage. That stage is built about a person: the pose chooses the room, the still is of a
  sleeper seated, and the scene waits for a sleeper's files. A third room would run through all of it, and through the
  people's pictures; a stage of its own leaves them as they are.
- A tub that bends the light through it, on WebGPU. It would cost more on each frame, and the two renderers would draw
  it differently.
- A white room, as a laboratory's is. The site's rooms are dark, and the glass over them is made for a dark scene: in a
  white one the cage would be lost in its own room.
- A cage made in a 3D program and fetched as a file. Built by rule, it is a few kilobytes of code, needs no file and has
  no licence to keep track of.

**How it is held.** End to end: the cage live under a rat's day, lit at lights-on, with the tethered implant's cable,
drawing nothing at rest; its lamps out and the red lamp on at twelve hours; on its receiver once the implant is the
telemetered one. The cost of a frame of the cage, lit, near and dark, in the command that measures each room: on 13
December 2026, with other work running on the same laptop, every frame of the empty cage came in time in all three, at
two device pixels for each CSS pixel. The look page draws it as the bench does, in six shots
(`npm run look -- --cage`). The accessibility checker reads the scene as a named region that the keys turn.

## The rat in its cage

13 December 2026.

**Decided.** The rat is drawn in its cage as its day has it at the playhead (`app/src/rat/shown.ts`): up on its feet in
a long wake, its eyes open; its eyes open where it lies in a brief wake; curled up in NREM sleep; slack in REM sleep, its
head and whiskers twitching with the twitches the day gives its neck's EMG; and its flank rising and falling with each
breath the day has it draw. It is an albino rat, white with ruby eyes, and pink where it is bare: its nose, ears, paws
and tail, as Sprague-Dawley rats are.

- **Its body.** The skin and skeleton of the virtual rodent in DeepMind's dm_control (Merel J and others, 2020, Deep
  neuroethology of a virtual rodent, ICLR), under Apache-2.0: 65 joints, each with hinges and their ranges, and a skin
  of about 5,400 points bound to them. This project's own code builds it into the file the stage reads
  (`tools/assets/src/remulator_assets/rodent.py`); none of dm_control's code is run or copied. The file is sent to the
  rat's bench alone.
- **Its poses.** Three, each a set of hinge angles within the skeleton's ranges: crouched, awake; curled up low on its
  belly, asleep, its legs folded under it, its forepaws tucked in and its head down and round against its flank; and
  slack, as curled but sunk a little to its left side, its back flatter and its head dropped to the floor. Asleep, it
  is 7 to 8 cm high, as a curled rat is, where awake it is 13. A walking rat's tail does not bend as far as a sleeping rat's lies, so a sleeping rat's tail is laid
  along a path on the floor around its outline, each joint turned the least way that keeps it on the path. The rat goes
  from pose to pose over a second and a half, and at once where less motion is asked for.
- **Its coat.** The skin drawn again in layers, a little further out and further back along the way the hair lies,
  each only where a hair passes through it, as the people's hair is drawn. How long it is at each point is in the
  file: about 8 mm on the back, short about the eyes, which stand out of it as a rat's do, all but bare on the ears and
  tail, and bare on the paws and the tip of the nose. The layers take no shadow: the lamp's shadow is coarser than the
  coat is deep, and flecked it. A layer's hairs are there or not, by a plain test of their opacity. A layer finds its hairs in rooms 0.6 mm wide, each with one hair rooted somewhere in it: no hair
  reaches half a room from its root, so only the eight rooms nearest a point can hold one that reaches it, and only
  they are looked in, with one hash for each.
- **Its place.** Near the middle of the bedding, turned toward the left wall, where the tub is longest: asleep, its
  nose is 6 cm from the front wall, and awake 8 cm, and its tail lies on the bedding. Turned more toward the front and
  nearer it, its whiskers went through the front wall.
- **Its face.** Eyes 6 mm across that stand out of the head, the lids parting along them; whiskers as long as its head
  at the back of the pad, fanned out and forward; and a tail ringed with scales, the rings fading where they come too
  close together to be drawn.
- **Its implant.** A tethered implant is a mound of acrylic over most of the crown, about 14 mm across and 18 mm long,
  with a plug on it, and the cable comes down to the plug wherever the head is. A telemetered implant is under the skin, and nothing of it is seen.
- **The camera.** Lower than the cage alone had it: 18 degrees above what it looks at, where it was 28. From higher,
  the lid's bars stood between the camera and a rat lying under them.
- **Its frames.** While the day plays, the rat breathes and the cage draws a frame each time the page does. Paused,
  the rat is still and the cage draws nothing.
- **Its breath.** The day draws its breaths once, as a count for each second, at the rates read for each state
  (Roberts and Huckstepp 2023; Stephenson and others 2001 and Kinkead and others 2009, their abstracts), with stand-ins
  where none was read. The page keeps the count and the neck's twitches, and works out the chest at any moment without
  asking the engine. The recording is unchanged: the breaths are drawn, not recorded.
- **Light from below.** The cage's room is dark below it, and the rat's underside was drawn black. The light the
  bedding sends back up is given to the rat alone, and follows the room's lamps and the red lamp; nothing else in the
  cage is lit by it. The whiskers are lines, which take no light: they take the lamps' colour in the same way.

**Also considered.**

- A rat asleep on its side. Seen through the tub, it looked dead: a sleeping rat curls up.
- The first poses, which turned the legs' hinges the way that, from a walking rat's rest, straightens them. The rat
  asleep stood on its legs, 11 cm high, its back arched: as a rat in pain holds itself, and not as one asleep.
- The coat's opacity smoothed over each pixel (alpha to coverage), as the people's hair has it. three.js smooths the
  test by how fast the opacity changes across a pixel, which over a whole layer is not at all, and leaves the layer's
  opacity in the picture: in Chrome on an Apple GPU the coat came out flecked grey, pixel by pixel.
- Laying the tail by its hinges, each turned to bring it nearest the floor. Within a walking rat's ranges, a curled
  rat's tail stood up off the floor.
- The coat lit by the lamps alone. Where they did not reach, it went black; it takes the room's light, as the skin
  does.
- The bedding's light from below for the whole cage. It would change the cage's look, which was settled, to mend the
  rat's.
- Finding the coat's hairs with three.js's Worley noise, which looks in the 27 rooms about a point and works out six
  hashes for each. It finds the same hairs at many times the cost: with it, 35 frames in a hundred came late from the
  camera's place and 47 near to.

**Measured.** On 13 December 2026, on an Apple M4 laptop without a fan. Rested first, with the cage and the rat as they
are drawn now (`npm run cost`): every frame in time from the camera's place, near to and in the dark, at two device
pixels for each CSS pixel, as in each of the people's rooms. A minute of a rat's day played, rested too
(`npm run soak -- --rat`): every frame in time, none dropped, no piece of work on the page's thread over 50 ms, and
nothing drawn while it was paused. Earlier, with the rat as it was first drawn and other work running on the laptop, one
run after another: the cage drew every frame in time from the camera's place and in the dark, and 97 in a hundred near
to, at 1.7 device pixels; with the coat's hairs found by Worley noise, 35, 47 and 3 in a hundred came late, at 1.44; the
empty cage drew every frame in time, at 2; a minute of a rat's day, 99.9 frames in a hundred in time.

**How it is held.** Unit tests: the rat's two files read, and files that are not the rat refused; each pose set on the
floor, and a sleeping rat's tail on the floor around it, clear of its body; its coat bare at the nose and short about
the eyes and on the ears; the places on its head; the file the stage reads (`tools/assets/tests/test_rodent.py`). The
breaths' rate in each state and how far it wanders, a chest that moves smoothly, and twitches only in REM
(`packages/engine/tests/rat-body.test.ts`). The rat's pose, eyes, chest and twitch at each moment of a day the engine
made (`app/tests/rat-shown.test.ts`). End to end: the rat in its cage when a day opens, breathing while the day plays,
and slack with its eyes shut in REM. The look page draws it in six more shots (`npm run look -- --cage`), the cost of a
frame of the cage is measured with the rat in it, and `npm run soak -- --rat` plays a minute of its day.

## The Copilot knows where things are, and where the visitor is

14 December 2026.

**Decided.** Each thing the visitor says goes with one more line, at the head of the facts in view: the room they are
in, what the camera looks at, the sheet open, and any lesson or scoring under way. The reference gains a list of
everything a visitor can do, made from the palette's own list: where on the page each is done, at a press, and its key.
With both, a question about the app ("how do I see the face?") is answered with the way to do it by hand, step by step
from where the visitor is. The instructions gain that as a sixth job. The line under the input names the new part: "your
words, the current settings, where you are in the app, and the facts for the stretch in view".

The palette's list now says where each action is done more exactly: the eight that happen at the playhead are on the
plus at the end of the transport; another night, side by side and files are in the Night sheet; the live stream is in
the Files sheet; the fitting room is in the Band sheet.

**Why.** A visitor who asks how to do something is helped most by the way they can do it again themselves, from where
they are. A reference made from the palette's list stays true as the list changes, and is the same text for every visit
to one build, so it stays in the provider's cache.

**Also considered.**

- The list alone, without where the visitor is. It answers how, but not from here: "close the Band sheet first".
- Where the visitor is, written into the instructions. They would change from one turn to the next, and the cache would
  be lost at each.

**How it is held.** Unit tests: the line for where the visitor is, at each room, view, sheet, lesson and scoring; each
turn sent with where the visitor was when they said it; every action in the reference with its place and key; the line
under the input. The end-to-end run reads that line in the panel.

## The Copilot does what a visitor can

14 December 2026.

**Decided.** One more tool, `do_action`, reaches every action of the page by its id, through the same function the
palette, the dock and the keys use, and only when the page offers it at that moment. What only changes how the night is
shown (a sheet, playback, the traces, the camera, the head, the room, the level) is done at once, and the answer says
so. What changes the night (another night of the same sleeper, and the eight things the transport's plus makes happen at
the playhead) becomes a proposal, made as `propose_changes` and `add_event` make theirs, and waits for the visitor.
Another night takes the next night number, by the same rule as the Night sheet's button. Scoring a page is not done for
the visitor: the tool answers why, and the Copilot tutors. Nor is the guided night begun, since a lesson is taken
without the Copilot.

**Why.** A visitor who asks for something to be done wants it done, not described. Going through the page's own actions
keeps the Copilot to what a visitor could do by hand at that moment, so it never reaches a control the page withholds,
such as looking into the head while a night is scored. One tool with an id keeps the tool list short, and the same text
for every call.

**Also considered.**

- A tool for each action. Fifty-four tools would go with every call, and most would never be used.
- Doing at once what changes the night. The night on show would change without the visitor having said yes.

**How it is held.** Unit tests: every action's id in the tool, the tool the same text each time it is made, all that is
done at once passed through the page, nothing done that the page does not offer, another night and each thing at the
playhead as proposals, nothing changed while a night is scored, and no scoring done. End to end: a model on this
computer moves the camera to its next place.

## The Copilot in the fitting room

14 December 2026.

**Decided.** The Copilot's button, its line in the palette and its row in Settings are there in each step of the
fitting room (choosing who sleeps, putting on the band, and the checks before the night) as they are at night, and its
panel lies beside what is on show there, the steps making room for it as the traces do. A conversation carries on from
one room to the other, the panel open. It is told which step the visitor is at, and outside the night it is given no
night: the few minutes of the sleeper sitting awake are not one, so the tools that read or move a night say that none is
on show. It is still not there in a lesson, which is taken without it.

**Why.** The fitting room is where most of what a visitor asks about the sleeper, the band and its fit is decided, and
where a first visitor is most likely to need help. Reading the fitting room's recording as if it were the night would
send the tools a night of a few minutes, with a playhead from another.

**Also considered.**

- The fitting room's recording as the night in view. The tools would find nothing in it, and one that changes the night
  would change the night that waits, at a moment of the recording.
- The Copilot in a lesson too. The lesson has its own words for every step, and two voices at once would teach neither.

**How it is held.** Unit tests: the line for where the visitor is, at each step. End to end: a model on this computer
takes the visitor from a night to the fitting room, the panel stays open beside the checks, and the next question is
sent with the step and with no night on show.

## The Copilot moves the camera

14 December 2026.

**Decided.** A tool, `move_camera`, puts the camera at one of the places of the room on show (in the fitting room the
head and shoulders, the eyes, or the side of the head; in the bedroom the whole bed, the face, or over the shoulder), as
that place frames it, whatever a hand had done. From there it turns it as a hand on the scene does, so many degrees
round and up and so many times nearer, and the stage holds the turn to the limits of the place, as it holds a hand's. It
is done at once, since it changes only how the night is seen. A place in the other room is refused with the places of
the room on show, and nothing is moved before someone has been chosen to look at. The stage hears a turn through the
same kind of request as a place: the workbench asks, and the stage, when it is there, does it.

**Why.** "Show me the face" is a place, not a number of degrees: naming the places lets the Copilot do what the visitor
means without knowing how the room is laid out. A turn on top of a place covers the rest ("from a little higher") within
the same limits a hand has, so the Copilot can never put the camera where a visitor could not.

**Also considered.**

- The look button's next place, through `do_action`. It goes round the places in turn, and cannot be asked for one.
- A position and a target in metres. The model would have to know the room, and could put the camera inside a wall.

**How it is held.** Unit tests: every place of both rooms by what it looks at, a place and a turn passed on as asked, a
place of the other room refused with this room's places, turns kept to their ranges, and nothing moved when no one is
on show. End to end: a model on this computer puts the camera at the whole bed and brings it nearer, and the stage
shows the turn.

## The Copilot proposes plans

14 December 2026.

**Decided.** A tool, `propose_plan`, puts from two to eight steps before the visitor as one proposal: actions of the
page, the camera put at a place, the playhead taken to a moment, and settings changed. Each step is checked when it is
proposed, in order, against the page as the steps before it will leave it (the room on show, the setup), and is named in
the app's own words: the action's title, the look button's words, the clock time, each setting with its new value. One
tap carries them all out. Each step is then done through the page's own hands, as `do_action`, `move_camera`,
`jump_to` and an accepted change would do it, with the control a visitor would use for it ringed while it is used, and
is waited on until the page shows it, the night made again where it was changed. The first step that cannot be done
stops the plan, and the model is told what was done, where it stopped, and why. Stop stops it between steps. Each step
done can then be taken back: the part of the page it changed is put as it was just before it (the setup, the playhead,
the camera's places, the sheet open, the speed, the room, the level), or an action that turns something on or off is
done again. Of two steps done that changed the same thing, only the later can be taken back. What the visitor took
back is told with their next question.

**Why.** "Make her seventy and take me to her first REM period" is one wish. Asked one proposal at a time, the visitor
would accept each in turn while the conversation waited, and could not see the whole before saying yes. A plan shows it
all first, in words the app owns, so nothing the model wrote is on the card. Doing each step with the page's own
controls, lit, shows the visitor how to do it by hand next time. Each step is checked again when it is done, against the
page as it then is, so a plan accepted late cannot do what no longer fits.

**Also considered.**

- One proposal after another. Several taps, and no view of the whole before the first.
- Taking a step back by putting back everything the plan found. It would also undo what the visitor did by hand since.
- Taking back any step in any order. Putting a part of the page back as it was before an earlier step would also undo
  a later step that changed the same part; such a step waits until the later one is taken back.

**How it is held.** Unit tests: the steps named in the app's words, each checked against the page the steps before it
leave (the fitting room's places once it is gone to, no playhead there, a second change on the setup the first made),
what a plan may not hold refused (scoring, a lesson, the Copilot itself, a moment past the night, a value out of range,
a change while the night is scored), the steps done in order with their controls lit, the stop at the first that cannot
be done and between steps when stopped, each kind of step taken back, and in the conversation the visitor's yes, no and
taking back, with what the model is told. End to end: a model on this computer proposes going to half an hour after
lights out, then to the next REM period, then the face; all three are done with the transport and the look button lit in
turn; the camera and the playhead are then taken back.

## The Copilot takes the way to a night

14 December 2026.

**Decided.** The fitting room's steps are actions of the page like any other: going on with the sleeper chosen, back to
choosing, fitting the band, the six things the awake sleeper is asked to do, and good night. Each is offered only at
its own step, is found in the palette there as well, and is done by the step's own function, so the Copilot reaches
them through `do_action` and a plan can hold them. Good night begins the night, so it is a proposal: on its own it comes
as a plan of that one step, and the visitor's yes is the slide. The rest is done at once, as a press would do it. A plan
follows the visitor along the way (who sleeps, the band, the checks, the night) and refuses a step meant for another
moment of it, and taking a step back puts the visitor at the step they were at before it. A choice is written on a card
and in a step by the name its sheet gives it (Kai, Cropped, Every 20 min), not by the value a proposal sends; a step
that changes settings reads "Age becomes 70". Before the night, a step that changes who sleeps lights that sleeper's
card at the first step, and a change of band lights the band step's "Another band", which opens the same sheet as the
dock's Band button at night. A control that comes a moment late, as the page draws the step before, is lit when it comes.

**Why.** The owner asked for the Copilot to do what a visitor can, the sleeper, the band, how it is worn and starting the
night among it, with anything that begins or changes the night left for the visitor to accept. Making the steps actions
gives the palette and the keyboard the same reach, and lets a plan light the very button a visitor would press.

**Also considered.**

- Good night at once, as a step of the way. The slide is there so that a night is begun on purpose; a proposal keeps
  that.
- A tool of its own for the fitting room. Two ways to do the same thing would drift apart; the palette's actions are
  what the visitor has.

**How it is held.** Unit tests: good night proposed as one step only where it is offered, a plan from choosing who sleeps
through to the night with each step named, a step for another moment refused, the steps taken with the page's actions
and taken back by the step they left, and a choice written by its name. End to end: on an expert's first visit, a model
on this computer proposes Kai, going on, the band and good night as one plan; on the visitor's yes the night begins,
and each control is written down as it is lit (Kai's card, then each step's own button); good night taken back puts the
visitor at the checks, with the night not yet begun.

## The Copilot without a key does what the palette does

14 December 2026.

**Decided.** Without a key, the Copilot's panel opens on a conversation, not on its set-up, which is a press away. What
is typed is found among what the page does: the camera's places and the player by their own words (the face, the bed,
faster, slower, play, pause), and everything else by the palette's own matcher, once the words that only make a
sentence of it are set aside ("please", "the", "her"). What is found is done at once, as a press would do it, and
answered in a line saying what was done and where it is done by hand. Another night, what the transport's plus makes
happen, and good night are proposed on the same cards as with a key, and wait for the visitor's yes. "How do I …" is
answered with where the thing is done by hand; any other question is left for a key, and "Explain what's in view" and
the last dream are told in the simulator's own words. Nothing is sent anywhere, and nothing is counted.

**Why.** Everything works without a key, and the owner asked for a Copilot that does what a visitor can and teaches a
beginner the page. Saying where each thing is done by hand teaches the page while it is done.

**Also considered.**

- A matcher that guesses, taking the action most of the words point to. It would do what was not asked for: "show me
  the hypnogram" would begin scoring, which hides the stages. Every word must be found in the action; or, with the
  words that only say what is to be done set aside ("open", "change", "show"), every word left must begin a word of its
  title.
- Lighting each control as it is used, as a plan does. It would hold the command back; the line says where the control
  is instead.
- A small model run in the browser. It would be a download of hundreds of megabytes for what a matcher does.

**How it is held.** Unit tests for each kind of command (a place in each room, the speed at either end, play and pause
only where they change something, start as good night at the checks, the rest by the palette's matcher, what is not
offered said with where it is, how-to and other questions) and for the conversation (done at once with its line, what
is in view in the simulator's words, another night only on a yes, good night planned, lit, done and taken back). End
to end, without a key: "Show the face" frames the face, "faster" changes the speed the transport shows, "next REM"
moves the playhead, a how-to and a question are answered, and another night waits for Accept and is made on it, with
no request to any other origin. Accessibility: the conversation, a change to decide on, a plan to decide on and a plan
carried out, at every window size.
