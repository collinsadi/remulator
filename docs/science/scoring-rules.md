# The scoring rules, as the engine applies them

A sleep laboratory gives every 30 seconds of a night one stage: W, N1, N2, N3 or R. The engine does the same to its own nights,
by rule, from what a scorer could see in the recording: the alpha rhythm, K-complexes and spindles, slow waves, eye movements, the
tone of the chin muscle, arousals. It never reads the hidden state of the sleeper it simulated. So the stage of an epoch and the
picture of that epoch cannot disagree, and each stage comes with the rule that decided it.

The rules are those of the AASM Manual for the Scoring of Sleep and Associated Events. **The manual itself was not read, bought or
quoted for this project.** Every rule below is written in this project's own words, from open sources that restate the manual, and
each names the source it was read in. None of the manual's text, tables or figures is in this repository. Where the open sources
leave a clause unconfirmed, this page says so.

The code is `packages/engine/src/score/labels.ts`. The epoch's length and the stages, with the key that scores each by
hand and the colour it is drawn in, are people's, in `packages/engine/src/species.ts`.

## The sources

Read on 6 December 2026.

| Short name         | What it is                                                                                                                                                                 | Where                                                                                           |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| FAQ                | The AASM's free answers to frequently asked questions about the 2007 manual                                                                                                | https://www.aasm.org/resources/pdf/faqsscoringmanual.pdf                                        |
| Summary v2.0 to v3 | The AASM's free "Summary of Updates" for each version of the manual, 2012 to 2023                                                                                          | Linked from https://aasm.org/clinical-resources/scoring-manual/                                 |
| Tripathi 2008      | Tripathi M. Technical notes for digital polysomnography recording in sleep medicine practice. Ann Indian Acad Neurol 11(2):129-138. A restatement of the 2007 rules, CC BY | https://pmc.ncbi.nlm.nih.gov/articles/PMC2771960/                                               |
| Chylinski 2020     | Chylinski D, et al. Validation of an automatic arousal detection algorithm for whole-night sleep EEG recordings. Clocks & Sleep 2(3):258-272. CC BY                        | https://pmc.ncbi.nlm.nih.gov/articles/PMC7115937/                                               |
| StatPearls         | The chapters "Sleep Study" and "EEG Normal Sleep" on the NCBI Bookshelf                                                                                                    | https://www.ncbi.nlm.nih.gov/books/NBK563147/ and https://www.ncbi.nlm.nih.gov/books/NBK537023/ |

The engine follows the rules in the form they have had since version 2.1 of the manual (2014), which is the form the summaries of
updates give in full. Two differences from the 2007 edition matter here: stage W is scored on alpha or on the eye signs of wake, in
every sleeper; and N2 begins with one spindle, where the first edition asked for a train of them.

## What a scorer can see

The rules speak of things a scorer sees. The engine decides what is visible with these thresholds, which are its own and not the
manual's. Everything is read at one value a second, or from the events of the night with their own times.

| What                     | Counts when                                                                                                                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The alpha rhythm         | Its strength is 0.3 or more of what the usual sleeper shows in relaxed wake. A sleeper whose own alpha is weaker than that (about one in ten) shows none at any time, and is scored by the eye signs instead.                                                                   |
| A K-complex              | A slow wave of 60 microvolts or more as it was drawn; what the trace adds to a slow wave for N3 is not added here. One in a train counts as well as one that stands alone: either marks N2.                                                                                     |
| A spindle                | Half a second or longer and 6 microvolts or more in height.                                                                                                                                                                                                                     |
| A slow wave, for N3      | 75 microvolts or more as it reads on the trace. The engine adds 30 microvolts to the size a wave was drawn with, because the background adds to it (see below). Each wave counts for the part of it that lies in the epoch.                                                     |
| A quick eye movement     | A change of gaze of 3 degrees or more, sideways and upward together. A scorer cannot tell a waking glance from a rapid eye movement of REM by its shape: with low chin tone in the second it starts in it counts toward R, and without, toward wake.                            |
| Slow rolling of the eyes | Any slow eye movement, whatever its size, from its start to its end.                                                                                                                                                                                                            |
| Low chin tone            | No more than 1.7 times the level the chin falls to when it is slack, as it is in REM (`muscle.rem`, 0.6 µV). The level is the sleeper's and is known from the start: it is not measured over the night, so that nothing that happens later can change what is scored before it. |
| An arousal               | 3 seconds or longer, not in the first 10 seconds of the record, with no sign of wake in the 10 seconds before it and 10 seconds or more since the last arousal ended, scored or not. Only an arousal that is scored counts in the rules.                                        |
| Tied to an arousal       | A K-complex during which an arousal starts, or whose end comes less than a second before one starts. It then counts for nothing: it does not begin N2 and does not speak against R. A spindle is never tied.                                                                    |
| Rolling after an arousal | The eyes roll at some time between the start of the arousal and 20 seconds after that start. A roll already under way as the arousal starts counts.                                                                                                                             |
| An event's place         | An event belongs to the epoch, and to the half of an epoch, in which it starts.                                                                                                                                                                                                 |

**The signs of wake.** In a sleeper who shows alpha, a second shows wake if the eyes are open or the alpha rhythm is visible. In one
who does not, wake is read from the eyes alone. The night begins awake. A quick eye movement while the chin is not slack says wake.
The start of a slow rolling of the eyes, a vertex wave, a spindle that counts, a slow wave of 60 microvolts or more (tied to an
arousal or not), or a quick eye movement with the chin slack, as in REM, says sleep. The signs are taken in the order of their
times, and a second shows what the last sign up to its end says. A second in which the eyes are open shows wake whatever else
starts in it, and the sleeper then stays awake until the next sign of sleep. A roll says sleep once, as it starts: a quick eye
movement while the eyes are still rolling wakes the sleeper until the next sign of sleep. So a stretch of wake with the eyes closed
and still is missed in such a sleeper, as it would be by a scorer.

**A slow wave is judged as it reads on the trace.** The rule for N3 speaks of the size of a wave as measured on the recording. On
the frontal channel of the lab montage a wave reads about 30 microvolts larger than the engine drew it in light sleep, and more in
deep sleep, because the ongoing activity adds to it. With the drawn size, an automatic stager trained on human scoring called N3 a
third of the epochs the engine had called N2. `docs/decisions.md` has the measurement.

## The rules

Each rule has the number the engine reports with a stage (the `rules` of a night's truth).

| No. | Stage | The rule, in this project's words                                                                                                                                                                                                                                                                       | Read in                          |
| --- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
|     | all   | Sleep is scored in consecutive epochs of 30 seconds from the start of the recording. An epoch that holds more than one stage takes the one that fills most of it.                                                                                                                                       | Tripathi 2008; StatPearls        |
| 0   | W     | More than half the epoch (more than 15 of its seconds) shows the signs of wake: the alpha rhythm, or the eye signs of wake, or both.                                                                                                                                                                    | Summary v2.1; Tripathi 2008      |
| 1   | N1    | The signs of wake fill half the epoch or less, and nothing yet marks another stage. Later epochs stay N1 until something does.                                                                                                                                                                          | Tripathi 2008; Summary v2.1      |
| 2   | N1    | An arousal has interrupted N2 or N3: the record after it is N1 until a spindle, or a K-complex that is not tied to an arousal.                                                                                                                                                                          | Summary v2.0; Summary v2.1       |
| 3   | N2    | N2 begins with a K-complex not tied to an arousal, or a spindle, in the first half of the epoch or the second half of the one before.                                                                                                                                                                   | Summary v2.1; FAQ                |
| 4   | N2    | N2 goes on from an epoch of N2, with K-complexes and spindles in the epoch or without, as long as no arousal has come since the last one.                                                                                                                                                               | Tripathi 2008; Summary v2.1      |
| 5   | N2    | The first epoch that follows N3 and no longer meets its rule is N2, if no arousal has come and the epoch is not W or R.                                                                                                                                                                                 | Summary v2.1                     |
| 6   | N3    | Slow waves (more than 75 microvolts peak to peak over the front of the head) fill a fifth of the epoch or more.                                                                                                                                                                                         | Tripathi 2008; FAQ; Summary v2.1 |
| 7   | R     | Definite R: quick eye movements with low chin tone at the time of them, low chin tone for more than half the epoch, and no K-complex or spindle in it. Nothing else in the epoch, an arousal or rolling eyes, takes definite R away.                                                                    | Summary v2.1; Tripathi 2008      |
| 8   | R     | R runs on into an epoch without eye movements while chin tone stays low for more than half of it, no K-complex or spindle starts in its first half, and no arousal in it is followed by rolling eyes. An arousal alone does not end R.                                                                  | Summary v2.1                     |
| 9   | R     | R reaches back from a definite R epoch, one whole epoch at a time, over N1 and N2 (see below).                                                                                                                                                                                                          | Summary v2.1; FAQ                |
| 10  | N2    | R ends when a K-complex or spindle comes: in the first half of an epoch R ran into, which is then N2; or late in an epoch of R, and the next is N2. (An epoch R runs into holds no eye movement that counts toward R with its chin slack for most of it, or it would have been judged alone.)           | Summary v2.1; FAQ                |
| 11  | N1    | R ends when chin tone is low for half the epoch or less, or when an arousal is followed by rolling eyes. N1 epochs after it carry this rule until something shows another stage.                                                                                                                        | Summary v2.1                     |
| 12  | N2    | With low chin tone, quick eye movements and K-complexes or spindles in one epoch: the time between two K-complexes or spindles that follow each other with no quick eye movement that counts toward R between them is N2, and the rest is R. With more than 15 seconds of N2 it is N2, and hands on N2. | Summary v2.1                     |
| 13  | R     | The same epoch with 15 seconds of N2 or fewer: it is R, and counts as definite R.                                                                                                                                                                                                                       | Summary v2.1                     |

**The order.** An epoch is first judged alone. It is W (rule 0) if wake shows in more than 15 of its seconds; if not, N3 (rule 6) if
slow waves fill a fifth of it; if not, and chin tone is low in more than 15 of its seconds and a quick eye movement counts toward R,
it is R by rule 7 or 13, or N2 by rule 12. The other epochs are then taken in order of time, each from what sleep was as the epoch
before ended. Rule 9 comes last, and may turn N1 or N2 into R.

**Inside an epoch of light sleep.** Sleep is N2 from the start of a K-complex or spindle until the start of the next arousal, and N1
from an arousal until the next K-complex or spindle. The epoch is N2 if N2 fills more than 15 of its seconds and N1 if not. If N2
began inside the epoch it carries rule 3. If N2 came into it from the epoch before, it carries rule 5 after an N3 epoch in which no
arousal started, rule 4 after N2, rule 10 after R, and rule 3 after an epoch of N1 or W in which a K-complex or spindle began it
late, or an N3 epoch in which an arousal started and a K-complex or spindle then began N2 again. An N1 epoch carries rule 2 once an
arousal has interrupted N2 or N3, rule 11 once R has ended without a K-complex or spindle, and rule 1 otherwise: at sleep onset,
after a W epoch, and once an epoch has ended in N2.

**What an epoch hands on.** Sleep after a W epoch starts as N1; a K-complex or spindle in the second half of the W epoch, after its
last second of wake, has already begun N2, and an arousal after it in the same epoch is not looked at. Sleep after an N3 epoch goes
on as N2. If an arousal starts in the N3 epoch, sleep leaves it as N1, until a K-complex or spindle begins N2 again. A definite R
epoch hands on R. A K-complex or spindle after its last eye movement hands on N2, and an arousal after that interrupts it as
anywhere (N1 by rule 2). An arousal after its last eye movement that is followed by rolling eyes hands on N1 by rule 11. An epoch R
ran into hands on N2 if a K-complex or spindle starts anywhere in it.

**The reach of rule 9.** R reaches back from a definite R epoch over the epochs before it, one whole epoch at a time. It stops at
the first epoch that is W, N3 or already R; in which chin tone is low for 15 seconds or fewer; in which a K-complex, a spindle or an
arousal starts; in which the eyes roll in any second; or that follows an epoch with a K-complex or spindle in its second half, where
N2 began or went on. It does not start if the first event of the definite R epoch is a K-complex, a spindle or an arousal.

**What a later event can change.** An event at some moment changes no signal, no event and no value of a track before that moment.
Of the stages, it can change the epoch it falls in, and the epochs rule 9 had reached back over from there: a sleeper who is woken
before the first rapid eye movement comes was never seen in REM, so the quiet epochs just before are not scored R. No other stage
before the event changes. The engine's tests ask for exactly this, over sounds made throughout two nights.

An arousal is an abrupt change of the EEG to faster activity (alpha, theta or faster, but not spindles) that lasts 3 seconds or
more after 10 seconds or more of sleep; in R it also needs chin tone to rise for a second or more (Chylinski 2020; Tripathi 2008).
The scoring tests the 3 seconds and the 10 seconds of sleep. The rise of chin tone in R holds by the way arousals are made, and is
not tested. Sleep onset is the start of the first epoch that is not W (Tripathi 2008).

## Breathing events

A scorer also marks breathing that stops or grows shallow. The engine marks its own by the same two rules (Summary v2.0, VIII,
Part 1, C and D; FAQ, R.5, R.9, R.10 and R.13):

| Event    | The rule, in this project's words                                                                                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apnea    | The peaks of the thermal airflow sensor's signal drop by 90 % or more from where they were before the event, for 10 seconds or more. Obstructive if the effort to breathe goes on through it; central if there is none; mixed if there is none at first and it returns. |
| Hypopnea | The peaks of the nasal pressure signal drop by 30 % or more, for 10 seconds or more, and the oxygen falls by 3 % or more from where it was before the event, or the event ends with an arousal.                                                                         |

**How the engine applies them.** An event is made in the sleeper (a throat that closes or narrows, an effort that stops or wanes)
and written into the breaths. What is listed among a night's events is what a recording shows: an event runs from the first breath
that is short of air to the first that is not, and it is listed only if the rule counts it. One that an arousal cut short before
ten seconds had passed is not listed; nor is a shallow stretch that ends with no arousal and takes less than 3 % off the oxygen.
The fall of oxygen is taken where the engine knows it exactly, at the lungs, some twenty seconds before a fingertip shows it. Each
event says which kind it is, how much air was left, how far the oxygen fell and whether an arousal ended it. The index of a night
is its counted events for each hour of sleep.

Where one event follows another and breathing is never steady, the breaths between events serve as the baseline (the FAQ's answers on breathing events). The
classes of severity (mild 5 to 15 events an hour, moderate 15 to 30, severe more than 30) are not scoring rules: they are those of
the AASM's fact sheet on obstructive sleep apnea (https://aasm.org/resources/factsheets/sleepapnea.pdf).

**How it is checked.** `packages/engine/tests/breathing.test.ts` holds each kind of event to what it should show. A second scorer,
in Python (`tools/validate/src/remulator_validate/breathing.py`), reads a recording alone (the two airflow signals, the oximeter,
the stages and the marks of arousals), applies the two rules, and must count within 15 % of the events that were made
(`conditions.apnea.index_recovered`).

## Limb movements

A leg movement is scored on the EMG of the shin (Stefani and others 2017, BMC Neurol 17:42, which restates version 2 of the
manual; FAQ, M.3 to M.5):

| What         | The rule, in this project's words                                                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Movement     | It begins when the EMG rises 8 microvolts above its resting level, ends when it has stayed within 2 microvolts of it for half a second, and lasts from half a second to ten. |
| One, not two | Movements of the two legs that begin within five seconds of each other are one.                                                                                              |
| Series       | Four or more movements, each from 5 to 90 seconds after the one before, begin to begin.                                                                                      |

The engine lists every leg movement it makes, and a night's figures count those that belong to a series, for each hour of sleep.
A second reader, in Python (`tools/validate/src/remulator_validate/bodily.py`), applies the rule to the two leg channels of a
recording and must count within a fifth of them (`conditions.limbs.index_recovered`).

**The chin in REM sleep** is not a scoring rule but a published measure (Frauscher and others 2012, Sleep 35:835): REM sleep is
cut into stretches of three seconds, and the share of them in which the chin's EMG is at twice its background is counted. In REM
sleep behaviour disorder it is 18 % or more. The same reader takes it from the chin channel of a recording.

## What the engine leaves out, for now

- **Major body movements.** The rule for an epoch that movement hides is not applied. A change of position is short in a healthy
  sleeper and does not hide half an epoch.
- **Epochs with three or more stretches of different stages.** A rule for these was added in version 2.3; its text is in no open
  source, and the engine gives such an epoch the stage that fills most of it.
- **The length of a slow wave.** The rule for N3 speaks of waves of 0.5 to 2 Hz. Slow waves are made 0.6 to 2 seconds long, so the
  scoring does not test it.
- **Part of an epoch before definite R.** R reaches back over whole epochs only. An epoch whose last K-complex or spindle comes in
  its first half stays N2, though most of it lies after that.
- **Of breathing:** arousals that follow rising effort without an apnea or a hypopnea, hypoventilation and Cheyne–Stokes
  breathing. The engine makes none of these.

## What could not be confirmed without the manual

- Whether "for most of the epoch" belongs to the rise of chin tone that ends R (rule 11). The engine applies it.
- The wording, since version 2.6, of what follows an arousal that interrupts R.
- Whether every definition taken from the 2007 restatement (K-complex, spindle, vertex sharp wave, sawtooth wave, the two kinds of
  eye movement, low chin tone) still reads the same in version 3. The free summaries record no change to them, and they list key
  changes only.
- The positions of the two eye electrodes in the AASM's own words. They are read from Tripathi 2008 and from the summary of
  version 2.4; one StatPearls chapter prints them the other way round.

## How it is checked

- `packages/engine/tests/score.test.ts`: every epoch has a stage and the rule that decided it; spindles and slow waves fall in
  NREM sleep and rapid eye movements in REM; the same night is scored the same.
- **The rules are applied twice.** A second implementation, in Python, was written from this page alone before the engine's code
  was read, and then brought to exact agreement with it. Where the two differed, either this page was unclear and was made
  clearer, or the engine was wrong and was mended. The validation suite scores 200 nights both ways and requires the same stage and
  the same rule for every epoch (`night.rules.second_reading`).
- An automatic stager trained on human scoring stages the simulated recordings, and its agreement with the engine's stages is a row
  of the validation suite (`night.stager.*`). It is necessary and not sufficient: the stager forgives a great deal.
