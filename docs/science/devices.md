# The devices

What each device is, what it records, and where every figure in its description was found. This page is written from
the device files themselves (`packages/engine/src/devices/`) by `npm run devices`, so it cannot fall behind them.

Each device is laid out as one that is sold, and is named here for what it is, not for the product. A figure marked
"Read" was found in the source named, which was opened. "At second hand" is from a review, a paper that cites it, or
memory of the source, and should be checked before it is relied on. A "Stand-in" has no source: the maker publishes
nothing, and the value is of the usual kind for such a device. "Not published" is left empty in the file.

A device is a file of data. To add one, write its file; the engine checks it as it is read and says what is wrong
with it. `npm run night -- --device-file <file.json>` records a night with a device that is not in the list.

## Sleep laboratory

`psg`. The full recording of a sleep laboratory: the brain at six places, the eyes, the chin, the heart, breathing, oxygen and the legs.

| Channel        | Listens at                | Samples a second | Band                          | Range      | Step               |
| -------------- | ------------------------- | ---------------- | ----------------------------- | ---------- | ------------------ |
| F4-M1          | F4 against M1             | 256              | 0.3 to 35 Hz, mains taken out | ±3200 µV   | too fine to matter |
| C4-M1          | C4 against M1             | 256              | 0.3 to 35 Hz, mains taken out | ±3200 µV   | too fine to matter |
| O2-M1          | O2 against M1             | 256              | 0.3 to 35 Hz, mains taken out | ±3200 µV   | too fine to matter |
| F3-M2          | F3 against M2             | 256              | 0.3 to 35 Hz, mains taken out | ±3200 µV   | too fine to matter |
| C3-M2          | C3 against M2             | 256              | 0.3 to 35 Hz, mains taken out | ±3200 µV   | too fine to matter |
| O1-M2          | O1 against M2             | 256              | 0.3 to 35 Hz, mains taken out | ±3200 µV   | too fine to matter |
| E1-M2          | E1 against M2             | 256              | 0.3 to 35 Hz, mains taken out | ±3200 µV   | too fine to matter |
| E2-M2          | E2 against M2             | 256              | 0.3 to 35 Hz, mains taken out | ±3200 µV   | too fine to matter |
| Chin           | the chin                  | 256              | 10 to 100 Hz, mains taken out | ±3200 µV   | too fine to matter |
| ECG            | the heart                 | 256              | 0.3 to 70 Hz, mains taken out | ±6.4 mV    | too fine to matter |
| Airflow        | air at the nose and mouth | 32               | as it comes                   | ±5 mV      | too fine to matter |
| Nasal pressure | pressure at the nose      | 32               | as it comes                   | ±10 cmH2O  | too fine to matter |
| Chest          | a belt round the chest    | 32               | as it comes                   | ±5 mV      | too fine to matter |
| Abdomen        | a belt round the abdomen  | 32               | as it comes                   | ±5 mV      | too fine to matter |
| SpO2           | oxygen in the blood       | 16               | as it comes                   | 0 to 100 % | too fine to matter |
| Snore          | sound at the throat       | 256              | as it comes                   | ±5 mV      | too fine to matter |
| Leg L          | the left leg              | 256              | 10 to 100 Hz, mains taken out | ±3200 µV   | too fine to matter |
| Leg R          | the right leg             | 256              | 10 to 100 Hz, mains taken out | ±3200 µV   | too fine to matter |
| Position       | how the body lies         | 1                | as it comes                   | 0 to 8     | too fine to matter |

- Electrodes: cups of gel, glued on.
- Input impedance: not published; a usual value is used.
- Converter: every channel at the same instant.
- Link: none that loses anything.
- Clock: the time of the night.
- Battery: none; it is on mains power.
- Cues it can give: none.

| What                           | What is known                                                                                                                                                                                                                                            | Source                                                                                                                                             | How it is known |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Where it listens               | F4, C4 and O2 against the left mastoid, with F3, C3 and O1 against the right as spares; an electrode a centimetre from the outer corner of each eye; the chin, the heart, the breath four ways, oxygen, snoring, both legs and the position of the body. | The AASM manual for the scoring of sleep, as restated in open sources. The manual itself was not read.                                             | At second hand  |
| Sampling                       | 256 samples a second for what is electrical, inside the 200 the manual asks for at least and the 500 it prefers. Breathing 32, oxygen 16 and position 1.                                                                                                 | The AASM manual for the scoring of sleep, as restated in open sources. The manual itself was not read.                                             | At second hand  |
| Filters                        | The brain and the eyes 0.3 to 35 Hz, muscle 10 to 100 Hz, the heart 0.3 to 70 Hz, with the mains frequency taken out.                                                                                                                                    | The AASM manual for the scoring of sleep, as restated in open sources. The manual itself was not read.                                             | At second hand  |
| Electrodes                     | Cups of gel on prepared skin, at 5 kilohms or less.                                                                                                                                                                                                      | The AASM manual for the scoring of sleep, as restated in open sources. The manual itself was not read. The technical guideline of the AAST agrees. | At second hand  |
| Amplifier                      | No one amplifier is meant. A range of plus and minus 3200 microvolts, 0.9 microvolts of noise and an input of a hundred megohms are usual for the kind.                                                                                                  |                                                                                                                                                    | Stand-in        |
| An electrode that has come off | No one amplifier is meant. A channel is taken to go flat once one of its electrodes no longer touches.                                                                                                                                                   |                                                                                                                                                    | Stand-in        |
| Converter                      | No one amplifier is meant. Every channel is taken at the same instant.                                                                                                                                                                                   |                                                                                                                                                    | Stand-in        |
| Link, clock and power          | Wired to the recorder and to the wall. Its clock is taken as the time of the night.                                                                                                                                                                      |                                                                                                                                                    | Stand-in        |
| Cues                           | None: a laboratory plays its sounds into the room.                                                                                                                                                                                                       |                                                                                                                                                    | Stand-in        |

## Forehead band, 4 channels

`forehead-4`. Two dry electrodes on the forehead and one behind each ear. Slow waves and eye movements show well; spindles barely reach the forehead.

Laid out as the Muse S Athena, by InteraXon.

| Channel | Listens at       | Samples a second | Band        | Range   | Step      |
| ------- | ---------------- | ---------------- | ----------- | ------- | --------- |
| TP9     | TP9 against Fpz  | 256              | from 0.5 Hz | ±725 µV | 0.0885 µV |
| AF7     | AF7 against Fpz  | 256              | from 0.5 Hz | ±725 µV | 0.0885 µV |
| AF8     | AF8 against Fpz  | 256              | from 0.5 Hz | ±725 µV | 0.0885 µV |
| TP10    | TP10 against Fpz | 256              | from 0.5 Hz | ±725 µV | 0.0885 µV |

Its other sensors, written to a file only when asked for, after the channels:

| Sensor  | Reads                                                         | Stream  | Samples a second | Range        | Step                             |
| ------- | ------------------------------------------------------------- | ------- | ---------------- | ------------ | -------------------------------- |
| ACC X   | acceleration, out of the forehead                             | motion  | 52               | ±2 g         | 0.0000610352 g (16 bits)         |
| ACC Y   | acceleration, toward the left ear                             | motion  | 52               | ±2 g         | 0.0000610352 g (16 bits)         |
| ACC Z   | acceleration, toward the crown                                | motion  | 52               | ±2 g         | 0.0000610352 g (16 bits)         |
| GYRO X  | turning, about the axis out of the forehead                   | motion  | 52               | ±245 deg/s   | 0.0074768 deg/s (16 bits)        |
| GYRO Y  | turning, about the axis toward the left ear                   | motion  | 52               | ±245 deg/s   | 0.0074768 deg/s (16 bits)        |
| GYRO Z  | turning, about the axis toward the crown                      | motion  | 52               | ±245 deg/s   | 0.0074768 deg/s (16 bits)        |
| LO 730  | 730 nm light, at the left, farther from the lights            | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| RO 730  | 730 nm light, at the right, farther from the lights           | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| LO 850  | 850 nm light, at the left, farther from the lights            | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| RO 850  | 850 nm light, at the right, farther from the lights           | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| LI 730  | 730 nm light, at the left, near the lights                    | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| RI 730  | 730 nm light, at the right, near the lights                   | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| LI 850  | 850 nm light, at the left, near the lights                    | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| RI 850  | 850 nm light, at the right, near the lights                   | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| LO 660  | 660 nm light, at the left, farther from the lights            | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| RO 660  | 660 nm light, at the right, farther from the lights           | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| LO amb  | the room's light alone, at the left, farther from the lights  | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| RO amb  | the room's light alone, at the right, farther from the lights | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| LI 660  | 660 nm light, at the left, near the lights                    | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| RI 660  | 660 nm light, at the right, near the lights                   | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| LI amb  | the room's light alone, at the left, near the lights          | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| RI amb  | the room's light alone, at the right, near the lights         | optics  | 64               | 0 to 32 a.u. | 0.000030517578125 a.u. (20 bits) |
| Battery | how full the battery is                                       | battery | 1                | 0 to 100 %   | 0.00390625 % (15 bits)           |

- Electrodes: dry fabric.
- Input impedance: not published; a usual value is used.
- Converter: every channel at the same instant.
- Link: through the air, 12 samples at a time; about 5 short losses an hour.
- Clock: within 20 parts in a million.
- Battery: 10 hours.
- Cues it can give: none.

| What                                           | What is known                                                                                                                                                                                                                                                                      | Source                                                                                       | How it is known |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------- |
| Where it listens                               | TP9, AF7, AF8 and TP10. The reference in the middle of the forehead is that of the maker's earlier bands; it is not stated for this one.                                                                                                                                           | OpenMuse 0.1.8, README and decode.py ([link](https://github.com/DominiqueMakowski/OpenMuse)) | Read            |
| Sampling                                       | 256 samples a second, 14 bits: 1450 microvolts in 16383 steps of about 0.0885 microvolts.                                                                                                                                                                                          | OpenMuse 0.1.8, README and decode.py ([link](https://github.com/DominiqueMakowski/OpenMuse)) | Read            |
| Filters and noise                              | Not published. A high-pass at 0.5 Hz, 1.6 microvolts of noise, and the hum and wander of a dry band stand in.                                                                                                                                                                      |                                                                                              | Stand-in        |
| Electrodes                                     | Dry fabric, as the maker describes the band. Its page was not reached this time.                                                                                                                                                                                                   | The maker's description of the band, as remembered                                           | At second hand  |
| Input impedance                                | Not published. A gigohm, usual for an amplifier made for dry electrodes, is used.                                                                                                                                                                                                  |                                                                                              | Not published   |
| An electrode that has come off                 | Not published. A channel is taken to go to the end of its range once one of its electrodes no longer touches.                                                                                                                                                                      |                                                                                              | Stand-in        |
| Converter                                      | Not published. Every channel is taken at the same instant.                                                                                                                                                                                                                         |                                                                                              | Stand-in        |
| Link                                           | Bluetooth Low Energy to a telephone, by the maker. Twelve samples to a packet is the size its earlier bands used. How many packets are lost is not published: a few short losses a night stand in.                                                                                 |                                                                                              | Stand-in        |
| Clock                                          | Not published. Within 20 parts in a million is what the crystal of such a device is usually sold as; the error of one night is drawn inside that.                                                                                                                                  |                                                                                              | Stand-in        |
| Battery                                        | Up to 10 hours, by reviews of the band. The maker's page was not reached.                                                                                                                                                                                                          | Reviews of the band, found by search                                                         | At second hand  |
| Cues                                           | None of its own is taken: its sounds come from the telephone it is paired with.                                                                                                                                                                                                    |                                                                                              | Stand-in        |
| Motion                                         | An accelerometer of ±2 g and a gyroscope of about ±245 degrees a second, 16 bits each (0.0000610352 g and 0.0074768 degrees a second a step), 52 samples a second, as OpenMuse decodes the real band's. Which way each axis points is not published: the head's own axes stand in. | OpenMuse, decode.py and stream.py ([link](https://github.com/DominiqueMakowski/OpenMuse))    | Read            |
| Motion: noise and offsets                      | Not published. Noise and offsets of the usual size for a small motion sensor of this kind stand in.                                                                                                                                                                                |                                                                                              | Stand-in        |
| Optics                                         | Lights at 660, 730 and 850 nm, read by detectors at the left and right of the forehead, an inner and an outer on each side, with a reading of the room's light alone: sixteen channels, 64 samples a second, 20 bits, in steps of 1/32768, as OpenMuse decodes them.               | OpenMuse, decode.py and stream.py ([link](https://github.com/DominiqueMakowski/OpenMuse))    | Read            |
| Optics: where the lights sit, and their levels | Not published. Gaps of 1 and 3 cm between the lights and the inner and outer detectors, and levels, noise and the share of the light that reaches the brain of the usual kind, stand in.                                                                                           |                                                                                              | Stand-in        |
| The battery's own reading                      | In 1/256 of a percent, sent about every 5 seconds by one kind of packet and every second by another, as OpenMuse decodes them. Here it is read each second, and the band is taken to be full at lights-out.                                                                        | OpenMuse, decode.py and stream.py ([link](https://github.com/DominiqueMakowski/OpenMuse))    | Read            |

## Frontal band, 2 channels

`frontal-2`. Two channels from the sides of the forehead, on a patch of gel. Good for slow waves and for the eye movements of REM.

Laid out as the ZMax, by Hypnodyne.

| Channel | Listens at     | Samples a second | Band        | Range    | Step    |
| ------- | -------------- | ---------------- | ----------- | -------- | ------- |
| F7-Fpz  | F7 against Fpz | 256              | from 0.1 Hz | ±1976 µV | 0.06 µV |
| F8-Fpz  | F8 against Fpz | 256              | from 0.1 Hz | ±1976 µV | 0.06 µV |

- Electrodes: a patch of solid gel.
- Input impedance: 1000 MΩ.
- Converter: every channel at the same instant.
- Link: none that loses anything.
- Clock: within 20 parts in a million.
- Battery: 11 hours.
- Cues it can give: light, vibration.

| What                           | What is known                                                                                                                                     | Source                                                                                                           | How it is known |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------- |
| Where it listens               | F7 and F8, each against the middle of the forehead.                                                                                               | hypnodynecorp.com, the product page and the page of technical specifications                                     | Read            |
| Sampling                       | 256 samples a second, 16 bits over plus and minus 1976 microvolts, in steps of 0.06 microvolts.                                                   | hypnodynecorp.com, the product page and the page of technical specifications                                     | Read            |
| Filters                        | A band of 0.1 to 128 Hz.                                                                                                                          | hypnodynecorp.com, the product page and the page of technical specifications                                     | Read            |
| Noise                          | Not published. One microvolt, and the hum and wander of a gel patch on bare skin, stand in.                                                       |                                                                                                                  | Stand-in        |
| Electrodes                     | Silver chloride and hydrogel, on a patch that is used several times.                                                                              | hypnodynecorp.com, the product page and the page of technical specifications                                     | Read            |
| Input impedance                | 0.8 to 2 gigohms. One gigohm is used.                                                                                                             | hypnodynecorp.com, the product page and the page of technical specifications                                     | Read            |
| An electrode that has come off | Not published. A channel is taken to go to the end of its range once one of its electrodes no longer touches.                                     |                                                                                                                  | Stand-in        |
| Converter                      | Not published. Every channel is taken at the same instant.                                                                                        |                                                                                                                  | Stand-in        |
| Link                           | It keeps the night on a card of its own, so the file loses nothing. It also sends as it records, by a radio link that is not Bluetooth.           | hypnodynecorp.com, the product page and the page of technical specifications                                     | Read            |
| Clock                          | Not published. Within 20 parts in a million is what the crystal of such a device is usually sold as; the error of one night is drawn inside that. |                                                                                                                  | Stand-in        |
| Battery                        | 11 hours.                                                                                                                                         | hypnodynecorp.com, the product page and the page of technical specifications                                     | Read            |
| Cues                           | Two coloured lights and a vibration, driven from a computer. Sound is played by the computer; whether the band itself can make any was not found. | Dreamento: an open-source dream engineering toolbox, arXiv 2207.03977 ([link](https://arxiv.org/abs/2207.03977)) | Read            |

## Dry headband, front and back

`dry-headband`. Dry electrodes at the front and at the back, read from one to the other: a long reach across the head.

Laid out as the Dreem 3S, by Beacon Biosignals.

| Channel | Listens at    | Samples a second | Band         | Range    | Step               |
| ------- | ------------- | ---------------- | ------------ | -------- | ------------------ |
| F7-O1   | F7 against O1 | 250              | 0.4 to 35 Hz | ±1500 µV | too fine to matter |
| F7-O2   | F7 against O2 | 250              | 0.4 to 35 Hz | ±1500 µV | too fine to matter |
| F8-O1   | F8 against O1 | 250              | 0.4 to 35 Hz | ±1500 µV | too fine to matter |
| F8-O2   | F8 against O2 | 250              | 0.4 to 35 Hz | ±1500 µV | too fine to matter |
| F7-F8   | F7 against F8 | 250              | 0.4 to 35 Hz | ±1500 µV | too fine to matter |

Its other sensors, written to a file only when asked for, after the channels:

| Sensor | Reads                             | Stream | Samples a second | Range | Step                         |
| ------ | --------------------------------- | ------ | ---------------- | ----- | ---------------------------- |
| ACC X  | acceleration, out of the forehead | motion | 50               | ±2 g  | 0.00006103515625 g (16 bits) |
| ACC Y  | acceleration, toward the left ear | motion | 50               | ±2 g  | 0.00006103515625 g (16 bits) |
| ACC Z  | acceleration, toward the crown    | motion | 50               | ±2 g  | 0.00006103515625 g (16 bits) |

- Electrodes: dry, soft pins.
- Input impedance: not published; a usual value is used.
- Converter: every channel at the same instant.
- Link: none that loses anything.
- Clock: within 20 parts in a million.
- Battery: 24 hours.
- Cues it can give: sound.

| What                           | What is known                                                                                                                                     | Source                                                                                                                             | How it is known |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Where it listens               | F7, F8, O1 and O2, read as F7-O1, F7-O2, F8-O1, F8-O2 and F7-F8.                                                                                  | FDA 510(k) summary K223539; Savietto et al. 2026, SLEEP, doi:10.1093/sleep/zsag069 ([link](https://doi.org/10.1093/sleep/zsag069)) | Read            |
| Sampling                       | 250 samples a second.                                                                                                                             | Savietto et al. 2026, SLEEP, doi:10.1093/sleep/zsag069 ([link](https://doi.org/10.1093/sleep/zsag069))                             | Read            |
| Converter and range            | Not published. Plus and minus 1500 microvolts in steps too fine to matter, with every channel taken at the same instant, stand in.                |                                                                                                                                    | Stand-in        |
| Filters                        | The path before the converter is not published. 0.4 to 35 Hz is the band the maker gave for the model before this one.                            | Arnal et al. 2020, Sleep 43(11):zsaa097 ([link](https://pmc.ncbi.nlm.nih.gov/articles/PMC7751170/))                                | At second hand  |
| Noise                          | Not published. Two microvolts, and the hum and wander of dry electrodes, stand in.                                                                |                                                                                                                                    | Stand-in        |
| Electrodes                     | Dry electrodes. Those of the model before were silicone, with soft points that reach through hair.                                                | FDA 510(k) summary K223539; Arnal et al. 2020, Sleep 43(11):zsaa097                                                                | Read            |
| Input impedance                | Not published. A gigohm, usual for an amplifier made for dry electrodes, is used.                                                                 |                                                                                                                                    | Not published   |
| An electrode that has come off | Not published. A channel is taken to go flat once one of its electrodes no longer touches.                                                        |                                                                                                                                    | Stand-in        |
| Link                           | The night is kept in the band and handed on afterwards, so the file loses nothing. Raw data are given as EDF.                                     | FDA 510(k) summary K223539                                                                                                         | At second hand  |
| Clock                          | Not published. Within 20 parts in a million is what the crystal of such a device is usually sold as; the error of one night is drawn inside that. |                                                                                                                                    | Stand-in        |
| Battery                        | Up to 24 hours of recording.                                                                                                                      | FDA 510(k) summary K223539                                                                                                         | Read            |
| Cues                           | A speaker that plays through the bone of the forehead.                                                                                            | FDA 510(k) summary K223539                                                                                                         | Read            |
| Motion                         | A 3-axis accelerometer, sampled 50 times a second.                                                                                                | FDA 510(k) summary K223539; Savietto et al. 2026, SLEEP, doi:10.1093/sleep/zsag069 ([link](https://doi.org/10.1093/sleep/zsag069)) | Read            |
| Motion: range, steps and noise | Not published. ±2 g in 16 bits, the noise of a usual small accelerometer, and the head's own axes stand in.                                       |                                                                                                                                    | Stand-in        |

## Saline headset, 14 channels

`saline-14`. Fourteen channels over the whole head, on felts wet with salt water, sampled half as often as the others.

Laid out as the EPOC X, by Emotiv.

| Channel | Listens at     | Samples a second | Band                          | Range    | Step    |
| ------- | -------------- | ---------------- | ----------------------------- | -------- | ------- |
| AF3     | AF3 against P3 | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| F7      | F7 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| F3      | F3 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| FC5     | FC5 against P3 | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| T7      | T7 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| P7      | P7 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| O1      | O1 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| O2      | O2 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| P8      | P8 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| T8      | T8 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| FC6     | FC6 against P3 | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| F4      | F4 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| F8      | F8 against P3  | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |
| AF4     | AF4 against P3 | 128              | 0.2 to 45 Hz, mains taken out | ±4200 µV | 0.51 µV |

Its other sensors, written to a file only when asked for, after the channels:

| Sensor | Reads                                  | Stream | Samples a second | Range    | Step                        |
| ------ | -------------------------------------- | ------ | ---------------- | -------- | --------------------------- |
| ACC X  | acceleration, out of the forehead      | motion | 64               | ±4 g     | 0.0001220703125 g (16 bits) |
| ACC Y  | acceleration, toward the left ear      | motion | 64               | ±4 g     | 0.0001220703125 g (16 bits) |
| ACC Z  | acceleration, toward the crown         | motion | 64               | ±4 g     | 0.0001220703125 g (16 bits) |
| MAG X  | the Earth's field, out of the forehead | motion | 64               | ±4900 µT | 0.15 µT (16 bits)           |
| MAG Y  | the Earth's field, toward the left ear | motion | 64               | ±4900 µT | 0.15 µT (16 bits)           |
| MAG Z  | the Earth's field, toward the crown    | motion | 64               | ±4900 µT | 0.15 µT (16 bits)           |

- Electrodes: felts wet with salt water.
- Input impedance: not published; a usual value is used.
- Converter: reads its channels one after another, 2048 times a second each.
- Link: through the air, a sample at a time; about 8 short losses an hour.
- Clock: within 20 parts in a million.
- Battery: 9 hours.
- Cues it can give: none.

| What                           | What is known                                                                                                                                                                                                                                                                | Source                                                                                   | How it is known |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------- |
| Where it listens               | AF3, F7, F3, FC5, T7, P7, O1, O2, P8, T8, FC6, F4, F8 and AF4, against references at P3 and P4. P3 is used here.                                                                                                                                                             | The maker's manual for the headset, technical specifications                             | Read            |
| Sampling                       | 128 samples a second (256 can be chosen), taken from 2048 a second inside. One converter reads the channels in turn.                                                                                                                                                         | The maker's manual for the headset, technical specifications                             | Read            |
| Range                          | 14 bits in steps of 0.51 microvolts, over 8400 microvolts.                                                                                                                                                                                                                   | The maker's manual for the headset, technical specifications                             | Read            |
| Filters                        | 0.2 to 45 Hz, with the mains frequency taken out at 50 and at 60 Hz.                                                                                                                                                                                                         | The maker's manual for the headset, technical specifications                             | Read            |
| Noise                          | Not published. 1.2 microvolts, and the hum and wander of wet felts, stand in.                                                                                                                                                                                                |                                                                                          | Stand-in        |
| Electrodes                     | Felts soaked in salt water, on silver chloride. They want wetting again after an hour or two.                                                                                                                                                                                | The maker's manual for the headset, technical specifications; the maker's knowledge base | Read            |
| Input impedance                | Not published. A hundred megohms, usual for an amplifier made for wet electrodes, is used.                                                                                                                                                                                   |                                                                                          | Not published   |
| An electrode that has come off | Not published. A channel is taken to go flat once one of its electrodes no longer touches.                                                                                                                                                                                   |                                                                                          | Stand-in        |
| Link                           | By radio to a receiver, or by Bluetooth. Every sample is taken to travel by itself. How many are lost is not published: a few short losses a night stand in.                                                                                                                 |                                                                                          | Stand-in        |
| Clock                          | Not published. Within 20 parts in a million is what the crystal of such a device is usually sold as; the error of one night is drawn inside that.                                                                                                                            |                                                                                          | Stand-in        |
| Battery                        | Up to 9 hours.                                                                                                                                                                                                                                                               | The maker's manual for the headset, technical specifications                             | Read            |
| Cues                           | None is taken: the specifications that were read list none.                                                                                                                                                                                                                  |                                                                                          | Stand-in        |
| Motion                         | A 9-axis motion sensor (ICM-20948) sampled 32 or 64 times a second: an accelerometer of ±4 g and a magnetometer of ±4900 microtesla, in 14 or 16 bits. Here 64 samples a second in 16 bits, without the gyroscope, which the maker's stream of motion is not known to carry. | The maker's manual for the headset, technical specifications                             | Read            |
| Motion: noise and axes         | Not published. The noise of a usual small motion sensor, and the head's own axes, stand in.                                                                                                                                                                                  |                                                                                          | Stand-in        |

# Devices for the validation tools

These two record a simulated night as the real nights it is compared with were recorded. No visitor is offered them.

## Sleep laboratory, left mastoid

`psg-m1`. The laboratory of the real nights the engine is set against: every channel against the left mastoid, with a slow high-pass and nothing else.

| Channel | Listens at    | Samples a second | Band                          | Range    | Step               |
| ------- | ------------- | ---------------- | ----------------------------- | -------- | ------------------ |
| F3-M1   | F3 against M1 | 256              | 0.15 to 100 Hz                | ±3200 µV | too fine to matter |
| F4-M1   | F4 against M1 | 256              | 0.15 to 100 Hz                | ±3200 µV | too fine to matter |
| C3-M1   | C3 against M1 | 256              | 0.15 to 100 Hz                | ±3200 µV | too fine to matter |
| C4-M1   | C4 against M1 | 256              | 0.15 to 100 Hz                | ±3200 µV | too fine to matter |
| O1-M1   | O1 against M1 | 256              | 0.15 to 100 Hz                | ±3200 µV | too fine to matter |
| O2-M1   | O2 against M1 | 256              | 0.15 to 100 Hz                | ±3200 µV | too fine to matter |
| E1-M1   | E1 against M1 | 256              | 0.15 to 100 Hz                | ±3200 µV | too fine to matter |
| E2-M1   | E2 against M1 | 256              | 0.15 to 100 Hz                | ±3200 µV | too fine to matter |
| Chin    | the chin      | 256              | 10 to 100 Hz, mains taken out | ±3200 µV | too fine to matter |

- Electrodes: cups of gel, glued on.
- Input impedance: not published; a usual value is used.
- Converter: every channel at the same instant.
- Link: none that loses anything.
- Clock: the time of the night.
- Battery: none; it is on mains power.
- Cues it can give: none.

| What                           | What is known                                                                                                                       | Source                                                                                                                                                                      | How it is known |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Where it listens               | F3, F4, C3, C4, O1, O2 and the two eyes, all against the left mastoid, and the chin.                                                | The Bitbrain Open Access Sleep dataset, OpenNeuro ds005555, version 1.1.3: its README and the files beside each recording ([link](https://openneuro.org/datasets/ds005555)) | Read            |
| Sampling                       | 256 samples a second.                                                                                                               | The Bitbrain Open Access Sleep dataset, OpenNeuro ds005555, version 1.1.3: its README and the files beside each recording ([link](https://openneuro.org/datasets/ds005555)) | Read            |
| Filters                        | The recorder's own are not in the dataset's files. A high-pass at 0.15 Hz and the filter before its converter, at 100 Hz, stand in. |                                                                                                                                                                             | Stand-in        |
| Electrodes                     | The cups of gel of a sleep laboratory.                                                                                              | The Bitbrain Open Access Sleep dataset, OpenNeuro ds005555, version 1.1.3: its README and the files beside each recording                                                   | At second hand  |
| Amplifier                      | Not in the dataset's files. The figures of the laboratory device stand in.                                                          |                                                                                                                                                                             | Stand-in        |
| An electrode that has come off | Not in the dataset's files. A channel is taken to go flat once one of its electrodes no longer touches.                             |                                                                                                                                                                             | Stand-in        |
| Converter                      | Not in the dataset's files. Every channel is taken at the same instant.                                                             |                                                                                                                                                                             | Stand-in        |
| Link, clock and power          | Wired to the recorder and to the wall. Its clock is taken as the time of the night.                                                 |                                                                                                                                                                             | Stand-in        |
| Cues                           | None: a laboratory plays its sounds into the room.                                                                                  |                                                                                                                                                                             | Stand-in        |

## Forehead band of the paired nights

`paired-band`. The band of the real paired nights: two dry electrodes near AF7 and AF8, against the left mastoid. For the validation tools only.

Laid out as the Ikon Sleep, by Bitbrain.

| Channel | Listens at     | Samples a second | Band           | Range    | Step               |
| ------- | -------------- | ---------------- | -------------- | -------- | ------------------ |
| AF7-M1  | AF7 against M1 | 256              | 0.15 to 100 Hz | ±3200 µV | too fine to matter |
| AF8-M1  | AF8 against M1 | 256              | 0.15 to 100 Hz | ±3200 µV | too fine to matter |

- Electrodes: dry fabric.
- Input impedance: not published; a usual value is used.
- Converter: every channel at the same instant.
- Link: none that loses anything.
- Clock: the time of the night.
- Battery: none; it is on mains power.
- Cues it can give: none.

| What                           | What is known                                                                                                                   | Source                                                                                                                                                                      | How it is known |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Where it listens               | Two channels placed about at AF7 and AF8, against the left mastoid, with the ground at the right.                               | The Bitbrain Open Access Sleep dataset, OpenNeuro ds005555, version 1.1.3: its README and the files beside each recording ([link](https://openneuro.org/datasets/ds005555)) | Read            |
| Sampling                       | 256 samples a second.                                                                                                           | The Bitbrain Open Access Sleep dataset, OpenNeuro ds005555, version 1.1.3: its README and the files beside each recording ([link](https://openneuro.org/datasets/ds005555)) | Read            |
| Electrodes                     | Dry textile.                                                                                                                    | The Bitbrain Open Access Sleep dataset, OpenNeuro ds005555, version 1.1.3: its README and the files beside each recording ([link](https://openneuro.org/datasets/ds005555)) | Read            |
| Amplifier                      | Not in the dataset's files. A band of 0.15 to 100 Hz, 1.6 microvolts of noise and the range of a laboratory amplifier stand in. |                                                                                                                                                                             | Stand-in        |
| An electrode that has come off | Not in the dataset's files. A channel is taken to go flat once one of its electrodes no longer touches.                         |                                                                                                                                                                             | Stand-in        |
| Converter                      | Not in the dataset's files. Every channel is taken at the same instant.                                                         |                                                                                                                                                                             | Stand-in        |
| Link, clock and power          | Not in the dataset's files. The band is taken to lose nothing, to keep the time of the night, and to last the night.            |                                                                                                                                                                             | Stand-in        |
| Cues                           | None is taken.                                                                                                                  |                                                                                                                                                                             | Stand-in        |

# Implants for a rat

A laboratory rat is recorded through an implant: screws through the skull to the dura, and wires in a muscle. An
implant is a file of data too (`packages/engine/src/rat/implants/`), checked as it is read, and its figures are
marked as a device’s are.

## A tethered implant

`rat-tethered`. Two screws through the skull over the frontal and the parietal cortex, each read against a third over the cerebellum, and two wires in the muscles of the neck, wired to an amplifier by a cable.

| Channel      | Records                                                           | Samples a second | Band         | Range    |
| ------------ | ----------------------------------------------------------------- | ---------------- | ------------ | -------- |
| EEG Frontal  | Steel skull screw at AP +2 ML 2 mm; reference over the cerebellum | 256              | 0.1 to 40 Hz | ±1000 µV |
| EEG Parietal | Steel skull screw at AP -2 ML 2 mm; reference over the cerebellum | 256              | 0.1 to 40 Hz | ±1000 µV |
| EMG Neck     | Two stainless steel wires in the neck muscles                     | 256              | 10 to 100 Hz | ±500 µV  |

| What                            | What is known                                                                                                                                                                                                                                                   | Source                                                                                                                                                                                                 | How it is known |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| Where the screws are            | Over the frontal cortex 2 mm ahead of bregma and 2 mm to the side, and over the parietal cortex 2 mm behind it and 2 mm to the side.                                                                                                                            | Wei TY, Young CP, Liu YT, and others. 2019. Biomed Eng Online 18(1):92. Methods, “Animal preparation and experimental procedure”, paragraph 2 ([link](https://doi.org/10.1186/s12938-019-0712-8))      | Read            |
| What each screw is read against | A third screw over the cerebellum, where the ground is too.                                                                                                                                                                                                     | Ficiarà E, Faniyan OO, Simayi R, and others. 2025. PLoS One 20(5):e0324459. Materials and methods, “Polysomnographic recordings” ([link](https://doi.org/10.1371/journal.pone.0324459))                | Read            |
| Where the EMG is taken          | In the muscles of the neck, where the three recorded days this simulator is held against took theirs.                                                                                                                                                           | Ellen JG and Dash MB. 2021. EEG/LFP/EMG data from freely-behaving rats across the sleep/wake cycle. Zenodo. The record's readme ([link](https://doi.org/10.5281/zenodo.5227351))                       | Read            |
| What the electrodes are         | Screws of steel through the skull to the dura, and wires of steel in the neck: a stand-in for what an implant is made of.                                                                                                                                       |                                                                                                                                                                                                        | Stand-in        |
| Sampling                        | 256 samples a second, the rate the engine makes a rat's signals at, beside the 250 of the recorded days.                                                                                                                                                        | Ellen JG and Dash MB. 2021. EEG/LFP/EMG data from freely-behaving rats across the sleep/wake cycle. Zenodo. The record's readme ([link](https://doi.org/10.5281/zenodo.5227351))                       | Read            |
| The EEG's filters               | The EEG from 0.1 to 40 Hz.                                                                                                                                                                                                                                      | Ficiarà E, Faniyan OO, Simayi R, and others. 2025. PLoS One 20(5):e0324459. Materials and methods, “Polysomnographic recordings” ([link](https://doi.org/10.1371/journal.pone.0324459))                | Read            |
| The EMG's filters               | The EMG from 10 to 100 Hz: what 256 samples a second can hold, where a laboratory that samples faster lets through up to 500 Hz.                                                                                                                                | Wei TY, Young CP, Liu YT, and others. 2019. Biomed Eng Online 18(1):92. Methods, “Feature extraction”, paragraph 4 ([link](https://doi.org/10.1186/s12938-019-0712-8))                                 | Read            |
| Range                           | Plus and minus 1000 microvolts for the EEG and 500 for the EMG: a stand-in for an amplifier's range.                                                                                                                                                            |                                                                                                                                                                                                        | Stand-in        |
| How it is wired                 | By a cable to the amplifier. The rats of the recorded days were at times unplugged from it, as for a cage change.                                                                                                                                               | Ellen JG and Dash MB. 2021. EEG/LFP/EMG data from freely-behaving rats across the sleep/wake cycle. Zenodo. The record's readme ([link](https://doi.org/10.5281/zenodo.5227351))                       | Read            |
| What the cable does             | Head movement and passing faults in a connection give large transients of voltage, normally a few seconds long, which a laboratory leaves out. Their size and how often they come are not published: here they are tugs in a long wake, on the parameters page. | Kalinichev M, Gruner JA, Flik G, and others. 2026. Int J Neuropsychopharmacol 29(6):pyag025. Materials and methods, “Analysis of EEG frequency changes” ([link](https://doi.org/10.1093/ijnp/pyag025)) | Read            |

## A telemetered implant

`rat-telemetered`. A transmitter under the skin with two pairs of leads: one to two screws over the cortex, read one against the other, and one to wires in the neck muscles. It sends by radio to a plate under the cage.

| Channel    | Records                                                                | Samples a second | Band        | Range    |
| ---------- | ---------------------------------------------------------------------- | ---------------- | ----------- | -------- |
| EEG Fr-Par | Steel skull screws at AP +1.1 ML 1.1 mm against one at AP -3 ML 1.5 mm | 256              | 1 to 40 Hz  | ±1250 µV |
| EMG Neck   | Two stainless steel wires in the neck muscles                          | 256              | 10 to 50 Hz | ±1250 µV |

| What                         | What is known                                                                                                                                                  | Source                                                                                                                                                                  | How it is known |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Where the screws are         | Over the frontal cortex 1.1 mm ahead of bregma and 1.1 mm to the side, and over the parietal cortex 3 mm behind it and 1.5 mm to the side.                     | Gradwohl G, Berdugo-Boura N, Segev Y, Tarasiuk A. 2015. PLoS One 10(4):e0125509. Methods, “Surgery” ([link](https://doi.org/10.1371/journal.pone.0125509))              | Read            |
| What the EEG is read against | No reference is named. The transmitter has two channels, one of them the neck's, so the EEG is taken as the two screws read one against the other.             |                                                                                                                                                                         | Stand-in        |
| Where the EMG is taken       | In the muscles of the back of the neck.                                                                                                                        | Gradwohl G, Berdugo-Boura N, Segev Y, Tarasiuk A. 2015. PLoS One 10(4):e0125509. Methods, “Surgery” ([link](https://doi.org/10.1371/journal.pone.0125509))              | Read            |
| What the electrodes are      | Screws of steel through the skull to the dura, and wires of steel in the neck: a stand-in for what an implant is made of.                                      |                                                                                                                                                                         | Stand-in        |
| Sampling                     | 256 samples a second, the rate the engine makes a rat's signals at, beside the 250 at which this transmitter is sampled.                                       | Lundt A, Wormuth C, Siwek ME, and others. 2016. Neural Plast 2016:8213878. 2.3, “Radiotelemetry System”, paragraph 4 ([link](https://doi.org/10.1155/2016/8213878))     | Read            |
| What the transmitter passes  | From 1 to 50 Hz, and plus and minus 1.25 mV, on each of its two channels.                                                                                      | Lundt A, Wormuth C, Siwek ME, and others. 2016. Neural Plast 2016:8213878. 2.3, “Radiotelemetry System”, paragraph 4 ([link](https://doi.org/10.1155/2016/8213878))     | Read            |
| The laboratory's filters     | The EEG filtered from 0.5 to 40 Hz and the EMG from 10 Hz. With what the transmitter passes, that leaves the EEG from 1 to 40 Hz and the EMG from 10 to 50 Hz. | Gradwohl G, Berdugo-Boura N, Segev Y, Tarasiuk A. 2015. PLoS One 10(4):e0125509. Methods, “Sleep-wake recording” ([link](https://doi.org/10.1371/journal.pone.0125509)) | Read            |
| How it is wired              | By radio, from a transmitter of 3.9 g to a plate under the cage, with a battery warranted for a month and a half. No cable: no tugs.                           | Lundt A, Wormuth C, Siwek ME, and others. 2016. Neural Plast 2016:8213878. 2.3, “Radiotelemetry System”, paragraph 4 ([link](https://doi.org/10.1155/2016/8213878))     | Read            |
