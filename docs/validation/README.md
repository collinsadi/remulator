# Is it sleep?

This folder holds the reports, one for each suite of checks. In short:

- The structure of 200 nights at each of three ages is compared with published figures for healthy sleepers: total sleep, efficiency,
  stage shares, REM latency, arousals, and how each changes with age. Several of those figures were taken from abstracts, and are
  marked so.
- An automatic stager trained on real nights (YASA) stages the simulated recordings and agrees with the engine's stages about as well
  as it agrees with human scorers on real nights. Its detectors find spindles, slow waves and eye movements at rates inside the
  spread of real nights, which is wide.
- The spectrum of each stage is compared with eight real nights from an open dataset, measured the same way.
- One row compares how alike pairs of channels are with the real nights, over theta and alpha in N2, and passes. That is not the
  whole of it: see the classifier below.
- The scoring rules are applied a second time, by code written from the page that states them, to 200 nights. Every epoch gets the
  same stage and the same rule both ways. This shows that the rules are coded as they are written. It does not show that the night
  is sleep.
- A classifier is trained to tell simulated epochs from real ones and reports what it leans on (`docs/validation/compass/`). It can
  still tell, nearly every time, and mostly by how alike channels are. That page is the list of what to fix next.
- The devices are measured from the files they write: the noise of a loose band against its impedance, mains hum against the
  imbalance of two contacts, the edges of each amplifier's band, the converter's step, the clock, the battery.
- A band's other sensors are read back from a recording as a program for the real band would read them: the pulse rate from the
  light against the heartbeats, each change of position from the motion, and the falls in oxygen, read from the light as a pulse
  oximeter reads them, against the apneas and hypopneas. All four rows pass. Their targets are first numbers, set here.
- A laboratory rat's day is held against published figures for rats: the shares of wake, NREM and REM in the light and the
  dark, the bouts of NREM and REM, the cycle's commonest length, and the hour about which each state gathers. Three of its
  days are read back from their files for theta, spindles, the heart's rate in REM and the slow waves of NREM. The days
  are also scored by a laboratory's rules, against their truth, and the rules are applied a second time in Python. The
  size of the rat's signals is held against three recorded days of real rats, measured by the same code: the spread of
  the neck's EMG in each state, the EEG's power in its bands, the heartbeat, the twitches and the share of epochs left
  out as broken, in twenty rows. All 43 rows pass. Some of the figures were taken from abstracts, and are marked so; the slow waves' rows hold only what their
  source says in words.
- A simulated band is set beside a simulated laboratory and asked for what eight real nights recorded with both show, in nine rows.
  Seven pass: the size of slow waves at the forehead and across it, the spindle band, the fast activity, the alpha rhythm, the band's own slow
  activity in wake, and how far a movement throws the trace. Two fail and are kept in the table: in N2 the band holds too little
  beside a laboratory that holds too much, and in N3 the two are more alike than real ones are.

A pass does not mean the same in every row. Some hold the engine to real nights or to a published figure. Some hold it to itself: that a
recording follows the rule the lens was given, that the rules are applied the same way twice. `docs/decisions.md` says which, and
ends with what is known to be wrong in the model and has not been changed.

What every number in the engine is, and where it came from, is in `docs/science/parameters.md`. The scoring rules as applied, and
where each was read, are in `docs/science/scoring-rules.md`. The head model is in `docs/science/head-model.md`. The groups of
neurons a night can be played with, what each changes of it and where that was read, are in `docs/science/mechanisms.md`. A
band's other sensors are in `docs/science/sensors.md`, and the laboratory rat in `docs/science/rat.md`.
