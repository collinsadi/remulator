# Validation report: lens

- Suite: lens
- Date: 2026-12-07
- Rows: 23 (23 passed, 0 failed, 0 not run)

| Metric                                                                                                                                  | Value      | Target       | Result |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ | ------ |
| Checks of the electrode sites that fail (against a spherical table and their own definition)                                            | 0          | == 0         | PASS   |
| Largest distance of a generated site from the spherical 10-05 table (degrees) (degrees)                                                 | 0.3634     | <= 2         | PASS   |
| Checks of the scalp potentials that fail (against brute force and MNE-Python)                                                           | 0          | == 0         | PASS   |
| Largest difference between the shell series and MNE-Python's forward solution (% of a pattern's peak) (% of a pattern's peak)           | 0.447      | <= 2         | PASS   |
| Largest difference between the shell series and 400 terms summed by brute force (share of a pattern's peak) (share of a pattern's peak) | 1.58e-14   | <= 1e-10     | PASS   |
| Noise of a loose band over that of one worn as designed, against what the impedance of its electrodes gives (ratio)                     | 0.946999   | 0.8 to 1.25  | PASS   |
| Mains hum a channel gains for each kilohm its two contacts differ by, over what the rule gives (ratio)                                  | 0.970422   | 0.85 to 1.15 | PASS   |
| Channels of a band that grow noisier when only the electrode they are measured against touches worse (share)                            | 1          | == 1         | PASS   |
| Largest difference between the step of a converter in a recording and in the device's description (share)                               | 0.00281667 | <= 0.02      | PASS   |
| Largest difference between an edge of the band in a recording and in the device's description (share)                                   | 0.00508593 | <= 0.05      | PASS   |
| A band's clock as the mains hum in its recording gives it, over what its report says (ratio)                                            | 1.00034    | 0.97 to 1.03 | PASS   |
| Hours recorded on a night longer than the battery lasts, over the hours of the battery (ratio)                                          | 1          | == 1         | PASS   |
| Spindles a detector finds through the forehead band, over those it finds at the centre of the head (ratio)                              | 0.0584416  | <= 0.5       | PASS   |
| Minutes until half the felts of a saline headset no longer touch well (min)                                                             | 31         | 20 to 90     | PASS   |
| Devices whose recording of a night gives another stage for an epoch than the truth                                                      | 0          | == 0         | PASS   |
| The same night recorded twice through every device gives the same files                                                                 | 1          | == 1         | PASS   |
| Time to record one night through the five devices (s)                                                                                   | 43.8784    | <= 60        | PASS   |
| Slow waves through a band on the forehead over their size at the frontal channels of a laboratory, in N3 (ratio)                        | 1.07078    | 1.03 to 1.27 | PASS   |
| Slow waves from one side of the forehead to the other over their size at one side, in N3 (ratio)                                        | 0.506498   | 0.43 to 0.65 | PASS   |
| Spindle-band power through the band over that at the centre of the head, in N2 (ratio)                                                  | 0.366544   | 0.3 to 1.61  | PASS   |
| Power from 30 to 45 Hz through the band over that at the frontal channels of a laboratory, in N3 (ratio)                                | 1.18139    | 0.51 to 4.28 | PASS   |
| The alpha rhythm through the band over that at the back of the head, in wake (ratio)                                                    | 0.517468   | 0.37 to 4.06 | PASS   |
| How far a channel of the band is thrown when the sleeper moves, median (uV)                                                             | 127.891    | 95 to 218    | PASS   |
