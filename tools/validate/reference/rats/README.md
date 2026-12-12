# Reference days of laboratory rats

Measurements of three recorded days of laboratory rats, taken from an open dataset, for setting the size of a simulated
rat's signals and comparing them with real recordings. Only numbers derived from the recordings are kept here. Each
recording was downloaded, checked against the record's checksum, measured and deleted.

The code that measures a recorded day is the code that measures a simulated one: `rat_measure.measure_day` takes the two
EEG signals and the neck's EMG in microvolts, a sampling rate and a stage for each epoch of four seconds, and knows
nothing about a dataset or a file.

## The dataset

|          |                                                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Name     | EEG/LFP/EMG data from freely-behaving rats across the sleep/wake cycle (includes manual identification of behavioral state in 4s epochs) |
| Authors  | Ellen JG, Dash MB                                                                                                                        |
| Where    | Zenodo, record 5227351, doi 10.5281/zenodo.5227351                                                                                       |
| Licence  | CC BY 4.0, as the record's metadata gives it                                                                                             |
| Paper    | Ellen JG, Dash MB. 2021. An artificial neural network for automated behavioral state classification in rats. PeerJ 9:e12127              |
| Size     | 44 EDF files of adult male Sprague-Dawley rats; the scoring table covers 40 baseline days                                                |
| Each day | about 24 hours from lights-on, on 12 hours of light and 12 of dark, at 250 samples a second                                              |
| Scoring  | wake, NREM or REM for each epoch of four seconds, by hand, in `manual_scoring_all_rats.csv`                                              |

`fetch_and_measure.py` reads the record's licence on every run, stops if it is not CC BY 4.0, and writes what it found
to `out/dataset.json`.

## The days

| Day               | Began               | Kept epochs | Left out | Channels: frontal, parietal, neck       |
| ----------------- | ------------------- | ----------- | -------- | --------------------------------------- |
| NachoGouda_180708 | 8 July 2018, 09:00  | 19,037      | 2,563    | FRONTAL, parietaL, EMG                  |
| Manchego_180620   | 20 June 2018, 09:00 | 21,095      | 505      | EEG 1 frontal, EEG 2 parietal, EMG real |
| bobmarley_102819  | 28 Oct 2019, 10:00  | 21,394      | 206      | EEG 1, EEG 2, EMG                       |

Three days of three rats. The first is the day of the forty nearest their middle by its shares of each state in the
light and the dark; the others are their own rats' days nearest it, one of them from the later rats of 2019. The file of
2019 does not name its screws: its EEG 1 and EEG 2 are taken as frontal and parietal, as the laboratory names them in
its files of 2018. `days.tsv` gives each day's file, size and checksum, the channels used and why the day was chosen.
NachoGouda's frontal channel fails for about three hours, and its epochs there are left out.

## What is measured

Each epoch is a long wake (part of a wake of five minutes or more, when a rat is up and about), a brief wake, NREM or
REM, from the hand scoring alone. An epoch where a channel is clipped or flat, or where the EEG's power is more than five
robust deviations from its state's, is left out of every measure. Of the rest:

- each screw's spectrum, epoch by epoch through a Hann window, averaged by state;
- its power at 1 to 4 Hz (slow), 6 to 9 (theta), 10 to 16 (sigma) and 15 to 25 (fast);
- how alike the two screws are at 15 to 25 Hz: the real part of their coherency;
- the spread of the neck's EMG at 10 to 100 Hz, the median of its epochs, by state, and how much it swells and falls
  from second to second through a long wake;
- in REM, the heartbeat in the neck's EMG (the share of epochs in which at least ten beats a heartbeat apart stand three
  spreads out, their rate and their height) and the twitches (runs of the EMG's spread over 50 ms above four times the
  epoch's median, and above six).

`rats.json` keeps every measure of each day with the median, the least and the greatest of the three; the spectra; the
nineteen measures a simulated rat is held to, under `held`; and each state's share of the light and of the dark over all
forty days, from the scoring alone.

## Files

| File                           | What it is                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `fetch_and_measure.py`         | Checks the licence, surveys the forty days' scoring, then downloads, checks, measures and deletes each day named in `days.tsv`. |
| `combine.py`                   | Gathers the days' measurements and the survey into `rats.json`, every number rounded to five significant figures.               |
| `days.tsv`                     | The days measured, and why each was chosen.                                                                                     |
| `rats.json`                    | The measurements.                                                                                                               |
| `../out/rats/`, `../raw/rats/` | Working files and downloads, beside the people's, left out of the repository.                                                   |

## Running it

```sh
cd tools/validate
uv run --project . python -I reference/rats/fetch_and_measure.py
uv run --project . python -I reference/rats/combine.py
```

About 530 MB is downloaded, one day at a time, and each day is deleted once it is measured.

## Attribution

The measurements here are derived from "EEG/LFP/EMG data from freely-behaving rats across the sleep/wake cycle (includes
manual identification of behavioral state in 4s epochs)" by Ellen JG and Dash MB, Zenodo, doi 10.5281/zenodo.5227351,
under the Creative Commons Attribution 4.0 licence (https://creativecommons.org/licenses/by/4.0/). They were changed:
the recordings were measured, and only the measurements are kept.
