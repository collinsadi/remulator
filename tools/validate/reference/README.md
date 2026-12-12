# Reference nights

Measurements of eight recorded nights of sleep, taken from an open dataset, for
tuning a sleep-EEG simulator and for comparing its output with real recordings.
Only numbers derived from the recordings are kept here. Each recording was
downloaded, measured and deleted, one night at a time.

The code that measures a recorded night is the code that measures a simulated
one: `features.epoch_features` and `measure_night.summarise_night` take signals
in microvolts under generic channel names, a sampling rate and a hypnogram, and
know nothing about a dataset or a file.

Measurements of recorded days of laboratory rats, for the simulated rat, are in [`rats/`](rats/README.md).

In this repository the combined measurements are kept as `reference.json` beside this file, with every number
rounded to five significant figures. The scripts write their working files to `out/` and download to `raw/`,
both beside this file and both left out of the repository; `out/reference.json` is the unrounded original of
the file kept here.

## The dataset

|            |                                                                                   |
| ---------- | --------------------------------------------------------------------------------- |
| Name       | The Bitbrain Open Access Sleep (BOAS) dataset                                     |
| Where      | OpenNeuro, accession ds005555, version 1.1.3                                      |
| DOI        | 10.18112/openneuro.ds005555.v1.1.3                                                |
| Licence    | CC0. The line in `dataset_description.json` reads `"License": "CC0"`              |
| Size       | 128 nights from 100 people                                                        |
| Each night | a lab polysomnograph and a forehead EEG band, recorded at the same time, 256 Hz   |
| Scoring    | one stage per 30-second epoch, the consensus of three human scorers (`stage_hum`) |

`fetch_and_measure.py` reads the licence line again on every run, stops if it is
not CC0, and writes what it found to `out/dataset.json`.

Lab channels used: F3, F4, C3, C4, O1, O2 (each against the left mastoid, M1),
the eye channels (two channels against M1 in 26 nights, one bipolar channel in
the other 102) and the chin EMG (bipolar). Stage codes in `stage_hum`: 0 wake,
1 N1, 2 N2, 3 N3, 4 REM, 8 recorder disconnected. The dataset's README gives -2
(artifact) for its automatic scoring only; it does not occur in `stage_hum`.

## The nights

| Night   | Age | Sex | Eye channels | Hours | Clean epochs | Wake | N1  | N2  | N3  | REM | Sleep | Efficiency |
| ------- | --- | --- | ------------ | ----- | ------------ | ---- | --- | --- | --- | --- | ----- | ---------- |
| sub-103 | 25  | F   | two          | 7.15  | 803 of 858   | 36   | 7   | 264 | 52  | 70  | 394   | 0.92       |
| sub-126 | 24  | M   | two          | 7.26  | 862 of 871   | 44   | 12  | 250 | 53  | 76  | 391   | 0.90       |
| sub-123 | 30  | F   | two          | 7.33  | 875 of 879   | 103  | 12  | 236 | 18  | 70  | 336   | 0.77       |
| sub-9   | 32  | M   | one          | 8.80  | 1055 of 1055 | 69   | 49  | 284 | 21  | 104 | 458   | 0.87       |
| sub-76  | 51  | F   | one          | 8.73  | 1037 of 1048 | 120  | 6   | 252 | 46  | 101 | 404   | 0.77       |
| sub-97  | 45  | M   | one          | 9.04  | 1085 of 1085 | 80   | 22  | 364 | 0   | 78  | 463   | 0.85       |
| sub-109 | 70  | M   | two          | 7.03  | 832 of 843   | 30   | 10  | 275 | 28  | 79  | 392   | 0.93       |
| sub-112 | 73  | F   | two          | 7.66  | 919 of 919   | 51   | 19  | 356 | 0   | 34  | 408   | 0.89       |

Stage columns and sleep are in minutes, from the human consensus scoring.

Eight nights from eight people, four women and four men, two in each of four
age bands. Every night of the dataset lists all six EEG channels, an eye
channel and the chin EMG, so the choice within an age band looked at three
other things: two eye channels (eye movements can only be detected with two,
and no night of a person aged 40 to 59 has them), all five stages scored, and
no long stretch of wake or disconnection. Where these pulled apart, the reason
for the choice is in `nights.tsv`. `out/night_survey.tsv` is the table of all
128 nights that the choice was made from.

Left out after measuring:

- sub-77 (50, F): the lab's eye channel sits at the limits of its range in 14 % of the scored epochs (139 of them in N2), and the band is flat or over the amplitude limit in 29 % of the night; EEG and chin EMG were fine. Its files are in `out/rejected/`.
- sub-127 (22, M): the chin EMG turns to noise about 1.5 hours into the night (above 45 uV in 10-100 Hz for most of the rest, with a strong 50 Hz line); EEG and eye channels were fine. Its files are in `out/rejected/`.

Not downloaded: sub-1, the only night whose scoring does not begin in wake (it begins in N3), so its hypnogram may not start where the signals do.

## Files

| File                               | What it does                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `features.py`                      | Reading EDF with explicit units, `load_night`, `epoch_features`, `epoch_psd`, `hypnogram_stats`. No paths, no dataset logic outside `load_night`. |
| `measure_night.py`                 | One night in, three files out: the per-epoch table, the detected events and the summary. Holds `summarise_night`, which works on any signals.     |
| `fetch_and_measure.py`             | For each night in `nights.tsv`: check disk, download, measure, delete, print one line. Skips nights already measured.                             |
| `combine.py`                       | Reads the night summaries, writes `out/reference.json` and the spectrum figure.                                                                   |
| `plot_traces.py`                   | The page of example traces.                                                                                                                       |
| `survey_nights.py`                 | Tabulates all nights from the dataset's small text files, to choose from.                                                                         |
| `list_bucket.py`                   | Lists the dataset's files and their sizes in the public bucket.                                                                                   |
| `band_artifacts.py`                | For the nights it is given: download, measure what the band picks up of the pulse, the breath and each movement, delete.                          |
| `excerpts.py`                      | For one night: download, check the licence, cut the twenty pages Real or Remulator shows into `app/public/real/`, delete.                         |
| `check_features.py`                | Checks of the feature code on signals with known answers, and of the whole measurement on a made-up night.                                        |
| `nights.tsv`                       | The nights, their age and sex, whether they are used, and why.                                                                                    |
| `out/reference.json`               | Every quantity: the value per night, and the median and range across nights.                                                                      |
| `out/nights/<night>.summary.json`  | The summary of one night.                                                                                                                         |
| `out/nights/<night>.epochs.csv.gz` | One row per 30-second epoch of one night.                                                                                                         |
| `out/nights/<night>.events.csv.gz` | One row per detected spindle, slow wave and rapid eye movement.                                                                                   |
| `out/nights/<night>.log`           | What was printed while the night was measured, including the EDF header.                                                                          |
| `out/rejected/`                    | The same files for nights that were measured and left out.                                                                                        |
| `out/spectra_c4_by_stage.png`      | Median spectrum per stage at C4, one line per night.                                                                                              |
| `out/example_traces.png`           | One typical 30-second epoch of each stage from one night, drawn.                                                                                  |
| `out/night_survey.tsv`             | One row per night of the whole dataset, from its scoring files only.                                                                              |
| `out/dataset.json`                 | Name, version, DOI and the licence line as read on the last run.                                                                                  |

## Running it

The scripts need Python with numpy, scipy, pandas, mne, yasa, scikit-learn and
matplotlib, and `curl` for the downloads. From this folder:

```sh
python check_features.py                 # 61 checks, see below
python fetch_and_measure.py             # every night in nights.tsv; safe to rerun
python combine.py                       # out/reference.json and the spectrum figure
```

`check_features.py` checks the feature code on signals with known answers (a
sine, white and brown noise, an amplitude-modulated carrier, a tiny EDF file
written and read back, a toy hypnogram), and then runs the whole measurement
on a 30-minute made-up night with planted spindles, slow waves and eye
movements, which the detectors must find.

`fetch_and_measure.py --also-unused` also measures the nights marked
`use = no` in `nights.tsv`, into `out/rejected/`, so that the reason for
leaving a night out can be checked. Those nights never enter the reference.

One night by hand:

```sh
python measure_night.py <psg.edf> <events.tsv> <out_prefix> [<band.edf>] \
       [--band-json <band_eeg.json>] [--channels-tsv <psg_channels.tsv>]
python plot_traces.py <psg.edf> <events.tsv> <out_prefix>.epochs.csv.gz <out.png>
```

To choose nights again: `python survey_nights.py <work_dir> out/night_survey.tsv --fetch`
downloads only the scoring and channel lists (about 4 MB), never a signal.

`python excerpts.py` cuts the pages that Real or Remulator shows beside the engine's: four of
each stage from one night, sub-103 unless another is named, written to `app/public/real/`. It
downloads the night's laboratory recording and its scoring, and deletes both once the pages are
written.

Downloads are plain HTTPS requests to the public bucket
`https://s3.amazonaws.com/openneuro.org/ds005555/` with no custom headers. A
night is 115 to 245 MB for the lab file and 28 to 155 MB for the band file. At
most one night is on disk at a time, under `raw/`, and the folder is empty when
the script ends.

## Measuring a simulated night

```python
import features as ft
from measure_night import summarise_night, write_outputs

# data_uv: {"F3": ..., "F4": ..., "C3": ..., "C4": ..., "O1": ..., "O2": ...,
#           "EOG_L": ..., "EOG_R": ..., "EMG": ...}  microvolts, one rate
# hypnogram: one code per 30-second epoch, 0 W, 1 N1, 2 N2, 3 N3, 4 REM
table, summary, events = summarise_night(data_uv, sfreq, hypnogram)
write_outputs("night_7", table, summary, events)
```

For a like-for-like comparison the simulated channels should be what the lab
recorded: EEG and both eye channels against the left mastoid, a bipolar chin
EMG, 256 Hz, and the amplifier's 0.15 Hz high-pass. A single bipolar eye
channel goes in as `EOG`. Missing channels are skipped.

## What is measured

### Reading and checks

- The EDF header is read directly and printed: label, unit, physical and
  digital range, prefilter text and rate of every signal. Samples are scaled as
  the EDF specification defines, then multiplied by a factor chosen from the
  unit in the header (uV 1, mV 1000, V 1e6, nV 0.001). A unit that is not a
  voltage raises an error. The sidecar `channels.tsv` is compared with the
  header and a difference is noted.
- The scoring file must have contiguous 30-second rows from zero. The number
  of scored epochs is compared with the length of the signals.
- A night gets a line in `quality.notes` when an EEG channel has an unusual
  size (robust SD outside 3 to 300 uV), is flat in more than 5 % of scored
  epochs or exceeds the amplitude limit in more than 30 %; when any channel
  sits at the limits of its range, or an eye or chin channel does not change,
  in more than 5 % of scored epochs; when the chin EMG is above 10 uV in more
  than a fifth of the clean sleep epochs (noise, not muscle tone); when the
  sidecar and the EDF header disagree; or when automatic staging agrees better
  with the hypnogram shifted by one or more epochs. `fetch_and_measure.py`
  prints the notes in the night's line.
- `quality.channels.<channel>.mains_line_rms_uv` is the size of the 50 Hz line
  in each channel. It is measured, not removed.

### Per-epoch table (`*.epochs.csv.gz`)

`epoch`, `onset_s`, `stage` (the code as given), `stage_label` (W, N1, N2, N3,
R, or X for any other code), `stage_auto` (YASA's stage), then the flags:

- `flag_unscored`: the stage code is not 0 to 4.
- `flag_amplitude`: the 0.5-45 Hz signal of any EEG channel exceeds 500 uV.
- `flag_flat`: an EEG channel has less than 0.5 uV RMS in 0.5-45 Hz, or more
  than half of its samples equal the sample before.
- `artifact`: any of the three. "Clean" below means `artifact` is false.

Per EEG channel, as `<channel>_<name>`:

| Name                                                                        | Meaning                                                                                                                                             | Unit                     |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `delta_abs`, `theta_abs`, `alpha_abs`, `sigma_abs`, `beta_abs`, `gamma_abs` | Power in 0.5-4, 4-8, 8-12, 12-16, 16-30, 30-45 Hz: Welch spectrum of the epoch (4-second Hann windows, half overlap), bins with lo <= f < hi summed | uV^2                     |
| `<band>_rel`                                                                | The same as a share of 0.5-45 Hz; the six shares add up to one                                                                                      | fraction                 |
| `total_abs`                                                                 | Power in 0.5-45 Hz                                                                                                                                  | uV^2                     |
| `slow_abs`, `delta_fast_abs`                                                | The delta band split at 1 Hz: 0.5-1 and 1-4 Hz                                                                                                      | uV^2                     |
| `rms`, `p99_abs`                                                            | RMS and 99th percentile of the absolute value of the 0.5-45 Hz signal                                                                               | uV                       |
| `absmax`                                                                    | Largest absolute value of the 0.5-45 Hz signal                                                                                                      | uV                       |
| `sd_raw`                                                                    | Standard deviation of the unfiltered epoch                                                                                                          | uV                       |
| `drift_sd`                                                                  | Standard deviation of what lies below 0.5 Hz                                                                                                        | uV                       |
| `kurtosis`, `skewness`                                                      | Of the 0.5-45 Hz signal; kurtosis is excess kurtosis                                                                                                | none                     |
| `hjorth_mobility_hz`                                                        | sqrt(var(dx/dt) / var(x)) / (2 pi): the frequency of a sine with the same ratio                                                                     | Hz                       |
| `hjorth_complexity`                                                         | Mobility of the derivative over mobility of the signal                                                                                              | none                     |
| `zero_cross_per_s`                                                          | Sign changes of the 0.5-45 Hz signal per second                                                                                                     | 1/s                      |
| `slope_2_30`, `offset_2_30`                                                 | Straight-line fit of log10(PSD) on log10(f) over 2-30 Hz with 8-16 Hz left out; the offset is the fitted log10(PSD) at 1 Hz                         | exponent, log10(uV^2/Hz) |
| `slope_30_45`, `offset_30_45`                                               | The same over 30-45 Hz                                                                                                                              | exponent, log10(uV^2/Hz) |
| `sef95_hz`                                                                  | Frequency below which 95 % of the 0.5-45 Hz power lies                                                                                              | Hz                       |
| `perm_entropy`                                                              | Permutation entropy, order 3, delay 1 sample at 128 Hz, divided by log2(6)                                                                          | none                     |
| `env_<band>_mean`                                                           | Mean Hilbert envelope of the delta (0.5-4), alpha (8-12) or sigma (12-16 Hz) band                                                                   | uV                       |
| `env_<band>_mod_<range>`                                                    | Power of that envelope's own spectrum in 0.05-0.2, 0.2-0.5, 0.5-1 and 1-2 Hz (`0p05_0p2`, `0p2_0p5`, `0p5_1`, `1_2`)                                | uV^2                     |

Time-domain features use a band-passed copy of the whole night (Butterworth
order 4, forwards and backwards, 0.5-45 Hz) resampled to 128 Hz, so that
sample-based measures do not depend on the recording's rate.

Across channels and for the other signals:

| Name                                | Meaning                                                                                                                  | Unit    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------- |
| `coh_<a>_<b>_<band>`                | Magnitude-squared coherence of F4-C4, C4-O2, F4-O2 and F3-F4, Welch inside the epoch, averaged over the bins of the band | 0 to 1  |
| `EOG_L_rms`, `EOG_R_rms`, `EOG_rms` | RMS of each eye channel in 0.3-35 Hz                                                                                     | uV      |
| `EOG_corr`                          | Correlation of the two eye channels in 0.3-35 Hz, when both exist                                                        | -1 to 1 |
| `EOG_bipolar_rms`                   | RMS of left minus right, or of the single bipolar channel                                                                | uV      |
| `EMG_rms_10_100`                    | Root of the chin EMG power in 10-100 Hz                                                                                  | uV      |
| `EMG_rms_10_100_no_mains`           | The same with the bins within 2 Hz of 50 Hz replaced by their neighbours and those at 98-100 Hz dropped                  | uV      |

`EOG_bad` and `EMG_bad` mark epochs in which an eye channel or the chin
channel does not change, or has more than 1 % of its samples at the lowest or
highest value it takes in the night (the recorder's limits). The features of
that channel are left empty in those epochs. The epoch is not flagged as
artifact for it, because the EEG may be fine.

When the band file is given, the same EEG features are added for `HB_1`,
`HB_2` and `HB_1m2` (HB_1 minus HB_2), with `HB_flag_amplitude`,
`HB_flag_flat` and `HB_artifact` computed from the band's own two channels.

### Events (`*.events.csv.gz` and `events` in the summary)

Detected with YASA at fixed settings, written out in full under
`settings.events` in every summary together with the library version. The
settings are the library's defaults. Signals are resampled to 128 Hz first,
and epochs flagged as artifact are excluded; densities are per minute of the
remaining time in the stage.

- Spindles: `yasa.spindles_detect` on C4 and F4 in N2 and N3, 12-15 Hz against
  a 1-30 Hz broad band, 0.5-2 s, thresholds relative power 0.2, correlation
  0.65, RMS 1.5 SD. Per stage and channel: count, density, and the median with
  10th and 90th percentiles of duration, amplitude (peak to peak in 1-30 Hz),
  frequency, sigma-band amplitude, RMS, number of oscillations and symmetry;
  the histogram of gaps between successive spindles in 0.5 s bins from 0 to
  30 s (`gap_hist`, end of one to start of the next, counted only across clean
  signal of the same stage) and the same for onset-to-onset intervals.
- Slow waves: `yasa.sw_detect` on F4 and C4 in N2 and N3, 0.3-1.5 Hz, peak to
  peak 75-350 uV, with coupling to the 12-16 Hz band. Per stage and channel:
  count, density, duration, peak-to-peak amplitude, frequency, peak values and
  slope; the phase of the slow wave at which the 12-16 Hz amplitude peaks
  (circular mean, vector length and a histogram in 20-degree bins; 0 degrees is
  the positive peak, 180 the negative peak, -90 the rising zero crossing); and
  the share of slow waves with a detected spindle within 1.2 s.
- Rapid eye movements: `yasa.rem_detect` on the left and right eye channels in
  REM, 50-325 uV, 0.3-1.2 s. Count, density, duration, amplitude and slopes,
  and the histogram of intervals between successive peaks. The detector gives
  no frequency for an eye movement. Nights with one bipolar eye channel have
  `available: false`.

The event table has one row per event: `kind` (spindle, slow_wave, rem),
`channel`, `stage`, `epoch`, `start_s`, `peak_s` (the negative peak of a slow
wave), `end_s`, `duration_s`, `amplitude_uv` (peak to peak; for an eye
movement the mean of the two channels at the peak), `frequency_hz`, and then
columns that only one kind fills, such as `phase_at_sigma_peak_rad` and
`with_spindle` for slow waves. Times count from the start of the night.

### Structure of the night (`hypnogram`, `quarters`)

Time in bed is the whole recording, because lights-off and lights-on are not
given. Sleep onset is the first epoch of any sleep stage. Wake after sleep
onset is every epoch that is not sleep from sleep onset to the end, so latency
plus sleep plus wake after onset equals time in bed. Shares of N1, N2, N3 and
REM are shares of total sleep time. REM latency runs from sleep onset. An
awakening is a run of non-sleep epochs that begins after sleep onset. REM
epochs separated by 15 minutes or more of anything else start a new REM
period. `runs_min` lists the length of every run of each stage, and
`transitions` counts stage at epoch t to stage at epoch t+1 (X is unscored).

`quarters` cuts the sleep period into four equal parts and gives, per part,
the minutes of each stage, the median of a few features over clean N2 and N3
epochs, and the density of spindles (C4), slow waves (F4) and eye movements.

### Automatic staging (`staging`)

`yasa.SleepStaging` on C4, the horizontal eye derivation (the single bipolar
channel, or left minus right) and the chin EMG, with the classifier bundled
with the library and no age or sex given. Compared epoch by epoch with the
human consensus: accuracy, Cohen's kappa, F1 and recall per stage, the
confusion counts, and the accuracy when the hypnogram is shifted by -10 to +10
epochs (a check that the scoring lines up with the signals). For nights with
two eye channels the result with each channel alone is added.

### The forehead band (`band`)

Spectra and features of HB_1, HB_2 and HB_1 minus HB_2 per stage, using the
lab's stages, and the reference that the band's `*_eeg.json` states.

`band.time_offset`: the two recorders do not keep the same time. The offset
is found epoch by epoch as the lag of the largest cross-correlation between
HB_1 minus HB_2 and F3 minus F4 (1-30 Hz, within half a second), two signals
that do not depend on either reference. Given: the offset at the start and
end of the night, the drift per hour, and the median per quarter.

`band.reference_check`: with the band shifted by that offset, the band is
compared with the lab's channels in the 0.5-4 Hz band during clean N2 and N3:
RMS of each signal, RMS ratios, correlations, and a least-squares fit of each
band channel from the six lab channels.

## `out/reference.json`

```
schema, title, created
dataset        name, accession, version, doi, licence, licence_line, checked_on
nights         one entry per night: night, person, age, sex, eye_channels, why, start, duration_s
not_used       nights that were measured and left out, with the reason
all_nights_scoring  sleep structure of every night of the dataset, from its scoring alone
software       versions of python, numpy, scipy, pandas, mne, yasa, scikit-learn, lightgbm, antropy
settings       features: every analysis setting; events: every detector setting
axes           freqs_hz, gap_bin_start_s, phase_bin_start_deg, staging_lag_epochs
headline       a few quantities picked out, each with its path
scalars        path -> {unit, per_night {night: number or null}, n, median, min, max}
vectors        path -> {unit, axis, per_night {night: list or null}, n, median, min, max}
lists          path -> {unit, per_night {night: list or null}, pooled {n, median, p10, p90, min, max}}
text           path -> {night: text, flag or list of notes}
```

A path is the place of a quantity in a night summary, joined with dots. `n`
is the number of nights that have a value; `median`, `min` and `max` are taken
over those nights (element by element for vectors). A vector runs along the
axis it names. A list has a different length in each night, so it is pooled
instead. `all_nights_scoring` is separate: sleep structure of all 128 nights
of the dataset from their scoring alone, overall and by age band.

```python
import json

ref = json.load(open("out/reference.json"))
rms = ref["scalars"]["features.N2.C4_rms.median"]
rms["median"], rms["min"], rms["max"], rms["unit"], rms["per_night"]["sub-103"]
spectrum = ref["vectors"]["spectra.N2.C4.median"]
freqs = ref["axes"][spectrum["axis"]]            # 0.25 to 64 Hz
runs = ref["lists"]["hypnogram.runs_min.N2"]["pooled"]
```

Examples of paths:

| Path                                                                    | What                                                                          |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `features.N2.C4_rms.median`                                             | Median over the clean N2 epochs of a night of the C4 RMS; also `.p10`, `.p90` |
| `features.N3.F4_delta_abs.median`                                       | The same for F4 delta power in N3                                             |
| `features.N2.C4_env_sigma_modrel_0p2_0p5.median`                        | Envelope power in 0.2-0.5 Hz divided by the squared mean envelope             |
| `features.<stage>.n_clean`                                              | Number of clean epochs behind the stage's numbers                             |
| `spectra.N2.C4.median` (vector on `freqs_hz`)                           | Median spectrum over clean N2 epochs; also `.p25`, `.p75`, `.n`               |
| `spectra.N2.C4.slope_2_30_of_median`                                    | Slope fitted on that median spectrum                                          |
| `hypnogram.total_sleep_time_min`, `hypnogram.stage_share_of_tst.N3`     | Night structure                                                               |
| `hypnogram.runs_min.N2` (list)                                          | Length of every N2 run                                                        |
| `hypnogram.transitions.N2>N3`                                           | Transition count                                                              |
| `events.spindles.N2.C4.density_per_min`                                 | Spindles per minute of clean N2 at C4                                         |
| `events.spindles.N2.C4.gap_hist` (vector on `gap_bin_start_s`)          | Gaps between successive spindles                                              |
| `events.slow_waves.N3.F4.amplitude_ptp_uv.median`                       | Slow-wave peak-to-peak amplitude                                              |
| `events.slow_waves.N3.F4.sigma_peak_phase_mean_deg`                     | Phase at which the spindle band peaks                                         |
| `quarters.nrem.C4_delta_fast_abs.q1`                                    | Median 1-4 Hz power at C4 in clean N2 and N3 of the first quarter             |
| `staging.all_scored.accuracy`, `staging.all_scored.kappa`               | YASA against the human consensus                                              |
| `band.features.N2.HB_1_delta_abs.median`, `band.spectra.N2.HB_1.median` | The band                                                                      |

## Reading the numbers

**Eight nights are a small sample.** `min` and `max` are the lowest and highest of
at most eight nights, not the limits of a population. `n` says how many nights
stand behind a number: N3 was scored in 6 of the eight nights, and eye movements
could be detected in 5.

**This dataset scores little N3.** In the consensus scoring of all 128 nights
(`all_nights_scoring` in the reference, `out/night_survey.tsv`) the median share
of N3 is 2 % of sleep and 37 nights have none: median 7 % under 28,
5 % from 28 to 39, 0.3 % from 40 to 59 and 0 % from 60. The automatic stager used here
puts more N3 than the consensus in all eight nights (median 48.8 against
24.5 minutes). "N3" in this reference is therefore the deepest part of slow-wave
sleep, and "N2" holds epochs that other scorers would call N3. A simulator that
applies the scoring rule to its own slow waves should expect more N3 than these
hypnograms show.

**Below 0.5 Hz.** The recorder's high-pass is at 0.15 Hz, and what lies between
that and 0.5 Hz is slow drift that is of the same order as the EEG above it,
and in one night several times larger. At C4
in N2 `drift_sd` is 8.34 (5.47 to 33) uV against an `rms` of
13.5 (7.25 to 18.8) uV; in N3 it reaches 129 uV in one night.
A 4-second window cannot tell 0.5 Hz from 0.25 Hz, so the lowest bins of the
delta band take in part of that drift: `total_abs` at C4 is 1.1 to 1.6 times the
squared `rms` in N2 and up to 2.4 times in N3. `delta_abs`, `total_abs`, the
shares and `slow_abs` (0.5-1 Hz) carry this; `delta_fast_abs` (1-4 Hz), `rms`
and every feature of the band-passed signal do not. The spectra are given from
0.25 Hz as they are, so a simulated recording needs the same high-pass and its
own slow drift to match them at the low end.

**Offsets.** Channels sit on constant offsets of up to 1130 uV although the
headers say "HP:0.15Hz". Every measure here removes the median, detrends each
window or works on a band-passed copy.

**Mains.** No notch was applied. The 50 Hz line is up to 1.36 uV RMS in an EEG
channel and up to 1.88 uV in the chin EMG (`quality.channels.<channel>.mains_line_rms_uv`).
EEG features stop at 45 Hz and are not touched by it. The chin EMG is given
with and without the hum; use `EMG_rms_10_100_no_mains`.

**Events are what one detector sees.** The settings are YASA's defaults, kept
fixed. Its spindle thresholds are relative to the 1-30 Hz signal, so a night
with large slow activity yields fewer spindles: N2 density at C4 runs from
0 to 4.09 per minute across the nights, and almost no spindles are found
in N3. Slow waves must be 75 uV peak to peak in 0.3-1.5 Hz, where the drift
above also lives. Eye movements are found from the product of the two eye
channels; both are recorded against the left mastoid, so the two are unequal
(the left one is the smaller in 4 of the 5 nights), and densities run from
0.507 to 2.95 per minute. Compare a simulated night through the same detector
and the same montage, not with densities from the literature.

**Automatic staging.** Accuracy and kappa are for YASA with the horizontal eye
derivation. In the 5 nights with two eye channels the same stager with the left
eye channel alone reaches a median accuracy of 0.819 and kappa of 0.677, against
0.816 and 0.735 with the horizontal derivation. Most disagreement is N1, and N2
against N3 (see `staging.all_scored.confusion`).

**Night structure.** Lights-off and lights-on are not marked. Time in bed is
the whole recording and sleep latency counts from its start.

**The band.** The band's sidecar gives "M1 (left mastoid)" as the EEG
reference, word for word what the lab's sidecar gives. The maker's product page
for the band says "GND is at M2 and REF at M1" (bitbrain.com, Ikon Sleep, read
on 6 Dec 2026), and a 2025 preprint that used the same band says the same
(arXiv:2510.07960). So the band carries its own reference electrode at the
left mastoid, next to the lab's. The signals agree with a mastoid reference and
rule out a reference on the forehead: in the 0.5-4 Hz band during N2 the RMS of
HB_1 is 1.19 (0.715 to 1.41) times that of F3 and 1.19 (0.631 to 1.45)
times that of F4 against the lab's M1; HB_1 follows F3 with a correlation of
0.864 (0.742 to 0.929) and HB_2 follows F4 with 0.868 (0.678 to 0.902); and
HB_2, on the far side from that reference, is 1.06 (0.878 to 1.79) times HB_1.
HB_1 and HB_2 share the reference and are alike, with a correlation of 0.884
(0.824 to 0.927); their difference, like F3 minus F4, is free of it. The two recorders do not keep the
same time: the band drifts against the lab recording by -23.4 (-30.6 to -8)
ms per hour, from 56.6 ms late at the start of the night to 95.7 ms early at
its end (medians), 66 to 203 ms over a night. Spectra and band powers per epoch
do not notice; anything that compares the band with the lab sample by sample
has to remove the offset first, as `measure_band` does.

Contact differs between the band's two channels and between nights
(`band.n_flag_amplitude`, `band.n_flag_flat`, `band.features.<stage>.n_clean`).
The band's flags use the same 500 uV and flatness rules as the lab EEG, which
do not catch a noisy channel that stays below 500 uV; the ratio of HB_2 to
HB_1 in `band.reference_check` shows such nights.

## Headline numbers

| Quantity                                           | Median of the nights | Lowest to highest | Nights | Unit        |
| -------------------------------------------------- | -------------------- | ----------------- | ------ | ----------- |
| N2 spindle density at C4                           | 1.42                 | 0 to 4.09         | 8      | 1/min       |
| N2 spindle duration at C4                          | 0.75                 | 0.711 to 0.914    | 7      | s           |
| N2 spindle frequency at C4                         | 13                   | 12.9 to 13.7      | 7      | Hz          |
| N2 spindle amplitude at C4 (peak to peak, 1-30 Hz) | 51.7                 | 30.5 to 62.6      | 7      | uV          |
| N3 slow-wave density at F4                         | 10.7                 | 4.29 to 27.7      | 6      | 1/min       |
| N3 slow-wave peak-to-peak amplitude at F4          | 111                  | 96.5 to 151       | 6      | uV          |
| N2 slow-wave density at F4                         | 1.77                 | 0.305 to 3.17     | 8      | 1/min       |
| REM eye-movement density                           | 1.3                  | 0.507 to 2.95     | 5      | 1/min       |
| RMS at C4, wake                                    | 8.81                 | 5.68 to 14.5      | 8      | uV          |
| RMS at C4, N1                                      | 7.59                 | 4.84 to 13.8      | 8      | uV          |
| RMS at C4, N2                                      | 13.5                 | 7.25 to 18.8      | 8      | uV          |
| RMS at C4, N3                                      | 28.7                 | 22.9 to 38.6      | 6      | uV          |
| RMS at C4, REM                                     | 8.35                 | 4.94 to 14.5      | 8      | uV          |
| Slope 2-30 Hz at C4, wake                          | -0.817               | -1.35 to -0.111   | 8      | exponent    |
| Slope 2-30 Hz at C4, N1                            | -1.16                | -2.14 to -0.781   | 8      | exponent    |
| Slope 2-30 Hz at C4, N2                            | -2.29                | -2.69 to -1.68    | 8      | exponent    |
| Slope 2-30 Hz at C4, N3                            | -3.03                | -3.19 to -2.82    | 6      | exponent    |
| Slope 2-30 Hz at C4, REM                           | -1.72                | -2.34 to -1.16    | 8      | exponent    |
| Slow drift (below 0.5 Hz) SD at C4, N2             | 8.34                 | 5.47 to 33        | 8      | uV          |
| Slow drift (below 0.5 Hz) SD at C4, N3             | 16.8                 | 13.2 to 129       | 6      | uV          |
| Automatic staging accuracy                         | 0.809                | 0.704 to 0.867    | 8      | fraction    |
| Automatic staging kappa                            | 0.724                | 0.552 to 0.798    | 8      | kappa       |
| Total sleep time                                   | 399                  | 336 to 463        | 8      | min         |
| Sleep efficiency                                   | 0.879                | 0.766 to 0.929    | 8      | fraction    |
| N3 share of sleep                                  | 0.0632               | 0 to 0.136        | 8      | fraction    |
| REM share of sleep                                 | 0.198                | 0.082 to 0.25     | 8      | fraction    |
| Chin EMG 10-100 Hz without hum, wake               | 5.57                 | 2.2 to 12.2       | 8      | uV          |
| Chin EMG 10-100 Hz without hum, N2                 | 1.39                 | 0.691 to 3.05     | 8      | uV          |
| Chin EMG 10-100 Hz without hum, REM                | 0.818                | 0.365 to 1.37     | 8      | uV          |
| Band: N3 delta RMS, HB_1 over F4                   | 1.07                 | 0.912 to 1.43     | 6      | ratio       |
| Band: N3 delta RMS, HB_1 over F3                   | 1.05                 | 0.783 to 1.39     | 6      | ratio       |
| Band: N2 delta RMS, HB_1 over F4                   | 1.19                 | 0.631 to 1.45     | 8      | ratio       |
| Band: N2 delta RMS, HB_1 over F3                   | 1.19                 | 0.715 to 1.41     | 8      | ratio       |
| Band: N2 delta RMS, HB_2 over HB_1                 | 1.06                 | 0.878 to 1.79     | 8      | ratio       |
| Band: N2 delta correlation HB_1 with F3            | 0.864                | 0.742 to 0.929    | 8      | correlation |
| Band: N2 delta correlation HB_2 with F4            | 0.868                | 0.678 to 0.902    | 8      | correlation |
| Band: N2 delta correlation HB_1 with HB_2          | 0.884                | 0.824 to 0.927    | 8      | correlation |
| Band: clock drift against the lab recorder         | -23.4                | -30.6 to -8       | 8      | ms/h        |

Each night contributes one number: for a feature, its median over the clean epochs of the stage. "Nights" is how many nights have the quantity (N3 was not scored in every night, and eye movements need two eye channels). Printed by `combine.py` and stored under `headline` in `out/reference.json`.

## What a band picks up of the body

`band_artifacts.py` looks at three nights for what a spectrum cannot show. The band of this dataset carries a pulse
sensor and, on some nights, a motion sensor, on the same clock as its two EEG channels. The script downloads a night,
measures it, writes its numbers to `band_artifacts.json` beside this file and deletes the recordings.

| Night   | Locked to the pulse in the band's two channels, peak to peak, uV (by chance) | The same in their difference | Coherence with the breath | Largest swing at a movement in sleep, HB_1, uV: median (quartiles) | HB_2             | Lab F3           |
| ------- | ---------------------------------------------------------------------------- | ---------------------------- | ------------------------- | ------------------------------------------------------------------ | ---------------- | ---------------- |
| sub-103 | 3.5 and 5.1 (3.5 and 4.9)                                                    | 0.7                          | 0.02                      | 119 (95 to 182)                                                    | 143 (107 to 218) | 191 (130 to 452) |
| sub-126 | 6.0 and 6.7 (2.1 and 1.6)                                                    | 2.1                          | no belt                   | no motion sensor                                                   | no motion sensor | no motion sensor |
| sub-109 | 11.6 and 8.8 (0.8 and 0.7)                                                   | 3.1                          | 0.02                      | no motion sensor                                                   | no motion sensor | no motion sensor |

- **The pulse.** The band's EEG averaged round some twenty thousand beats of its own pulse sensor, in N2 and N3. In one
  night nothing is left beyond what chance leaves. In the other two a wave of 6 to 12 microvolts is, nearly the same in
  both channels and so mostly at the electrode they share, behind the ear. It accounts for under a hundredth of the
  band's power round 1 Hz.
- **The breath.** Almost nothing of the band's slowest activity moves with the chest belt (coherence 0.02).
- **Movement.** On the night with a motion sensor the band's channels are thrown by 120 to 140 microvolts at a
  movement, and one time in ten by 280 or more; half have settled within three seconds and a quarter take over twelve.
  The lab's frontal channel is thrown further (190 microvolts at the median); its other frontal channel was loose that
  night and is left out.

One night with a motion sensor is little to go by. The figures are a first guide for what a movement does to an
electrode, not a distribution.

## Figures

- `out/spectra_c4_by_stage.png`: five panels, one per stage, log-log. One line
  per night, shaded by age band, and the median of the nights in black.
- `out/example_traces.png`: F4, C4, O2, both eye channels and the chin for one
  typical clean epoch of each stage of one night, with scale bars. An epoch is
  typical when its features lie closest to the stage's medians.
