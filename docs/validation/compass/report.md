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
| N3    | 0.994                        | 429         | 1408             | 323      |
| R     | 1.000                        | 1217        | 1427             | 323      |

## W: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F3_F4_gamma`   | 23%                    | 0.5505       | 0.8489            | +0.7                                 |
| `coh_F4_C4_theta`   | 21%                    | 0.7893       | 0.6539            | -1.6                                 |
| `coh_F3_F4_alpha`   | 13%                    | 0.7934       | 0.6637            | -0.7                                 |
| `coh_F3_F4_beta`    | 8%                     | 0.5746       | 0.7169            | +0.5                                 |
| `coh_F4_C4_delta`   | 6%                     | 0.7815       | 0.644             | -1.3                                 |
| `coh_F4_C4_sigma`   | 5%                     | 0.73         | 0.6761            | -0.3                                 |
| `O2_sigma_abs`      | 4%                     | 3.817        | 2.301             | -0.3                                 |
| `O2_env_sigma_mean` | 3%                     | 2.116        | 1.756             | -0.2                                 |
| `coh_F4_C4_alpha`   | 2%                     | 0.7475       | 0.6589            | -0.6                                 |
| `coh_F3_F4_sigma`   | 1%                     | 0.6879       | 0.6695            | -0.1                                 |
| `O2_perm_entropy`   | 1%                     | 0.9076       | 0.9403            | +0.3                                 |
| `coh_F4_C4_beta`    | 1%                     | 0.6641       | 0.7153            | +0.2                                 |

## N1: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 35%                    | 0.8088       | 0.6593            | -1.5                                 |
| `coh_F3_F4_beta`    | 14%                    | 0.7469       | 0.682             | -0.2                                 |
| `coh_F3_F4_gamma`   | 12%                    | 0.7407       | 0.7266            | -0.0                                 |
| `coh_F3_F4_alpha`   | 6%                     | 0.8372       | 0.6746            | -0.9                                 |
| `coh_F4_C4_delta`   | 4%                     | 0.754        | 0.6417            | -1.0                                 |
| `C3_theta_abs`      | 4%                     | 4.167        | 13.27             | +1.4                                 |
| `O1_env_sigma_mean` | 3%                     | 1.044        | 1.718             | +0.8                                 |
| `coh_F4_C4_alpha`   | 3%                     | 0.7877       | 0.6605            | -0.9                                 |
| `C3_env_sigma_mean` | 2%                     | 1.547        | 2.399             | +0.9                                 |
| `F3_offset_2_30`    | 2%                     | 0.9296       | 1.682             | +1.1                                 |
| `O2_delta_fast_abs` | 2%                     | 5.096        | 16.2              | +0.5                                 |
| `coh_F3_F4_theta`   | 1%                     | 0.7893       | 0.6881            | -0.6                                 |

## N2: what the classifier leans on

| Feature           | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta` | 19%                    | 0.7628       | 0.6553            | -1.1                                 |
| `O1_gamma_abs`    | 14%                    | 0.3303       | 0.7875            | +1.2                                 |
| `coh_F3_F4_beta`  | 13%                    | 0.5923       | 0.6694            | +0.3                                 |
| `coh_F4_C4_delta` | 12%                    | 0.7747       | 0.6472            | -1.1                                 |
| `coh_F4_O2_beta`  | 7%                     | 0.2336       | 0.2138            | -0.1                                 |
| `coh_F3_F4_gamma` | 7%                     | 0.6027       | 0.6812            | +0.2                                 |
| `coh_F3_F4_sigma` | 3%                     | 0.6266       | 0.7172            | +0.5                                 |
| `O2_perm_entropy` | 3%                     | 0.8258       | 0.8604            | +0.7                                 |
| `coh_F4_C4_beta`  | 3%                     | 0.6916       | 0.6637            | -0.1                                 |
| `coh_C4_O2_beta`  | 3%                     | 0.4037       | 0.4198            | +0.1                                 |
| `coh_F4_C4_alpha` | 2%                     | 0.7587       | 0.6678            | -0.8                                 |
| `O2_theta_abs`    | 2%                     | 19.66        | 14.55             | -0.2                                 |

## N3: what the classifier leans on

| Feature             | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_C4_theta`   | 34%                    | 0.754        | 0.6488            | -1.7                                 |
| `coh_F4_C4_delta`   | 21%                    | 0.7734       | 0.6552            | -1.8                                 |
| `coh_C4_O2_beta`    | 6%                     | 0.4176       | 0.4188            | +0.0                                 |
| `F3_env_alpha_mean` | 5%                     | 4.263        | 3.689             | -0.1                                 |
| `coh_C4_O2_alpha`   | 4%                     | 0.267        | 0.3887            | +1.3                                 |
| `coh_F4_C4_alpha`   | 4%                     | 0.7592       | 0.6636            | -1.3                                 |
| `coh_F3_F4_sigma`   | 2%                     | 0.5957       | 0.7142            | +1.2                                 |
| `F4_env_alpha_mean` | 2%                     | 4.245        | 3.838             | -0.1                                 |
| `coh_F4_O2_beta`    | 2%                     | 0.2553       | 0.2156            | -0.2                                 |
| `C3_slope_2_30`     | 2%                     | -2.996       | -2.683            | +1.0                                 |
| `EOG_bipolar_rms`   | 1%                     | 20.17        | 13.46             | -0.8                                 |
| `C3_sd_raw`         | 1%                     | 33.98        | 29.68             | -0.2                                 |

## R: what the classifier leans on

| Feature                 | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `F3_slope_30_45`        | 29%                    | -4.876       | -2.43             | +1.3                                 |
| `O2_perm_entropy`       | 26%                    | 0.8408       | 0.8876            | +1.2                                 |
| `F3_offset_30_45`       | 11%                    | 6.139        | 2.47              | -1.2                                 |
| `O1_gamma_rel`          | 8%                     | 0.006883     | 0.0145            | +1.4                                 |
| `coh_F3_F4_theta`       | 5%                     | 0.807        | 0.6915            | -1.0                                 |
| `O1_perm_entropy`       | 4%                     | 0.8425       | 0.8835            | +1.0                                 |
| `coh_F4_O2_gamma`       | 2%                     | 0.1387       | 0.2412            | +1.8                                 |
| `coh_F3_F4_alpha`       | 2%                     | 0.7826       | 0.6773            | -0.6                                 |
| `F4_offset_30_45`       | 2%                     | 5.729        | 2.609             | -0.9                                 |
| `O1_zero_diff_fraction` | 2%                     | 0.0267       | 0.01966           | -0.3                                 |
| `F4_offset_2_30`        | 1%                     | 1.728        | 1.773             | +0.1                                 |
| `O1_offset_2_30`        | 1%                     | 1.414        | 1.362             | -0.0                                 |
