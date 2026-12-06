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
| W     | 0.999                        | 1020        | 1065             | 323      |
| N1    | 0.999                        | 267         | 851              | 323      |
| N2    | 0.999                        | 4535        | 2929             | 323      |
| N3    | 0.993                        | 429         | 1408             | 323      |
| R     | 1.000                        | 1217        | 1427             | 323      |

## W: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F3_F4_gamma`   | 22%                    | 0.5505       | 0.848             | +0.7                                 |
| `coh_F4_C4_theta`   | 21%                    | 0.7893       | 0.6597            | -1.5                                 |
| `coh_F3_F4_alpha`   | 13%                    | 0.7934       | 0.66              | -0.7                                 |
| `coh_F3_F4_beta`    | 8%                     | 0.5746       | 0.7125            | +0.4                                 |
| `coh_F4_C4_delta`   | 7%                     | 0.7815       | 0.6482            | -1.3                                 |
| `coh_F4_C4_sigma`   | 5%                     | 0.73         | 0.6828            | -0.2                                 |
| `O2_sigma_abs`      | 3%                     | 3.817        | 2.289             | -0.3                                 |
| `O2_env_sigma_mean` | 1%                     | 2.116        | 1.754             | -0.2                                 |
| `coh_F3_F4_sigma`   | 1%                     | 0.6879       | 0.6645            | -0.1                                 |
| `O2_perm_entropy`   | 1%                     | 0.9076       | 0.9389            | +0.3                                 |
| `coh_F4_C4_alpha`   | 1%                     | 0.7475       | 0.6618            | -0.6                                 |
| `coh_F4_C4_beta`    | 1%                     | 0.6641       | 0.7192            | +0.2                                 |

## N1: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 37%                    | 0.8088       | 0.6651            | -1.4                                 |
| `coh_F3_F4_beta`    | 14%                    | 0.7469       | 0.6718            | -0.2                                 |
| `coh_F3_F4_gamma`   | 10%                    | 0.7407       | 0.7167            | -0.1                                 |
| `C3_theta_abs`      | 6%                     | 4.167        | 12.98             | +1.4                                 |
| `coh_F3_F4_alpha`   | 5%                     | 0.8372       | 0.6686            | -0.9                                 |
| `O1_env_sigma_mean` | 3%                     | 1.044        | 1.717             | +0.8                                 |
| `coh_F4_C4_alpha`   | 3%                     | 0.7877       | 0.665             | -0.8                                 |
| `coh_F4_C4_delta`   | 3%                     | 0.754        | 0.6454            | -0.9                                 |
| `C3_env_sigma_mean` | 2%                     | 1.547        | 2.401             | +0.9                                 |
| `O2_env_alpha_mean` | 1%                     | 2.005        | 3.052             | +0.4                                 |
| `O2_delta_fast_abs` | 1%                     | 5.096        | 15.84             | +0.5                                 |
| `C3_env_alpha_mean` | 1%                     | 2.323        | 3.449             | +0.8                                 |

## N2: what the classifier leans on

| Feature           | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `O1_gamma_abs`    | 19%                    | 0.3303       | 0.7864            | +1.2                                 |
| `coh_F4_C4_theta` | 18%                    | 0.7628       | 0.6607            | -1.0                                 |
| `coh_F3_F4_beta`  | 10%                    | 0.5923       | 0.6557            | +0.2                                 |
| `coh_F4_C4_delta` | 8%                     | 0.7747       | 0.6547            | -1.0                                 |
| `coh_F4_O2_beta`  | 7%                     | 0.2336       | 0.2184            | -0.1                                 |
| `coh_F3_F4_gamma` | 5%                     | 0.6027       | 0.6706            | +0.2                                 |
| `O2_theta_abs`    | 5%                     | 19.66        | 14.47             | -0.2                                 |
| `coh_F3_F4_sigma` | 3%                     | 0.6266       | 0.7118            | +0.5                                 |
| `coh_C4_O2_beta`  | 2%                     | 0.4037       | 0.4226            | +0.1                                 |
| `coh_F4_C4_beta`  | 2%                     | 0.6916       | 0.6716            | -0.1                                 |
| `coh_F4_C4_alpha` | 2%                     | 0.7587       | 0.6712            | -0.7                                 |
| `coh_C4_O2_theta` | 2%                     | 0.2773       | 0.3871            | +0.7                                 |

## N3: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 32%                    | 0.754        | 0.655             | -1.6                                 |
| `coh_F4_C4_delta`   | 10%                    | 0.7734       | 0.6717            | -1.5                                 |
| `coh_F4_C4_alpha`   | 8%                     | 0.7592       | 0.6673            | -1.2                                 |
| `coh_C4_O2_alpha`   | 7%                     | 0.267        | 0.389             | +1.3                                 |
| `F3_env_alpha_mean` | 7%                     | 4.263        | 3.609             | -0.1                                 |
| `coh_C4_O2_beta`    | 5%                     | 0.4176       | 0.4201            | +0.0                                 |
| `EOG_bipolar_rms`   | 5%                     | 20.17        | 12.74             | -0.9                                 |
| `F4_gamma_abs`      | 3%                     | 0.5145       | 0.5467            | +0.1                                 |
| `C3_slope_2_30`     | 2%                     | -2.996       | -2.691            | +1.0                                 |
| `C3_beta_abs`       | 2%                     | 1.453        | 2.581             | +0.9                                 |
| `coh_F4_O2_beta`    | 2%                     | 0.2553       | 0.22              | -0.2                                 |
| `C3_sd_raw`         | 1%                     | 33.98        | 30.56             | -0.1                                 |

## R: what the classifier leans on

| Feature                 | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `F3_slope_30_45`        | 30%                    | -4.876       | -2.391            | +1.3                                 |
| `O2_perm_entropy`       | 16%                    | 0.8408       | 0.8785            | +1.0                                 |
| `F3_offset_30_45`       | 13%                    | 6.139        | 2.394             | -1.3                                 |
| `O1_gamma_rel`          | 9%                     | 0.006883     | 0.01443           | +1.3                                 |
| `coh_F3_F4_theta`       | 6%                     | 0.807        | 0.6859            | -1.0                                 |
| `F4_offset_30_45`       | 4%                     | 5.729        | 2.537             | -1.0                                 |
| `coh_F3_F4_alpha`       | 3%                     | 0.7826       | 0.6687            | -0.6                                 |
| `F4_slope_30_45`        | 3%                     | -4.646       | -2.451            | +1.0                                 |
| `O1_perm_entropy`       | 2%                     | 0.8425       | 0.8796            | +0.9                                 |
| `coh_F4_O2_gamma`       | 2%                     | 0.1387       | 0.2465            | +1.9                                 |
| `O1_zero_diff_fraction` | 2%                     | 0.0267       | 0.02084           | -0.2                                 |
| `F4_sd_raw`             | 1%                     | 13.22        | 11.23             | -0.3                                 |
