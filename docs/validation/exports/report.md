# Validation report: exports

- Suite: exports
- Date: 2026-12-06
- Rows: 7 (7 passed, 0 failed, 0 not run)

| Metric                                                                     | Value   | Target   | Result |
| -------------------------------------------------------------------------- | ------- | -------- | ------ |
| Checks of a sample EDF+ file that fail (two readers and the bytes)         | 0       | == 0     | PASS   |
| Checks of a sample EDF+ file that pass                                     | 21      | >= 21    | PASS   |
| Checks of a sample BDF+ file that fail (two readers and the bytes)         | 0       | == 0     | PASS   |
| Channels in a night recorded with the lab device, as MNE-Python reads it   | 19      | == 19    | PASS   |
| Length of a recorded night, as edfio reads it (s) (s)                      | 28800   | == 28800 | PASS   |
| Stage annotations of a recorded night that differ from the truth           | 0       | == 0     | PASS   |
| Time to make a night of 8 hours and write it as the lab records it (s) (s) | 5.76622 | <= 15    | PASS   |
