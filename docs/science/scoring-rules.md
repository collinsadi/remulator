# The scoring rules, as the engine applies them

A sleep laboratory gives every 30 seconds of a night one stage: W, N1, N2, N3 or R. The engine does the same to its own nights,
by rule, from what a scorer could see in the recording: the alpha rhythm, K-complexes and spindles, slow waves, eye movements, the
tone of the chin muscle, arousals. It never reads the hidden state of the sleeper it simulated. So the stage of an epoch and the
picture of that epoch cannot disagree, and each stage comes with the rule that decided it.

The rules are those of the AASM Manual for the Scoring of Sleep and Associated Events. **The manual itself was not read, bought or
quoted for this project.** Every rule below is written in this project's own words, from open sources that restate the manual, and
each names the source it was read in. None of the manual's text, tables or figures is in this repository. Where the open sources
leave a clause unconfirmed, this page says so.

The code is `packages/engine/src/score/labels.ts`.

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
manual's:

| What                 | Counts when                                                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The alpha rhythm     | Its strength is 0.3 or more of the sleeper's own in relaxed wake. About one sleeper in ten shows little or none, and is scored by the eye signs instead.        |
| A K-complex          | A slow wave of 60 microvolts or more. One in a train counts as well as one that stands alone: either marks N2.                                                  |
| A spindle            | Half a second or longer and 6 microvolts or more in height.                                                                                                     |
| A slow wave, for N3  | 75 microvolts or more as it reads on the trace. The engine adds 25 microvolts to the size a wave was drawn with, because the background adds to it (see below). |
| A rapid eye movement | 3 degrees or more.                                                                                                                                              |
| Low chin tone        | No more than 1.8 times the fifth percentile of the night's chin tone.                                                                                           |
| An arousal           | 3 seconds or longer, after 10 seconds or more of sleep.                                                                                                         |
| Tied to an arousal   | A K-complex or spindle whose end comes no more than a second before the arousal starts.                                                                         |

**A slow wave is judged as it reads on the trace.** The rule for N3 speaks of the size of a wave as measured on the recording. On
the frontal channel of the lab montage a wave reads 29 microvolts larger than the engine drew it in light sleep, and more in deep
sleep, because the ongoing activity adds to it. With the drawn size, an automatic stager trained on human scoring called N3 a third
of the epochs the engine had called N2. `docs/decisions.md` has the measurement.

## The rules

Each rule has the number the engine reports with a stage (the `rules` of a night's truth).

| No. | Stage | The rule, in this project's words                                                                                                                                                                                           | Read in                          |
| --- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
|     | all   | Sleep is scored in consecutive epochs of 30 seconds from the start of the recording. An epoch that holds more than one stage takes the one that fills most of it.                                                           | Tripathi 2008; StatPearls        |
| 0   | W     | More than half the epoch shows the alpha rhythm, or the eye signs of wake (blinks, the eyes open), or both.                                                                                                                 | Summary v2.1; Tripathi 2008      |
| 1   | N1    | In a sleeper who shows alpha: it has given way to low, mixed activity for more than half the epoch. In one who does not: from the first slow rolling of the eyes. Later epochs stay N1 until something shows another stage. | Tripathi 2008; Summary v2.1      |
| 2   | N1    | An arousal has interrupted N2: the record after it is N1 until a K-complex or spindle that is not tied to an arousal.                                                                                                       | Summary v2.0; Summary v2.1       |
| 3   | N2    | N2 begins with a K-complex not tied to an arousal, or a spindle, in the first half of the epoch or the second half of the one before.                                                                                       | Summary v2.1; FAQ                |
| 4   | N2    | N2 goes on through epochs without K-complexes or spindles, as long as no arousal has come since the last one.                                                                                                               | Tripathi 2008; Summary v2.1      |
| 5   | N2    | Epochs that follow N3 and no longer meet its rule are N2, if no arousal has come and the epoch is not W or R.                                                                                                               | Summary v2.1                     |
| 6   | N3    | Slow waves (0.5 to 2 Hz, more than 75 microvolts peak to peak over the front of the head) fill a fifth of the epoch or more.                                                                                                | Tripathi 2008; FAQ; Summary v2.1 |
| 7   | R     | Definite R: rapid eye movements, low chin tone at the time of them and for most of the epoch, and low, mixed EEG with no K-complexes or spindles.                                                                           | Summary v2.1; Tripathi 2008      |
| 8   | R     | R goes on without rapid eye movements while chin tone stays low, the EEG keeps no K-complexes or spindles, and no arousal has come.                                                                                         | Summary v2.1                     |
| 9   | R     | R reaches back from a definite R epoch over the sleep joined to it, as far as chin tone is low and there is no K-complex or spindle, no arousal, and no slow eye movement after an arousal or wake.                         | Summary v2.1; FAQ                |
| 10  | N2    | R ends when a K-complex or spindle comes with no rapid eye movements after it.                                                                                                                                              | Summary v2.1; FAQ                |
| 11  | N1    | R ends when chin tone rises above its level in R, or when an arousal is followed by slow eye movements.                                                                                                                     | Summary v2.1                     |
| 12  | N2    | With low chin tone, rapid eye movements and K-complexes or spindles in one epoch: the stretches between K-complexes or spindles are N2, those with eye movements are R, and the epoch takes whichever is longer.            | Summary v2.1                     |

An arousal is an abrupt change of the EEG to faster activity (alpha, theta or faster, but not spindles) that lasts 3 seconds or
more after 10 seconds or more of sleep; in R it also needs chin tone to rise for a second or more (Chylinski 2020; Tripathi 2008).
Sleep onset is the start of the first epoch that is not W (Tripathi 2008).

## What the engine leaves out, for now

- **Major body movements.** The rule for an epoch that movement hides is not applied. A change of position is short in a healthy
  sleeper and does not hide half an epoch.
- **Epochs with three or more stretches of different stages.** A rule for these was added in version 2.3; its text is in no open
  source, and the engine gives such an epoch the stage that fills most of it.
- **Breathing events and limb movements.** Their rules belong with the conditions that cause them, which are not simulated yet.

## What could not be confirmed without the manual

- Whether "for most of the epoch" belongs to the rise of chin tone that ends R (rule 11).
- The wording, since version 2.6, of what follows an arousal that interrupts R.
- Whether every definition taken from the 2007 restatement (K-complex, spindle, vertex sharp wave, sawtooth wave, the two kinds of
  eye movement, low chin tone) still reads the same in version 3. The free summaries record no change to them, and they list key
  changes only.
- The positions of the two eye electrodes in the AASM's own words. They are read from Tripathi 2008 and from the summary of
  version 2.4; one StatPearls chapter prints them the other way round.

## How it is checked

- `packages/engine/tests/score.test.ts`: every epoch has a stage and the rule that decided it; spindles and slow waves fall in
  NREM sleep and rapid eye movements in REM; the same night is scored the same.
- The validation suite applies the rule for N3 a second time, in Python, to the events of the truth, and compares
  (`night.rules.n3_follows_slow_waves`).
- An automatic stager trained on human scoring stages the simulated recordings, and its agreement with the engine's stages is a row
  of the validation suite (`night.stager.*`). It is necessary and not sufficient: the stager forgives a great deal.
