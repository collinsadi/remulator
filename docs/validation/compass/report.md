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
| W     | 0.997                        | 1020        | 1065             | 323      |
| N1    | 0.999                        | 267         | 851              | 323      |
| N2    | 0.999                        | 4535        | 2929             | 323      |
| N3    | 0.995                        | 429         | 1408             | 323      |
| R     | 1.000                        | 1217        | 1427             | 323      |

## W: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F3_F4_gamma`   | 22%                    | 0.5505       | 0.8491            | +0.7                                 |
| `coh_F4_C4_theta`   | 21%                    | 0.7893       | 0.6526            | -1.6                                 |
| `coh_F3_F4_alpha`   | 13%                    | 0.7934       | 0.6576            | -0.7                                 |
| `coh_F3_F4_beta`    | 8%                     | 0.5746       | 0.7169            | +0.5                                 |
| `coh_F4_C4_delta`   | 6%                     | 0.7815       | 0.6441            | -1.3                                 |
| `coh_F4_C4_sigma`   | 5%                     | 0.73         | 0.6761            | -0.3                                 |
| `O2_sigma_abs`      | 3%                     | 3.817        | 2.301             | -0.3                                 |
| `O2_env_sigma_mean` | 3%                     | 2.116        | 1.756             | -0.2                                 |
| `coh_F4_C4_alpha`   | 2%                     | 0.7475       | 0.655             | -0.7                                 |
| `O2_perm_entropy`   | 1%                     | 0.9076       | 0.9402            | +0.3                                 |
| `coh_F4_C4_beta`    | 1%                     | 0.6641       | 0.7153            | +0.2                                 |
| `coh_F3_F4_sigma`   | 1%                     | 0.6879       | 0.6692            | -0.1                                 |

## N1: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 37%                    | 0.8088       | 0.6614            | -1.5                                 |
| `coh_F3_F4_beta`    | 14%                    | 0.7469       | 0.6796            | -0.2                                 |
| `coh_F3_F4_gamma`   | 11%                    | 0.7407       | 0.7244            | -0.0                                 |
| `coh_F3_F4_alpha`   | 5%                     | 0.8372       | 0.6732            | -0.9                                 |
| `C3_theta_abs`      | 4%                     | 4.167        | 12.98             | +1.4                                 |
| `coh_F4_C4_alpha`   | 3%                     | 0.7877       | 0.6597            | -0.9                                 |
| `O1_env_sigma_mean` | 3%                     | 1.044        | 1.717             | +0.8                                 |
| `coh_F4_C4_delta`   | 3%                     | 0.754        | 0.6473            | -0.9                                 |
| `C3_env_sigma_mean` | 2%                     | 1.547        | 2.399             | +0.9                                 |
| `O2_perm_entropy`   | 2%                     | 0.8983       | 0.9099            | +0.2                                 |
| `F3_offset_2_30`    | 2%                     | 0.9296       | 1.681             | +1.1                                 |
| `coh_F3_F4_theta`   | 1%                     | 0.7893       | 0.6892            | -0.6                                 |

## N2: what the classifier leans on

| Feature           | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `O1_gamma_abs`    | 20%                    | 0.3303       | 0.8891            | +1.5                                 |
| `coh_F4_C4_theta` | 18%                    | 0.7628       | 0.6574            | -1.0                                 |
| `coh_F3_F4_beta`  | 9%                     | 0.5923       | 0.6671            | +0.2                                 |
| `coh_F4_C4_delta` | 9%                     | 0.7747       | 0.6542            | -1.0                                 |
| `coh_F4_O2_beta`  | 8%                     | 0.2336       | 0.2107            | -0.1                                 |
| `O2_perm_entropy` | 6%                     | 0.8258       | 0.8712            | +0.9                                 |
| `coh_F3_F4_gamma` | 5%                     | 0.6027       | 0.6788            | +0.2                                 |
| `O2_theta_abs`    | 5%                     | 19.66        | 12.68             | -0.3                                 |
| `coh_C4_O2_beta`  | 3%                     | 0.4037       | 0.4208            | +0.1                                 |
| `coh_F3_F4_sigma` | 3%                     | 0.6266       | 0.7173            | +0.5                                 |
| `coh_F4_C4_alpha` | 2%                     | 0.7587       | 0.6676            | -0.8                                 |
| `coh_F4_C4_beta`  | 1%                     | 0.6916       | 0.6613            | -0.2                                 |

## N3: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 31%                    | 0.754        | 0.6505            | -1.6                                 |
| `coh_F4_C4_delta`   | 18%                    | 0.7734       | 0.6601            | -1.7                                 |
| `F3_env_alpha_mean` | 7%                     | 4.263        | 3.688             | -0.1                                 |
| `coh_C4_O2_beta`    | 5%                     | 0.4176       | 0.4196            | +0.0                                 |
| `coh_C4_O2_alpha`   | 4%                     | 0.267        | 0.3887            | +1.3                                 |
| `coh_F4_C4_alpha`   | 4%                     | 0.7592       | 0.6637            | -1.3                                 |
| `F4_gamma_abs`      | 3%                     | 0.5145       | 0.5761            | +0.1                                 |
| `coh_F4_O2_beta`    | 3%                     | 0.2553       | 0.2125            | -0.2                                 |
| `C4_perm_entropy`   | 2%                     | 0.7563       | 0.8051            | +1.4                                 |
| `C4_slope_2_30`     | 2%                     | -2.999       | -2.645            | +1.4                                 |
| `C3_slope_2_30`     | 2%                     | -2.996       | -2.646            | +1.2                                 |
| `coh_F3_F4_sigma`   | 2%                     | 0.5957       | 0.7143            | +1.2                                 |

## R: what the classifier leans on

| Feature                 | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `O2_perm_entropy`       | 34%                    | 0.8408       | 0.8958            | +1.4                                 |
| `O1_gamma_rel`          | 20%                    | 0.006883     | 0.02397           | +3.0                                 |
| `F3_slope_30_45`        | 12%                    | -4.876       | -2.425            | +1.3                                 |
| `O1_perm_entropy`       | 9%                     | 0.8425       | 0.8925            | +1.2                                 |
| `coh_F3_F4_alpha`       | 5%                     | 0.7826       | 0.6763            | -0.6                                 |
| `F3_offset_30_45`       | 4%                     | 6.139        | 2.464             | -1.2                                 |
| `O2_gamma_rel`          | 3%                     | 0.006767     | 0.02352           | +2.8                                 |
| `O1_zero_diff_fraction` | 2%                     | 0.0267       | 0.0194            | -0.3                                 |
| `coh_F3_F4_theta`       | 2%                     | 0.807        | 0.6935            | -1.0                                 |
| `F4_offset_2_30`        | 2%                     | 1.728        | 1.765             | +0.1                                 |
| `F4_offset_30_45`       | 1%                     | 5.729        | 2.614             | -0.9                                 |
| `coh_F3_F4_sigma`       | 1%                     | 0.6978       | 0.6735            | -0.1                                 |
