# Validation report: sensors

- Suite: sensors
- Date: 2026-12-12
- Rows: 4 (4 passed, 0 failed, 0 not run)

| Metric                                                                                                         | Value    | Target      | Result |
| -------------------------------------------------------------------------------------------------------------- | -------- | ----------- | ------ |
| Pulse rate read from the dips in the forehead's light, against the heart's: median difference (beats a minute) | 0.101222 | <= 3        | PASS   |
| Changes of position the motion shows: a burst of turning, and gravity somewhere new after it (share)           | 1        | >= 0.95     | PASS   |
| Falls in oxygen of 3 points or more read from the forehead's light, against the truth's (ratio)                | 1.16854  | 0.8 to 1.25 | PASS   |
| The truth's falls in oxygen of 3 points or more that the light shows (share)                                   | 0.876404 | >= 0.8      | PASS   |
