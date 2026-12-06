"""Smoke test: the signal libraries import in this environment."""

import subprocess
import sys

# Matplotlib may say this once, while it builds its font cache on a new machine.
ONE_TIME_NOTICES = ("Matplotlib is building the font cache",)


def test_mne_yasa_and_edfio_import_and_write_nothing_to_stderr():
    completed = subprocess.run(
        [sys.executable, "-c", "import mne, yasa, edfio"],
        capture_output=True,
        text=True,
        timeout=300,
    )

    assert completed.returncode == 0, completed.stderr
    unexpected = [
        line
        for line in completed.stderr.splitlines()
        if line.strip() and not any(notice in line for notice in ONE_TIME_NOTICES)
    ]
    assert unexpected == []
