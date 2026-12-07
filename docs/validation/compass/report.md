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
| W     | 0.998                        | 1020        | 1065             | 323      |
| N1    | 0.998                        | 267         | 851              | 323      |
| N2    | 0.999                        | 4535        | 2929             | 323      |
| N3    | 0.992                        | 429         | 1408             | 323      |
| R     | 1.000                        | 1217        | 1427             | 323      |

## W: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F3_F4_gamma`   | 23%                    | 0.5505       | 0.8484            | +0.7                                 |
| `coh_F4_C4_theta`   | 21%                    | 0.7893       | 0.6527            | -1.6                                 |
| `coh_F3_F4_alpha`   | 12%                    | 0.7934       | 0.6632            | -0.7                                 |
| `coh_F3_F4_beta`    | 8%                     | 0.5746       | 0.7169            | +0.5                                 |
| `coh_F4_C4_delta`   | 7%                     | 0.7815       | 0.6428            | -1.3                                 |
| `coh_F4_C4_sigma`   | 5%                     | 0.73         | 0.6774            | -0.3                                 |
| `O2_sigma_abs`      | 3%                     | 3.817        | 2.302             | -0.3                                 |
| `O2_env_sigma_mean` | 2%                     | 2.116        | 1.754             | -0.2                                 |
| `coh_F4_C4_alpha`   | 2%                     | 0.7475       | 0.6577            | -0.7                                 |
| `O2_perm_entropy`   | 2%                     | 0.9076       | 0.9401            | +0.3                                 |
| `coh_F4_C4_beta`    | 1%                     | 0.6641       | 0.715             | +0.2                                 |
| `O1_perm_entropy`   | 1%                     | 0.905        | 0.9416            | +0.3                                 |

## N1: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 35%                    | 0.8088       | 0.6599            | -1.5                                 |
| `coh_F3_F4_beta`    | 14%                    | 0.7469       | 0.6822            | -0.2                                 |
| `coh_F3_F4_gamma`   | 12%                    | 0.7407       | 0.7251            | -0.0                                 |
| `C3_theta_abs`      | 6%                     | 4.167        | 13.28             | +1.4                                 |
| `coh_F3_F4_alpha`   | 6%                     | 0.8372       | 0.6737            | -0.9                                 |
| `coh_F4_C4_delta`   | 4%                     | 0.754        | 0.6419            | -1.0                                 |
| `O1_env_sigma_mean` | 3%                     | 1.044        | 1.717             | +0.8                                 |
| `coh_F4_C4_alpha`   | 3%                     | 0.7877       | 0.661             | -0.9                                 |
| `O2_delta_fast_abs` | 2%                     | 5.096        | 16.28             | +0.5                                 |
| `C3_env_sigma_mean` | 1%                     | 1.547        | 2.408             | +1.0                                 |
| `coh_F3_F4_theta`   | 1%                     | 0.7893       | 0.6881            | -0.6                                 |
| `F3_offset_30_45`   | 1%                     | 2.944        | 1.232             | -0.6                                 |

## N2: what the classifier leans on

| Feature           | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta` | 18%                    | 0.7628       | 0.6559            | -1.0                                 |
| `O1_gamma_abs`    | 15%                    | 0.3303       | 0.7848            | +1.2                                 |
| `coh_F3_F4_beta`  | 13%                    | 0.5923       | 0.6691            | +0.3                                 |
| `coh_F4_C4_delta` | 13%                    | 0.7747       | 0.6475            | -1.1                                 |
| `coh_F3_F4_gamma` | 7%                     | 0.6027       | 0.681             | +0.2                                 |
| `coh_F4_O2_beta`  | 7%                     | 0.2336       | 0.2135            | -0.1                                 |
| `coh_F3_F4_sigma` | 3%                     | 0.6266       | 0.7176            | +0.5                                 |
| `coh_C4_O2_beta`  | 3%                     | 0.4037       | 0.4204            | +0.1                                 |
| `coh_F4_C4_beta`  | 3%                     | 0.6916       | 0.6637            | -0.1                                 |
| `O2_perm_entropy` | 3%                     | 0.8258       | 0.8602            | +0.7                                 |
| `coh_F4_C4_alpha` | 2%                     | 0.7587       | 0.6676            | -0.8                                 |
| `O2_theta_abs`    | 2%                     | 19.66        | 14.53             | -0.2                                 |

## N3: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 32%                    | 0.754        | 0.6492            | -1.7                                 |
| `coh_F4_C4_delta`   | 21%                    | 0.7734       | 0.6557            | -1.8                                 |
| `F3_env_alpha_mean` | 6%                     | 4.263        | 3.692             | -0.1                                 |
| `coh_C4_O2_beta`    | 6%                     | 0.4176       | 0.418             | +0.0                                 |
| `coh_F4_C4_alpha`   | 5%                     | 0.7592       | 0.6633            | -1.3                                 |
| `coh_C4_O2_alpha`   | 4%                     | 0.267        | 0.388             | +1.2                                 |
| `F4_gamma_abs`      | 3%                     | 0.5145       | 0.5751            | +0.1                                 |
| `coh_F4_O2_beta`    | 2%                     | 0.2553       | 0.2152            | -0.2                                 |
| `C3_slope_2_30`     | 2%                     | -2.996       | -2.683            | +1.0                                 |
| `EOG_bipolar_rms`   | 2%                     | 20.17        | 13.45             | -0.8                                 |
| `coh_F3_F4_sigma`   | 2%                     | 0.5957       | 0.7146            | +1.2                                 |
| `F4_env_alpha_mean` | 1%                     | 4.245        | 3.842             | -0.1                                 |

## R: what the classifier leans on

| Feature                 | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `F3_slope_30_45`        | 28%                    | -4.876       | -2.444            | +1.3                                 |
| `O2_perm_entropy`       | 25%                    | 0.8408       | 0.8877            | +1.2                                 |
| `F3_offset_30_45`       | 11%                    | 6.139        | 2.509             | -1.2                                 |
| `O1_gamma_rel`          | 8%                     | 0.006883     | 0.01441           | +1.3                                 |
| `coh_F3_F4_theta`       | 4%                     | 0.807        | 0.6919            | -1.0                                 |
| `O1_perm_entropy`       | 4%                     | 0.8425       | 0.8837            | +1.0                                 |
| `F4_slope_30_45`        | 2%                     | -4.646       | -2.496            | +1.0                                 |
| `coh_F3_F4_alpha`       | 2%                     | 0.7826       | 0.6775            | -0.6                                 |
| `O1_zero_diff_fraction` | 2%                     | 0.0267       | 0.01966           | -0.3                                 |
| `F4_offset_30_45`       | 2%                     | 5.729        | 2.636             | -0.9                                 |
| `O1_offset_2_30`        | 2%                     | 1.414        | 1.361             | -0.0                                 |
| `coh_F4_O2_gamma`       | 1%                     | 0.1387       | 0.2406            | +1.8                                 |
