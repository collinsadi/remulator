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
| W     | 0.999                        | 1020        | 1044             | 323      |
| N1    | 0.998                        | 267         | 852              | 323      |
| N2    | 1.000                        | 4535        | 2855             | 323      |
| N3    | 1.000                        | 429         | 1432             | 323      |
| R     | 1.000                        | 1217        | 1497             | 323      |

## W: what the classifier leans on

| Feature                | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ---------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F3_F4_alpha`      | 18%                    | 0.7934       | 0.5688            | -1.2                                 |
| `EOG_bipolar_rms`      | 14%                    | 17.65        | 3.111             | -0.9                                 |
| `coh_F3_F4_theta`      | 13%                    | 0.7314       | 0.551             | -1.7                                 |
| `coh_C4_O2_alpha`      | 9%                     | 0.335        | 0.6714            | +2.0                                 |
| `coh_F4_O2_alpha`      | 5%                     | 0.2235       | 0.5057            | +2.2                                 |
| `coh_F3_F4_gamma`      | 5%                     | 0.5505       | 0.7783            | +0.5                                 |
| `O2_sigma_abs`         | 5%                     | 3.817        | 1.973             | -0.3                                 |
| `C4_kurtosis`          | 4%                     | 0.9583       | -0.03953          | -0.2                                 |
| `F4_kurtosis`          | 4%                     | 1.675        | -0.02646          | -0.5                                 |
| `O1_env_sigma_mean`    | 2%                     | 1.933        | 1.562             | -0.3                                 |
| `O2_env_sigma_mean`    | 1%                     | 2.116        | 1.661             | -0.3                                 |
| `O2_env_sigma_mod_1_2` | 1%                     | 0.4342       | 0.2337            | -0.3                                 |

## N1: what the classifier leans on

| Feature                 | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_O2_alpha`       | 23%                    | 0.2078       | 0.4773            | +2.4                                 |
| `coh_C4_O2_alpha`       | 16%                    | 0.3473       | 0.621             | +1.2                                 |
| `C3_theta_abs`          | 14%                    | 4.167        | 15.1              | +1.7                                 |
| `coh_C4_O2_theta`       | 7%                     | 0.3027       | 0.5552            | +1.3                                 |
| `coh_F4_C4_delta`       | 5%                     | 0.754        | 0.682             | -0.6                                 |
| `C3_offset_30_45`       | 3%                     | 2.777        | 0.2482            | -0.7                                 |
| `O1_zero_diff_fraction` | 2%                     | 0.01771      | 0.01263           | -0.7                                 |
| `O2_env_alpha_mean`     | 2%                     | 2.005        | 3.067             | +0.4                                 |
| `coh_F3_F4_delta`       | 2%                     | 0.7644       | 0.6154            | -0.9                                 |
| `F3_kurtosis`           | 2%                     | 0.8524       | 0.08228           | -0.4                                 |
| `O2_theta_abs`          | 2%                     | 2.559        | 8.9               | +0.5                                 |
| `O2_delta_fast_abs`     | 2%                     | 5.096        | 18.39             | +0.6                                 |

## N2: what the classifier leans on

| Feature                 | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_F4_O2_alpha`       | 29%                    | 0.1664       | 0.4084            | +2.5                                 |
| `coh_C4_O2_alpha`       | 17%                    | 0.3291       | 0.5687            | +1.7                                 |
| `coh_C4_O2_theta`       | 11%                    | 0.2773       | 0.4988            | +1.4                                 |
| `coh_F3_F4_beta`        | 6%                     | 0.5923       | 0.4238            | -0.6                                 |
| `C3_env_alpha_mean`     | 4%                     | 2.979        | 3.88              | +0.4                                 |
| `O1_zero_diff_fraction` | 4%                     | 0.02214      | 0.01406           | -0.7                                 |
| `O1_gamma_abs`          | 3%                     | 0.3303       | 0.797             | +1.2                                 |
| `O2_slope_30_45`        | 3%                     | -2.542       | -0.8301           | +1.0                                 |
| `coh_F4_C4_delta`       | 2%                     | 0.7747       | 0.6853            | -0.8                                 |
| `O2_theta_abs`          | 2%                     | 19.66        | 12.83             | -0.3                                 |
| `coh_C4_O2_beta`        | 2%                     | 0.4037       | 0.3345            | -0.3                                 |
| `coh_F4_O2_theta`       | 1%                     | 0.1408       | 0.2968            | +1.7                                 |

## N3: what the classifier leans on

| Feature           | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `coh_C4_O2_alpha` | 22%                    | 0.267        | 0.4731            | +2.1                                 |
| `coh_F3_F4_beta`  | 18%                    | 0.6159       | 0.409             | -1.2                                 |
| `coh_F4_O2_alpha` | 16%                    | 0.1183       | 0.2911            | +3.6                                 |
| `coh_F4_C4_beta`  | 9%                     | 0.6868       | 0.5434            | -1.3                                 |
| `C3_gamma_abs`    | 7%                     | 0.418        | 0.8259            | +1.0                                 |
| `EOG_bipolar_rms` | 7%                     | 20.17        | 11.7              | -1.0                                 |
| `C4_gamma_abs`    | 5%                     | 0.4464       | 0.924             | +1.8                                 |
| `F4_theta_abs`    | 2%                     | 54.45        | 32.6              | -0.6                                 |
| `coh_C4_O2_beta`  | 2%                     | 0.4176       | 0.321             | -0.4                                 |
| `coh_F4_C4_theta` | 1%                     | 0.754        | 0.6699            | -1.3                                 |
| `C3_perm_entropy` | 1%                     | 0.7621       | 0.8112            | +1.3                                 |
| `O2_slope_30_45`  | 1%                     | -2.42        | -0.8804           | +0.9                                 |

## R: what the classifier leans on

| Feature                 | Share of its decisions | Real, median | Simulated, median | Apart, in spreads of the real nights |
| ----------------------- | ---------------------- | ------------ | ----------------- | ------------------------------------ |
| `F3_slope_30_45`        | 29%                    | -4.876       | -1.641            | +1.7                                 |
| `F3_offset_30_45`       | 23%                    | 6.139        | 1.253             | -1.6                                 |
| `O2_perm_entropy`       | 13%                    | 0.8408       | 0.8859            | +1.2                                 |
| `F4_offset_30_45`       | 8%                     | 5.729        | 1.513             | -1.3                                 |
| `F4_slope_30_45`        | 8%                     | -4.646       | -1.79             | +1.3                                 |
| `coh_F3_F4_alpha`       | 6%                     | 0.7826       | 0.5238            | -1.5                                 |
| `coh_F3_F4_sigma`       | 2%                     | 0.6978       | 0.5057            | -0.9                                 |
| `coh_F3_F4_theta`       | 2%                     | 0.807        | 0.6221            | -1.6                                 |
| `O1_gamma_rel`          | 2%                     | 0.006883     | 0.01602           | +1.6                                 |
| `coh_F3_F4_delta`       | 1%                     | 0.7899       | 0.6105            | -1.1                                 |
| `O1_zero_diff_fraction` | 1%                     | 0.0267       | 0.01693           | -0.4                                 |
| `F3_sigma_abs`          | 1%                     | 2.498        | 2.496             | -0.0                                 |
