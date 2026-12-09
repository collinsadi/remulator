# Validation report: conditions

- Suite: conditions
- Date: 2026-12-09
- Rows: 110 (110 passed, 0 failed, 0 not run)

| Metric                                                                                                                            | Value     | Target         | Result |
| --------------------------------------------------------------------------------------------------------------------------------- | --------- | -------------- | ------ |
| Scored awake within a minute of a quiet moment in N2 (share)                                                                      | 0.0671991 | 0.03 to 0.08   | PASS   |
| Scored awake within a minute of a sound of 45 dB in N2 (share)                                                                    | 0.0728022 | 0.04 to 0.1    | PASS   |
| Scored awake within a minute of a sound of 55 dB in N2 (share)                                                                    | 0.110194  | 0.07 to 0.14   | PASS   |
| Scored awake within a minute of a sound of 65 dB in N2 (share)                                                                    | 0.208897  | 0.15 to 0.27   | PASS   |
| An arousal within a minute of a sound of 45 dB in N2 (share)                                                                      | 0.261905  | 0.17 to 0.31   | PASS   |
| An arousal within a minute of a sound of 65 dB in N2 (share)                                                                      | 0.415377  | 0.36 to 0.56   | PASS   |
| Odds of being scored awake after a sound of 65 dB against 55 dB, in N2 (ratio)                                                    | 2.13224   | 1.3 to 2.7     | PASS   |
| Odds of being scored awake after a sound in N3 against N2 (ratio)                                                                 | 0.506091  | 0.35 to 0.7    | PASS   |
| Odds of being scored awake after a sound in REM against N2 (ratio)                                                                | 0.860272  | 0.65 to 1      | PASS   |
| Apneas and hypopneas an hour of sleep, obstructive sleep apnea set to mild (mean over nights) (per hour)                          | 9.01131   | 5 to 15        | PASS   |
| Apneas and hypopneas an hour of sleep, obstructive sleep apnea set to moderate (mean over nights) (per hour)                      | 24.8567   | 15 to 30       | PASS   |
| Apneas and hypopneas an hour of sleep, obstructive sleep apnea set to severe (mean over nights) (per hour)                        | 38.8231   | >= 30          | PASS   |
| Nights of obstructive or central sleep apnea whose index is in the class it was set to (share)                                    | 0.99      | >= 0.9         | PASS   |
| Counted events that end with an arousal, moderate obstructive sleep apnea (share)                                                 | 0.728503  | 0.7 to 0.8     | PASS   |
| Events an hour of sleep on the back against any other way, moderate obstructive sleep apnea (ratio)                               | 1.89632   | 1.5 to 2.5     | PASS   |
| Mean length of the apneas of NREM sleep, moderate obstructive sleep apnea (s)                                                     | 22.8257   | 20.3 to 27.4   | PASS   |
| Mean length of the hypopneas of NREM sleep, moderate obstructive sleep apnea (s)                                                  | 23.9068   | 18.5 to 25     | PASS   |
| Heart rate after an event that ends with an arousal, against before it (ratio)                                                    | 1.09392   | 1.061 to 1.153 | PASS   |
| Heart rate after an event that ends with no arousal, against before it (ratio)                                                    | 1.07543   | 1.053 to 1.117 | PASS   |
| N1 as a share of sleep in severe obstructive sleep apnea, against without it (ratio)                                              | 1.94385   | >= 1.2         | PASS   |
| N3 as a share of sleep in severe obstructive sleep apnea, against without it (ratio)                                              | 0.520515  | <= 0.9         | PASS   |
| REM as a share of sleep in severe obstructive sleep apnea, against without it (ratio)                                             | 0.808974  | <= 0.97        | PASS   |
| Events an hour in severe obstructive sleep apnea under a mask with air under pressure, all night (per hour)                       | 0         | == 0           | PASS   |
| Events an hour in severe central sleep apnea under the mask, against without it (ratio)                                           | 0.505014  | 0.35 to 0.6    | PASS   |
| Events a rule scorer counts on the recordings, against the events that were made (all nights pooled) (ratio)                      | 0.958163  | 0.85 to 1.15   | PASS   |
| The same on the night it is furthest off: how far the scored index is from the true one (share)                                   | 0.0522388 | <= 0.15        | PASS   |
| From the breath that ends an apnea to the lowest oxygen at the fingertip, on the recordings (mean) (s)                            | 18.711    | 17.2 to 19.7   | PASS   |
| Events an hour a rule scorer counts on a recording of severe apnea under the mask (per hour)                                      | 0         | <= 0.5         | PASS   |
| Agreement of an automatic stager with the truth on nights of sleep apnea (Cohen's kappa, pooled) (Cohen's kappa)                  | 0.735925  | >= 0.65        | PASS   |
| Time to fall asleep in severe insomnia (mean) (min)                                                                               | 40.375    | >= 31          | PASS   |
| Wake after sleep onset in severe insomnia, against without it (ratio)                                                             | 2.12034   | >= 1.3         | PASS   |
| Minutes of N3 in severe insomnia, against without it (ratio)                                                                      | 0.774031  | <= 0.97        | PASS   |
| Minutes of REM sleep in severe insomnia, against without it (ratio)                                                               | 0.555319  | <= 0.97        | PASS   |
| Nights of narcolepsy on which REM sleep comes within 15 minutes of falling asleep (share)                                         | 0.476667  | 0.463 to 0.549 | PASS   |
| The same sleepers' nights without it on which it does (share)                                                                     | 0         | <= 0.015       | PASS   |
| Awakenings in a night of narcolepsy, against without it (ratio)                                                                   | 2.11537   | >= 1.3         | PASS   |
| Eye movements a minute of REM sleep in severe depression, against without it (ratio)                                              | 1.25794   | >= 1.1         | PASS   |
| N3 as a share of sleep in severe depression, against without it (ratio)                                                           | 0.661232  | <= 0.9         | PASS   |
| Time from falling asleep to the first REM sleep in severe depression, against without it (ratio)                                  | 0.554271  | <= 0.85        | PASS   |
| Wake in the last two hours of the night in severe depression, against without it (ratio)                                          | 2.00085   | >= 1.3         | PASS   |
| Length of a stretch of REM sleep with frequent nightmares, against without them (ratio)                                           | 0.495431  | <= 0.8         | PASS   |
| Eye movements a minute of REM sleep with frequent nightmares, against without them (ratio)                                        | 1.15054   | >= 1.05        | PASS   |
| N1 as a share of sleep with frequent nightmares, against without them (ratio)                                                     | 1.41243   | >= 1.1         | PASS   |
| N3 as a share of sleep with frequent nightmares, against without them (ratio)                                                     | 0.918951  | <= 0.97        | PASS   |
| Rise of the heart rate at an awakening out of REM sleep with frequent nightmares, against without them (ratio)                    | 2.54271   | >= 1.5         | PASS   |
| Total sleep time after a day moved forward by six hours, against at home (ratio)                                                  | 0.804309  | <= 0.95        | PASS   |
| Time from falling asleep to the first REM sleep after it, against at home (ratio)                                                 | 1.63256   | >= 1.1         | PASS   |
| Wake it adds to the first half of the night, less what it adds to the second (min)                                                | 35.345    | >= 5           | PASS   |
| Leg movements in series an hour of sleep, periodic limb movements set to severe (mean) (per hour)                                 | 37.6828   | >= 15          | PASS   |
| The same, set to moderate (mean) (per hour)                                                                                       | 18.455    | >= 15          | PASS   |
| Median time from one movement of a series to the next (s)                                                                         | 22.1217   | 15 to 30       | PASS   |
| Leg movements in series a rule scorer counts on a recording, against those that were made (ratio)                                 | 1.03115   | 0.8 to 1.2     | PASS   |
| Episodes of teeth grinding an hour of sleep, bruxism set to severe (mean) (per hour)                                              | 5.88941   | 4.2 to 6.6     | PASS   |
| Closings of the jaw in an episode (mean) (bursts)                                                                                 | 7.51777   | 5.6 to 8.4     | PASS   |
| Sleep efficiency with severe bruxism, against without it (ratio)                                                                  | 1         | 0.97 to 1.03   | PASS   |
| Three-second stretches of REM sleep with the chin active, REM sleep behaviour disorder set to severe (share)                      | 0.376371  | >= 0.18        | PASS   |
| The same in the same sleepers without it (share)                                                                                  | 0.0547316 | <= 0.17        | PASS   |
| Limb movements and utterances an hour of REM sleep (per hour)                                                                     | 16.0191   | >= 5           | PASS   |
| The same share, read from a recording of the chin, with the disorder (share)                                                      | 0.412183  | >= 0.18        | PASS   |
| And read from a recording of the same sleeper without it (share)                                                                  | 0.0529148 | <= 0.17        | PASS   |
| Arousals of the body that begin in an epoch of N3 (share)                                                                         | 1         | >= 0.9         | PASS   |
| Arousals of the body that begin in the first third of the night (share)                                                           | 0.730392  | >= 0.6         | PASS   |
| Sleep efficiency with severe sleepwalking, against without it (ratio)                                                             | 0.998882  | 0.97 to 1.03   | PASS   |
| Slow waves over the 20 s after the body rouses, against the 20 s before, on recordings (median) (ratio)                           | 0.930456  | >= 0.6         | PASS   |
| Chin EMG over the 15 s after the body rouses, against the 15 s before, on recordings (median) (ratio)                             | 22.0239   | >= 3           | PASS   |
| Total sleep time after four cups of coffee six hours before bed, against without (ratio)                                          | 0.964202  | <= 0.98        | PASS   |
| Time to fall asleep after two cups at nine in the evening, against without (ratio)                                                | 1.37203   | >= 1.15        | PASS   |
| N3 as a share of sleep after two cups at nine in the evening, against without (ratio)                                             | 0.870724  | <= 0.97        | PASS   |
| Sleep lost to two cups at seven in the morning, against sleep lost to the same at nine in the evening (ratio)                     | 0.116034  | 0.02 to 0.6    | PASS   |
| Time to fall asleep after three drinks at ten, against without (ratio)                                                            | 0.709324  | <= 0.9         | PASS   |
| Wake in the first half of the night after three drinks, against without (ratio)                                                   | 0.81835   | <= 0.97        | PASS   |
| Wake in the second half of the night after three drinks, against without (ratio)                                                  | 1.45071   | >= 1.15        | PASS   |
| Minutes of N3 in the first half of the night after three drinks, against without (ratio)                                          | 1.10574   | >= 1.03        | PASS   |
| REM as a share of sleep after three drinks, against without (ratio)                                                               | 0.915664  | <= 0.97        | PASS   |
| Time from falling asleep to the first REM sleep after three drinks, against without (ratio)                                       | 1.26915   | >= 1.05        | PASS   |
| Apneas and hypopneas an hour in moderate obstructive sleep apnea after three drinks, against without (ratio)                      | 1.05948   | >= 1.02        | PASS   |
| Time to fall asleep after cannabis, against without (ratio)                                                                       | 0.860146  | <= 0.95        | PASS   |
| REM as a share of sleep after cannabis, against without (ratio)                                                                   | 0.960414  | <= 0.97        | PASS   |
| REM as a share of sleep after a sleeping pill, against without (ratio)                                                            | 0.899179  | <= 0.995       | PASS   |
| Spindles a minute of N2 after a sleeping pill, against without (ratio)                                                            | 1.10526   | >= 1.05        | PASS   |
| Size of the slow waves of the first four hours after a sleeping pill, against without (ratio)                                     | 0.872864  | <= 0.97        | PASS   |
| Awakenings in a night after a sleeping pill, against without (ratio)                                                              | 0.69466   | <= 0.95        | PASS   |
| Minutes sooner that sleep comes with a sleeping pill, in moderate insomnia (min)                                                  | 4.495     | -0.7 to 9.2    | PASS   |
| Minutes more sleep with a sleeping pill, in moderate insomnia (min)                                                               | 43.355    | 37.4 to 86.2   | PASS   |
| REM as a share of sleep on an antidepressant, against without (ratio)                                                             | 0.645263  | <= 0.85        | PASS   |
| Time from falling asleep to the first REM sleep on an antidepressant, against without (ratio)                                     | 1.53638   | >= 1.2         | PASS   |
| Rapid eye movements a minute of N1 and N2 on an antidepressant (per minute)                                                       | 0.275372  | >= 0.1         | PASS   |
| Leg movements in series an hour of sleep on an antidepressant (per hour)                                                          | 10.9549   | >= 5           | PASS   |
| Three-second stretches of REM sleep with the chin active on an antidepressant, against without (ratio)                            | 4.4171    | >= 1.5         | PASS   |
| Minutes sooner that sleep comes with melatonin, in moderate insomnia (min)                                                        | 6.875     | 4.37 to 9.75   | PASS   |
| Minutes more sleep with melatonin, in moderate insomnia (min)                                                                     | 4.98      | 1.74 to 14.75  | PASS   |
| Time from falling asleep to the first REM sleep in the nights after stopping, against without (ratio)                             | 0.607387  | <= 0.9         | PASS   |
| REM as a share of sleep in the nights after stopping, against without (ratio)                                                     | 1.10299   | >= 1.02        | PASS   |
| Time to fall asleep in the nights after stopping, against without (ratio)                                                         | 1.38163   | >= 1.1         | PASS   |
| N3 as a share of sleep in the nights after stopping, against without (ratio)                                                      | 0.822829  | <= 0.95        | PASS   |
| Sleep efficiency in the nights after stopping, against without (ratio)                                                            | 0.959729  | <= 0.99        | PASS   |
| Arousals an hour of sleep in a room with a steady 55 dB, against a quiet one (ratio)                                              | 1.33315   | >= 1.1         | PASS   |
| Awakenings in a night in a room with a steady 55 dB, against a quiet one (ratio)                                                  | 1.54464   | >= 1.1         | PASS   |
| N1 as a share of sleep with a light on by the bed, against a dark room (ratio)                                                    | 1.47187   | >= 1.1         | PASS   |
| N3 as a share of sleep with a light on by the bed, against a dark room (ratio)                                                    | 0.724662  | <= 0.95        | PASS   |
| Arousals an hour of sleep with a light on by the bed, against a dark room (ratio)                                                 | 1.29038   | >= 1.1         | PASS   |
| Wake after sleep onset in a room lit at 5 lux, against a dark room (ratio)                                                        | 1.23432   | >= 1.05        | PASS   |
| Wake after sleep onset in a room at 32 degrees, against a cool one (ratio)                                                        | 1.73001   | >= 1.2         | PASS   |
| N3 as a share of sleep in a room at 32 degrees, against a cool one (ratio)                                                        | 0.704903  | <= 0.95        | PASS   |
| REM as a share of sleep in a room at 32 degrees, against a cool one (ratio)                                                       | 0.715518  | <= 0.97        | PASS   |
| Sleep efficiency in a room at 10 degrees, under bedding, against a cool one (ratio)                                               | 1         | 0.99 to 1.01   | PASS   |
| Minutes of N3 in the first half of the night after four hours in bed, against after eight (ratio)                                 | 1.09638   | >= 1.05        | PASS   |
| Time to fall asleep on the night after four hours in bed, against after eight (ratio)                                             | 0.846612  | <= 0.95        | PASS   |
| Total sleep time on the night after four hours in bed, against after eight (ratio)                                                | 1.00994   | >= 1           | PASS   |
| Slow wave activity (0.75 to 4.5 Hz) in NREM sleep on recordings of the night after four hours in bed, against after eight (ratio) | 1.12028   | 1.08 to 1.35   | PASS   |
