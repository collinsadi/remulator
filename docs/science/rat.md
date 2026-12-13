# A laboratory rat

Remulator has a sleeper of another kind: a laboratory rat, an adult male Sprague-Dawley, kept on 12 hours of light and 12
of dark. It is made from the command line: its day, its stages, and its recording through a tethered implant or a
telemetered one. The Studio shows its day on a bench of its own.

A rat is not a small person. It is nocturnal, and sleeps about half of the day in hundreds of short bouts, most of them in
the light. There is no one sleep period to call a night, so a rat's recording is a day, counted from lights-on.
Laboratories score it in three states, wake, NREM and REM, in short epochs: four seconds here, the epoch of the open
recordings of rats. The epoch, the three stages and what a rat's recording is counted from are the rat's, as a species
beside people (`packages/engine/src/species.ts`).

## How a day is made

The day is made of two kinds of stretch.

- **Long wake.** A wake of over five minutes: the rat is up and about. There are a few in the light and many in the dark.
- **Cycling.** Between two long wakes the rat cycles: a bout of NREM, which ends in REM or in a brief wake; a bout of REM,
  which ends in a brief wake; a brief wake, which leads back into NREM. A stretch of cycling lasts over an hour in the
  light and under half an hour in the dark.

The split between the two kinds of wake, at five minutes, is Simasko and Mukherjee's (2009). How long each kind of bout
lasts, and how long a stretch of cycling goes on, depends on whether the lights are on. NREM bouts last longer under more
sleep pressure. In the light, a stretch of cycling also lasts longer under more pressure, so the rat sleeps most soon
after lights-on; in the dark the clock keeps it up whatever the pressure.

**REM is a chance.** Each bout of NREM may end in REM. The chance is small just after the last REM and grows with the
NREM since, so that REM comes about every ten minutes of cycling; sleep pressure holds it off, and the body clock makes
it likeliest late in the light. So REM falls late in the light, as in rats.

**Sleep pressure** rises in wake and falls in NREM. It sets how deep NREM is: its slow waves are largest at lights-on,
after the long wakes of the dark, and smallest at the end of the light.

**Marks beside the stages.** The seconds before REM, in which a rat's cortex shows spindles while theta has begun in the
hippocampus, are marked as the intermediate stage: a stage of the rat's own, longer early in the light. Each wake is
marked brief or long.

**Breaths.** The rat breathes 87 times a minute awake, as adult rats awake in the light do in a plethysmograph (Roberts
and Huckstepp 2023); less often in NREM sleep and as often in REM, with breaths smaller asleep (Stephenson and others
2001, its abstract); and its breaths vary least in NREM (Kinkead and others 2009, its abstract) and most in REM. How
much less often, how much smaller and how much more they vary are not in what was read: they are stand-ins, in those
directions. The rate settles to each state's over some seconds. The breaths are not in the recording: they move the
rat's flank in its cage.

## Its signals

Three signals are made from the day, 256 samples a second, four seconds at a time.

- **The cortex under two screws**, one over the frontal cortex and one over the parietal, each read against a third over
  the cerebellum. A background whose power falls off above a few hertz; in NREM, slow waves that grow with its depth,
  larger at the front. The backgrounds under the two screws are alike, not the same.
- **Theta**, the hippocampus's rhythm heard through the cortex above it, in REM and while the rat is up and about: at 6.8
  and 7 Hz, inside the 6 to 9 Hz that laboratories score as theta. It is larger at the back.
- **Spindles** in NREM: bursts of 10 to 16 Hz lasting 0.4 to 2 s, centred near 14 Hz, about 8 a minute, largest at the
  front. In the intermediate stage they come as a train while theta begins.
- **The neck**, between two wires in its muscles: busy while the rat is up and about, quieter in a brief wake, quieter
  still in NREM, and slack in REM, when twitches break through and the heartbeat shows.
- **The heart**, which beats at a rat's rate for each state: slowest in NREM, faster in REM, fastest in the dark's wake.

How large each of these is, state by state, is set against three recorded days of real rats (below).

## The implant and its file

The tethered implant's amplifier filters the EEG from 0.1 to 40 Hz and the EMG from 10 to 100 Hz, and samples both 256
times a second. The screws are 2 mm ahead of bregma and 2 mm behind it, each 2 mm from the midline. An implant is a file
of data, as a person's device is (`packages/engine/src/rat/implants/`), and [devices.md](devices.md#implants-for-a-rat)
lists each with where each of its figures was found. A day is written as EDF+, in records of a second: the implant's
signals, and the lights going on and off as annotations. A day is 135 MB through the tethered implant, with its three
signals, and 91 MB through the telemetered one, with two. Any four seconds can be made on their own, and agree with the
day played through.

A rat on a tether pulls on it at times while it is up and about, and the screws see a slow swing: a tug. Tugs come in a
long wake only, about 53 an hour of it, likelier in a second in which the neck is busier. Each lasts one to three
seconds, as the transients of a tethered rat do (Kalinichev and others 2026), and swings at 1 to 4 Hz at both screws;
most go past the amplifier's range of ±1000 µV and are cut off there. Their size and how often they come are not
published: their rate is set so that the share of epochs a detector leaves out as broken falls among the recorded
days'. The neck's wires are left alone, and an implant that is not tethered has no tugs.

A rat can be recorded by radio instead (`--implant rat-telemetered`): a transmitter under the skin, with no cable to
tug (Lundt and others 2016). Its one EEG channel reads a screw over the frontal cortex against one over the parietal
cortex, 1.1 mm ahead of bregma and 3 mm behind it (Gradwohl and others 2015), so it holds what differs between the two.
The transmitter passes 1 to 50 Hz within ±1.25 mV, and the laboratory's filters leave the EEG from 1 to 40 Hz and the
neck's EMG from 10 to 50 Hz.

## How it is scored

Twice. **The truth:** each epoch of four seconds takes the state the rat was in for most of it; where two states share
an epoch evenly, the one it ends in. **The rules:** a laboratory's, applied to what a scorer sees in the recording and
never to the rat's hidden state. What they read is kept a second at a time: the neck's tone; the power at the parietal
screw in the slow waves' band, 0.5 to 4 Hz, and in theta's, 6 to 9 Hz; and the spindles. Each epoch is scored from its
own four seconds alone, by the first rule that holds:

| Rule | Stage | When                                                                             | As in                                                  |
| ---- | ----- | -------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 0, 1 | W     | the neck's tone is raised for more than half the epoch (0 where theta also runs) | Miladinović and others 2019; Benington and others 1994 |
| 2    | NREM  | theta is weak beside the slow waves                                              | Benington and others 1994; Miladinović and others 2019 |
| 3    | NREM  | theta runs, but spindles still come: the stage before REM                        | Wei and others 2019, who count it as NREM              |
| 4    | REM   | theta runs, and the neck is slack for more than half the epoch                   | Wei and others 2019; Benington and others 1994         |
| 5    | W     | theta runs, and the neck is neither slack nor raised for long                    | this project's                                         |

Raised is over 1.5 times the neck's tone in NREM sleep, and slack under 0.6 times it: a scorer draws these lines for each
animal, and where they fall here is this project's. Theta runs where its power is over 0.7 times the slow waves': in a
long wake it has about three-quarters of their power, in the recorded days of real rats as in this one. The
file holds no stages: `--scored` writes the rules' stages, each with its rule, and `--evidence` what the rules read.

Over twenty days the rules give 99.3 % of epochs the true stage, a kappa of 0.99. A published rule-based scorer of rats
agrees with two experts' consensus at 0.91 on these three stages (Wei and others 2019), and two raters with each other
at 0.89 (Neckelmann and others 1994); the rules here read what the signals are made from. They miss at the edges of
bouts, where a wake of two or three seconds raises the neck for half an epoch or less, and in the first epoch of REM,
where the last spindle of the stage before it still reaches. The rules are applied again in Python, by other code, to
what `--evidence` writes, and give every epoch the same stage and rule.

## From the command line

```sh
npm run rat -- --seed 7 --edf day.edf --hypnogram day.csv --truth truth.csv --scored scored.csv
```

`day.edf` is the recording. `day.csv` has one row an epoch: its time of day, its stage (`W`, `NREM` or `REM`), and
whether it is in a long wake, in the intermediate stage, and in the light. `truth.csv` has what no scorer sees: the sleep
pressure and how deep NREM was. `scored.csv` has the stage the rules give each epoch, and the number of the rule. The
same seed gives the same day.

## In the Studio

The rat is the card set apart below the six people on the Studio's Sleeper sheet, and its day has a bench of its own.
Its ribbon is the 24 hours from lights-on, in rows of wake, REM and NREM as the rules score them, with the hours of
light on a lighter ground, and the rule that scored the epoch on show is written over the traces. Its page of traces is
one epoch of four seconds, longer at the faster speeds, with the spindles, the neck's twitches and a tether's tugs
marked over it; the EEG is drawn with positive up, as rodent recordings are shown, and can be drawn smaller or larger.
The Day sheet gives another day, its number and when the lights come on; the Implant sheet the tethered implant or the
telemetered one; the Files sheet the recording as EDF+ and the three tables above, made in the browser. Pressed, the
stage, a channel's label or a mark says what it is in a rat's words, a mark with its time on the day's clock and how
long it lasts; a control held, or asked about with a question mark, says what it does to a day. A link to a day opens
the same day at the same moment.

Above the day stands its cage, drawn in the browser: a clear tub of aspen chips under a wire lid that holds the food
and the water bottle. A tethered implant's cable comes down through the lid from a swivel on an arm above, to a plug on
a cap of acrylic on the rat's head; a telemetered implant has no cable, and the tub stands on the receiver that hears
it. The room's lamps light the cage while the day's lights are on. While they are off, a dim red lamp does, as a
laboratory looks in on its rats at night: a rat sees little of dim red light.

The rat in the cage is as its day has it at the playhead. In a long wake it is up on its feet with its eyes open;
woken for a moment, it opens its eyes where it lies, and the stage is said as "Awake, briefly". In NREM sleep it lies
curled up low on its belly, its legs folded under it, its head down and round against its flank and its tail around
it; in REM sleep it lies slack, sunk a little to one side, its head dropped to the floor, and its head and whiskers
twitch as its neck's EMG does. Its flank rises and falls with each of its breaths. It is an albino rat, white with ruby
eyes, and pink where it is bare, as Sprague-Dawley rats are. Its body is the skin and skeleton of DeepMind's virtual rodent (Merel and others 2020), posed here, with its coat,
eyes and whiskers drawn on it by rule.

## Checks

`npm run validate -- --suite rat` makes twenty days and holds them against published figures for laboratory rats: the
shares of wake, NREM and REM in the light and the dark (Gradwohl and others 2015, adults), the bouts of NREM and REM
scored in epochs of 12 s (Lo and others 2023), the commonest length of the NREM-REM cycle in the first eight hours of the
light (Trachsel and others 1991), and the hour about which each state gathers (Vivaldi and others 1994). Three of the
days are recorded and read back from their files with MNE-Python: theta's peak (Wei and others 2019), spindles as YASA
finds them (Yang and Eschenko 2026; Ficiarà and others 2025), the heart's rate in REM from the heartbeat in the neck (Va
and others 2025), and the slow waves of NREM: above the day's mean in the first hour of the light and below it in its
last three, as Stenvers and others (2016) describe them. The twenty days are also scored by the rules, and scored again
in Python. The report is in
[`docs/validation/rat/`](../validation/rat/report.md). These rows hold published figures, and those read only in an
abstract are marked so. Twenty more hold the three recorded days against recorded days of real rats.

## Held against recorded days

The size of the rat's signals is set against three recorded days of real rats, and held there. The days are from an
open dataset of adult male Sprague-Dawley rats, each with two screws over the cortex and two wires in the neck, scored
by hand in epochs of four seconds (Ellen and Dash 2021, on Zenodo under CC BY 4.0): each is its rat's day nearest the
middle of the dataset's forty by its shares of each state. They were downloaded, measured and deleted; the numbers are
in [`tools/validate/reference/rats/`](../../tools/validate/reference/rats/README.md).

The same code measures a real day and a simulated one. Each epoch is a long wake, a brief wake, NREM or REM, by its stage
alone, and an epoch with a clipped, flat or wild channel is left out. Then come the share so left out, each screw's
power in four bands, how alike the two screws are, the spread of the neck's EMG, and in REM the heartbeat and the
twitches. Twenty of these are rows: for each, the median of the rat's three recorded days lies between the least and
the greatest of the real three.

| Measure                                                                  | Real days                                        | The rat                      |
| ------------------------------------------------------------------------ | ------------------------------------------------ | ---------------------------- |
| The neck's EMG in a long wake, a brief wake, NREM and REM                | 14.6–38.8, 10.4–16.4, 2.28–4.12 and 1.34–3.48 µV | 19.4, 11.6, 3.03 and 1.96 µV |
| The EEG at 1 to 4 Hz in NREM, at the screw where it is greater           | 1,580 to 4,130 µV²                               | 2,490 µV²                    |
| The EEG at 6 to 9 Hz in REM, at the screw where it is greater            | 727 to 1,040 µV²                                 | 819 µV²                      |
| The EEG's background at 15 to 25 Hz in a brief wake and in REM           | 28.0–33.4 and 33.6–58.7 µV²/Hz                   | 29.7 and 41.6 µV²/Hz         |
| Epochs of REM in which the heartbeat shows, and its height               | 0.55–0.67 of them; 4.5–12.5 µV                   | 0.62; 5.7 µV                 |
| Twitches a minute of REM, over four and over six times the epoch's level | 3.0–18.5 and 0.6–3.6                             | 5.0 and 1.6                  |
| Epochs left out as broken: a channel clipped, flat or wild               | 0.95 to 11.9 %                                   | 2.3 %                        |

All twenty are in the report. Set from them: the background of wake and of sleep, each a level and a knee fitted to
the days' median spectra; the power of the slow waves, of theta and of the spindles; how alike the two screws are; the
neck's tone in each state and how much an active rat's swells; the heartbeat's height; and the twitches' rate and size.
Each is marked on the parameters page as tuned to these rows.

What three days cannot settle is kept, and said:

- **Which screw holds more of each rhythm.** The rat has theta larger at the parietal screw, and the slow waves and
  spindles at the frontal. The files do not say where their screws and their reference were, and in two of the three
  days theta is larger at the channel named frontal. So the rows read each rhythm at the screw where it is greater.
- **NREM at the parietal channel.** In two of the days it holds as much power at 6 to 9 Hz as at 1 to 4 Hz. The rat's
  NREM has no such hump.
- **The heart's rate.** The real hearts beat 294 to 319 a minute in REM, as the suite's detector finds them in the neck.
  The rat's beat 341, from the rates read for female Wistar rats (Va and others 2025).
- **The shares.** Over the forty days, the real rats spend a median 29 % of the light awake, 62 % in NREM and 10 % in REM,
  and 68 %, 29 % and 3 % of the dark. The rat, held to Gradwohl and others (2015), spends 43 %, 49 % and 9 % of the light
  and 63 %, 33 % and 3 % of the dark: more of the light awake than these rats' median, and inside their range in every
  state.

## What is not known

- **The sizes.** No paper read gives the size of a rat's EEG at a skull screw, or of its neck's EMG at a wire, state by
  state. They are set against three days of three rats, which differ from each other by up to three times in some
  measures: the rat lies between them, not on any one of them.
- **The wake's bouts.** Lo and others (2023) give mean bouts of wake of 4.4 min in the light and 9.8 min in the dark,
  scored in epochs of 12 s. With shares near Gradwohl's, a count in which each bout of NREM follows a wake or a REM
  cannot give both these and the same paper's NREM bouts of 1.4 to 1.6 min: in the light, wake would have to be 58 % of
  it or more. How the paper counted is not in what was read. The rat's wake bouts, in the same epochs, average 1.5 min in
  the light and 2.6 in the dark, and have no target.
- **How closely each state keeps to its hour.** Vivaldi and others give vectors of 0.22 for wake and NREM and 0.36 for
  REM, a strong contrast between light and dark. Gradwohl's shares, read in full, have a weaker one: as a plain step
  between light and dark they give vectors near 0.06 for wake and 0.07 for NREM. The rat's are 0.13 for wake, 0.12 for NREM and
  0.36 for REM.
- **Twitches.** In infant rats, the twitches of the neck in REM fade by the third week (Cui and others 2019). In adults, a
  scoring rule names occasional short bursts of activity in REM (Wei and others 2019), but no paper read says how often
  they come. How many the recorded days hold depends on where the line is drawn: 3 to 18 a minute over four times an
  epoch's level, 0.6 to 3.6 over six times. The rat's are set so that both counts fall inside these.
- **How large the slow waves are, hour by hour.** No source read gives a rat's slow-wave activity at lights-on or at the
  end of the light as a number: the papers that measure it plot it. So the rows hold only what Stenvers and others (2016)
  say in words, highest at the start of the light and lowest at its end; the rat's are 128 % and 93 % of the day's mean.
  The one table found gives whole periods (Martelli and others 2012, Table 5, eight adult male Sprague-Dawley rats): NREM
  sleep's delta power is 102.4 ± 0.5 % of the 24-h mean in the light and 93.1 ± 1.4 % in the dark. The rat has it the
  other way, 90 % and 115 % over its three recorded days: its sleep pressure has no clock of its own, and the dark's NREM
  comes after more wake. A slower build of the slow waves in each bout would narrow the gap but flatten their fall
  through the light, and no source read gives either. The pressure's time constants and that build are tuned to the two
  rows.
- **The intermediate stage's length** is from a paper located but not yet read (Topchiy and Kocsis 2025).
- **How a rat breathes asleep.** How much less often it breathes in NREM, how much smaller its breaths are in NREM and in
  REM, and how much their rate wanders in each state are stand-ins in the directions that two abstracts give (Stephenson
  and others 2001; Kinkead and others 2009); neither text could be opened. The breaths only move the rat that is drawn:
  nothing is measured from them.
- **Theta and sleep.** Waking theta slows after sleep, and REM's does not (Kaya and others 2026, its abstract). The rat's
  theta keeps one frequency in each state.
- **The heart.** The rates by state are from female Wistar rats (Va and others 2025), the only ones by state that were
  read. The recorded rats' hearts, male Sprague-Dawley, beat 294 to 319 a minute in REM.
- **The bouts' and the stretches' lengths** are tuned to the rows above. The figures first used for them are not in the
  abstract of the paper they were taken from, and its text could not be opened.

Every number of the rat is on [the parameters page](parameters.md), each with its source, or with the figure it is tuned
to.
