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
| W     | 1.000                        | 1020        | 1065             | 323      |
| N1    | 0.999                        | 267         | 836              | 323      |
| N2    | 0.999                        | 4535        | 2944             | 323      |
| N3    | 0.998                        | 429         | 1408             | 323      |
| R     | 1.000                        | 1217        | 1427             | 323      |

## W: what the classifier leans on

| Feature           | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F3_F4_gamma` | 37%                    | 0.5505       | 0.862             | +0.7                                 |
| `coh_F3_F4_alpha` | 17%                    | 0.7934       | 0.6971            | -0.5                                 |
| `coh_F3_F4_beta`  | 13%                    | 0.5746       | 0.7436            | +0.6                                 |
| `coh_F4_C4_sigma` | 6%                     | 0.73         | 0.7156            | -0.1                                 |
| `coh_F4_C4_theta` | 6%                     | 0.7893       | 0.6944            | -1.1                                 |
| `coh_F3_F4_sigma` | 4%                     | 0.6879       | 0.7023            | +0.1                                 |
| `O2_sigma_abs`    | 2%                     | 3.817        | 2.333             | -0.3                                 |
| `coh_F4_C4_beta`  | 2%                     | 0.6641       | 0.7472            | +0.3                                 |
| `coh_F4_C4_alpha` | 1%                     | 0.7475       | 0.6944            | -0.4                                 |
| `coh_F4_C4_gamma` | 1%                     | 0.7004       | 0.8508            | +0.4                                 |
| `F3_drift_sd`     | 1%                     | 7.828        | 6.019             | -0.2                                 |
| `O2_theta_rel`    | 1%                     | 0.07015      | 0.1111            | +0.4                                 |

## N1: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 22%                    | 0.8088       | 0.6987            | -1.1                                 |
| `coh_F3_F4_beta`    | 15%                    | 0.7469       | 0.706             | -0.1                                 |
| `coh_C4_O2_beta`    | 10%                    | 0.3651       | 0.4811            | +0.6                                 |
| `coh_F3_F4_gamma`   | 10%                    | 0.7407       | 0.7417            | +0.0                                 |
| `C3_theta_abs`      | 8%                     | 4.167        | 13.56             | +1.5                                 |
| `O1_env_sigma_mean` | 5%                     | 1.044        | 1.739             | +0.8                                 |
| `C3_env_sigma_mean` | 5%                     | 1.547        | 2.444             | +1.0                                 |
| `coh_C4_O2_theta`   | 4%                     | 0.3027       | 0.4349            | +0.7                                 |
| `coh_F4_C4_beta`    | 4%                     | 0.7989       | 0.7134            | -0.3                                 |
| `coh_F3_F4_alpha`   | 4%                     | 0.8372       | 0.7048            | -0.7                                 |
| `coh_F3_F4_delta`   | 3%                     | 0.7644       | 0.7483            | -0.1                                 |
| `C3_env_alpha_mean` | 1%                     | 2.323        | 3.518             | +0.9                                 |

## N2: what the classifier leans on

| Feature                 | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `O1_gamma_abs`          | 16%                    | 0.3303       | 0.8003            | +1.2                                 |
| `coh_F3_F4_beta`        | 12%                    | 0.5923       | 0.6906            | +0.3                                 |
| `coh_C4_O2_theta`       | 11%                    | 0.2773       | 0.4341            | +1.0                                 |
| `coh_F3_F4_sigma`       | 8%                     | 0.6266       | 0.7434            | +0.6                                 |
| `coh_F4_C4_theta`       | 5%                     | 0.7628       | 0.695             | -0.7                                 |
| `EOG_bipolar_rms`       | 4%                     | 8.984        | 6.765             | -0.4                                 |
| `coh_F4_C4_delta`       | 4%                     | 0.7747       | 0.6894            | -0.7                                 |
| `coh_F4_O2_beta`        | 4%                     | 0.2336       | 0.2556            | +0.1                                 |
| `coh_F3_F4_gamma`       | 4%                     | 0.6027       | 0.6977            | +0.3                                 |
| `O1_zero_diff_fraction` | 3%                     | 0.02214      | 0.01641           | -0.5                                 |
| `coh_C4_O2_beta`        | 3%                     | 0.4037       | 0.4662            | +0.3                                 |
| `O2_theta_abs`          | 3%                     | 19.66        | 14.71             | -0.2                                 |

## N3: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_C4_O2_alpha`   | 27%                    | 0.267        | 0.4364            | +1.8                                 |
| `coh_C4_O2_theta`   | 13%                    | 0.292        | 0.4331            | +1.2                                 |
| `coh_F3_F4_sigma`   | 10%                    | 0.5957       | 0.741             | +1.5                                 |
| `coh_F4_O2_alpha`   | 10%                    | 0.1183       | 0.2128            | +2.0                                 |
| `F4_gamma_abs`      | 5%                     | 0.5145       | 0.555             | +0.1                                 |
| `F3_env_alpha_mean` | 5%                     | 4.263        | 3.671             | -0.1                                 |
| `EOG_bipolar_rms`   | 4%                     | 20.17        | 12.51             | -0.9                                 |
| `coh_F3_F4_beta`    | 3%                     | 0.6159       | 0.6794            | +0.4                                 |
| `F4_alpha_abs`      | 2%                     | 13.87        | 10.66             | -0.1                                 |
| `C3_beta_abs`       | 2%                     | 1.453        | 2.677             | +0.9                                 |
| `O1_gamma_abs`      | 2%                     | 0.3076       | 0.4422            | +0.4                                 |
| `C4_gamma_abs`      | 1%                     | 0.4464       | 0.7061            | +1.0                                 |

## R: what the classifier leans on

| Feature                 | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `F3_slope_30_45`        | 23%                    | -4.876       | -2.417            | +1.3                                 |
| `O2_perm_entropy`       | 16%                    | 0.8408       | 0.8781            | +1.0                                 |
| `coh_F4_O2_gamma`       | 13%                    | 0.1387       | 0.2795            | +2.5                                 |
| `F3_offset_30_45`       | 9%                     | 6.139        | 2.448             | -1.2                                 |
| `O1_gamma_rel`          | 9%                     | 0.006883     | 0.0144            | +1.3                                 |
| `coh_C4_O2_theta`       | 5%                     | 0.2631       | 0.4426            | +1.0                                 |
| `F4_offset_30_45`       | 3%                     | 5.729        | 2.564             | -0.9                                 |
| `O1_zero_diff_fraction` | 2%                     | 0.0267       | 0.02071           | -0.2                                 |
| `O1_perm_entropy`       | 2%                     | 0.8425       | 0.8791            | +0.9                                 |
| `F4_slope_30_45`        | 2%                     | -4.646       | -2.47             | +1.0                                 |
| `coh_F3_F4_alpha`       | 2%                     | 0.7826       | 0.7051            | -0.4                                 |
| `coh_F3_F4_beta`        | 1%                     | 0.5543       | 0.6816            | +0.5                                 |
