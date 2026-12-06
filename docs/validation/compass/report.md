# The compass: what gives a simulated night away

Real nights and simulated nights are measured the same way, epoch by epoch, and a classifier is trained to tell them apart
within each stage. Whole nights are held out in turn. A score of 0.5 means it can do no better than chance; 1 means it is
never wrong. The features it leans on most are listed with their medians in real and simulated epochs: each is something
the simulation does differently from a real night, and the first place to look.

The real nights are those of `tools/validate/reference/`. The simulated nights match them in age and sex and are recorded
with the same channels against the same mastoid, with the recorder's own filters.

Run: `uv run --project tools/validate python -m remulator_validate.compass --report-dir docs/validation/compass`.

| Stage | Score (area under the curve) | Real epochs | Simulated epochs | Features |
| ----- | ---------------------------- | ----------- | ---------------- | -------- |
| W     | 1.000                        | 1020        | 1044             | 323      |
| N1    | 1.000                        | 267         | 741              | 323      |
| N2    | 1.000                        | 4535        | 2964             | 323      |
| N3    | 1.000                        | 429         | 1435             | 323      |
| R     | 1.000                        | 1217        | 1496             | 323      |

## W: what the classifier leans on

| Feature                | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ---------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_alpha`      | 38%                    | 0.7475       | 0.4243            | -2.3                                 |
| `coh_F4_C4_theta`      | 30%                    | 0.7893       | 0.5317            | -3.1                                 |
| `coh_F4_C4_sigma`      | 5%                     | 0.73         | 0.4978            | -1.2                                 |
| `O2_sigma_abs`         | 5%                     | 3.817        | 2.029             | -0.3                                 |
| `coh_F3_F4_beta`       | 5%                     | 0.5746       | 0.7875            | +0.7                                 |
| `EOG_bipolar_rms`      | 3%                     | 17.65        | 2.387             | -1.0                                 |
| `coh_F4_O2_sigma`      | 3%                     | 0.2528       | 0.1078            | -0.7                                 |
| `coh_F4_O2_alpha`      | 2%                     | 0.2235       | 0.08895           | -1.0                                 |
| `coh_F3_F4_gamma`      | 1%                     | 0.5505       | 0.8478            | +0.7                                 |
| `O2_env_sigma_mean`    | 1%                     | 2.116        | 1.685             | -0.3                                 |
| `coh_C4_O2_sigma`      | 1%                     | 0.4032       | 0.2436            | -0.8                                 |
| `O2_env_sigma_mod_1_2` | 1%                     | 0.4342       | 0.2436            | -0.3                                 |

## N1: what the classifier leans on

| Feature           | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta` | 54%                    | 0.8088       | 0.477             | -3.3                                 |
| `coh_F4_C4_alpha` | 26%                    | 0.7877       | 0.4289            | -2.5                                 |
| `coh_F4_O2_alpha` | 5%                     | 0.2078       | 0.0909            | -1.0                                 |
| `C3_theta_abs`    | 1%                     | 4.167        | 13.14             | +1.4                                 |
| `F3_offset_30_45` | 1%                     | 2.944        | 0.3177            | -0.8                                 |
| `coh_F4_C4_sigma` | 1%                     | 0.8158       | 0.5275            | -1.4                                 |
| `coh_C4_O2_alpha` | 1%                     | 0.3473       | 0.1923            | -0.7                                 |
| `F4_offset_30_45` | 1%                     | 2.977        | 0.4165            | -0.8                                 |
| `coh_C4_O2_theta` | 1%                     | 0.3027       | 0.218             | -0.4                                 |
| `F3_offset_2_30`  | 1%                     | 0.9296       | 2.048             | +1.6                                 |
| `coh_F3_F4_beta`  | 1%                     | 0.7469       | 0.6972            | -0.1                                 |
| `C4_offset_30_45` | 1%                     | 3.327        | 0.7653            | -0.7                                 |

## N2: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 37%                    | 0.7628       | 0.494             | -2.6                                 |
| `coh_F4_C4_alpha`   | 34%                    | 0.7587       | 0.448             | -2.6                                 |
| `O1_env_alpha_mean` | 6%                     | 2.562        | 3.611             | +0.6                                 |
| `coh_F3_F4_sigma`   | 4%                     | 0.6266       | 0.8025            | +1.0                                 |
| `coh_F3_F4_alpha`   | 3%                     | 0.6918       | 0.8267            | +0.9                                 |
| `O1_alpha_abs`      | 2%                     | 5.169        | 9.517             | +0.8                                 |
| `EOG_bipolar_rms`   | 2%                     | 8.984        | 5.647             | -0.6                                 |
| `coh_F3_F4_beta`    | 2%                     | 0.5923       | 0.6409            | +0.2                                 |
| `coh_F4_C4_beta`    | 2%                     | 0.6916       | 0.5671            | -0.6                                 |
| `coh_C4_O2_alpha`   | 1%                     | 0.3291       | 0.1984            | -0.9                                 |
| `coh_F4_C4_sigma`   | 1%                     | 0.7355       | 0.5739            | -1.2                                 |
| `coh_F4_O2_alpha`   | 1%                     | 0.1664       | 0.08953           | -0.8                                 |

## N3: what the classifier leans on

| Feature           | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta` | 51%                    | 0.754        | 0.5316            | -3.5                                 |
| `coh_F4_C4_alpha` | 30%                    | 0.7592       | 0.4753            | -3.8                                 |
| `EOG_bipolar_rms` | 4%                     | 20.17        | 9.787             | -1.2                                 |
| `coh_F4_C4_beta`  | 3%                     | 0.6868       | 0.5584            | -1.2                                 |
| `coh_F4_O2_beta`  | 2%                     | 0.2553       | 0.1387            | -0.5                                 |
| `C3_gamma_abs`    | 1%                     | 0.418        | 0.6159            | +0.5                                 |
| `coh_F3_F4_sigma` | 1%                     | 0.5957       | 0.7709            | +1.8                                 |
| `C4_gamma_abs`    | 1%                     | 0.4464       | 0.6738            | +0.8                                 |
| `O1_theta_abs`    | 1%                     | 21.29        | 16.18             | -0.2                                 |
| `C3_beta_abs`     | 1%                     | 1.453        | 2.487             | +0.8                                 |
| `O2_beta_abs`     | 1%                     | 1.333        | 1.258             | -0.1                                 |
| `F3_drift_sd`     | 0%                     | 18.21        | 22.36             | +0.2                                 |

## R: what the classifier leans on

| Feature           | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta` | 39%                    | 0.7657       | 0.5302            | -2.0                                 |
| `F3_slope_30_45`  | 15%                    | -4.876       | -2.478            | +1.3                                 |
| `F3_offset_30_45` | 13%                    | 6.139        | 2.412             | -1.3                                 |
| `coh_F4_C4_alpha` | 6%                     | 0.7149       | 0.5091            | -1.3                                 |
| `coh_F4_C4_sigma` | 5%                     | 0.7199       | 0.5454            | -1.0                                 |
| `coh_F3_F4_beta`  | 4%                     | 0.5543       | 0.6377            | +0.3                                 |
| `F4_offset_30_45` | 4%                     | 5.729        | 2.539             | -1.0                                 |
| `F4_slope_30_45`  | 2%                     | -4.646       | -2.542            | +1.0                                 |
| `O2_kurtosis`     | 1%                     | 0.7384       | -0.04166          | -0.8                                 |
| `O2_perm_entropy` | 1%                     | 0.8408       | 0.8665            | +0.7                                 |
| `O2_sigma_abs`    | 1%                     | 1.628        | 1.474             | -0.1                                 |
| `O2_theta_abs`    | 1%                     | 8.719        | 5.868             | -0.2                                 |
