# Validation report: lens

- Suite: lens
- Date: 2026-12-06
- Rows: 5 (5 passed, 0 failed, 0 not run)

| Metric                                                                                                                                  | Value    | Target   | Result |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- | ------ |
| Checks of the electrode sites that fail (against a spherical table and their own definition)                                            | 0        | == 0     | PASS   |
| Largest distance of a generated site from the spherical 10-05 table (degrees) (degrees)                                                 | 0.3634   | <= 2     | PASS   |
| Checks of the scalp potentials that fail (against brute force and MNE-Python)                                                           | 0        | == 0     | PASS   |
| Largest difference between the shell series and MNE-Python's forward solution (% of a pattern's peak) (% of a pattern's peak)           | 0.447    | <= 2     | PASS   |
| Largest difference between the shell series and 400 terms summed by brute force (share of a pattern's peak) (share of a pattern's peak) | 1.58e-14 | <= 1e-10 | PASS   |
