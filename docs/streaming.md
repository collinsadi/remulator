# Streaming a night live

The Studio can send the night on show, sample by sample and at the device's own pace, to a small
program on your computer: the bridge. The bridge republishes it as [Lab Streaming
Layer](https://labstreaminglayer.org) streams shaped like the device's own, so code written against
them reads the real device the same way. A program can send a sound back through the bridge: the
sleeper hears it, and what came of it is in the stream and in a marker.

A browser cannot publish Lab Streaming Layer itself, which is why the bridge exists. It is one
Python file, [`tools/bridge/bridge.py`](../tools/bridge/bridge.py), whose dependencies (`pylsl`,
`websockets` and `numpy`) are declared inside it for [uv](https://docs.astral.sh/uv/).

## Starting the bridge

```sh
uv run tools/bridge/bridge.py        # from a copy of this repository
uv run bridge.py                     # or from wherever bridge.py alone was saved
```

It prints where it listens, a pairing code, and where a program sends cues:

```
Remulator's bridge, on ws://127.0.0.1:5290.
The pairing code: 042317
Cues: POST http://127.0.0.1:5291/cue with {"loudnessDb": 60}, or JSON on an LSL stream named Remulator-Cues.
Ctrl-C stops it.
```

| Option           | What it does                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `--port`         | Where a page connects, on 127.0.0.1. 5290 if left out                                                                               |
| `--command-port` | Where a program asks for a cue, on 127.0.0.1. 5291 if left out                                                                      |
| `--names`        | `openmuse` names the forehead band's streams as OpenMuse 0.1.8 names the real band's, for code that looks them up by name           |
| `--lead`         | How far ahead of its clock the bridge asks for samples, in seconds: how long after it is asked for a cue is heard. 0.25 if left out |
| `--origin`       | Another address a page may connect from, such as a copy of the site served elsewhere. Can be given more than once                   |
| `--code`         | A pairing code of your own, for a script. Otherwise a new one is made each time                                                     |

## Streaming from the Studio

Open **Live stream** from the search (Ctrl K or ⌘ K), or from the foot of the Files sheet. Type
the pairing code and press **Connect**. The stream starts where the night is, through the band on
show, and the night on show plays on from there at its real pace, in step with it. The sheet says
how far the stream has been sent, and lists each cue a program sent with what came of it.

The stream has an engine of its own, made from the night as it was when the stream began. The
night on show can be changed while it goes on; once it is no longer the night being streamed, the
sheet says so, and cues are played in the stream only. The stream goes on with the sheet closed,
and in a tab that is hidden: the bridge keeps the time, and the page only answers it.

From the command line, the same stream with no browser:

```sh
npm run stream -- --seed 7 --code 042317 --from 01:30
```

`npm run stream -- --help` lists its options. Everything that makes a night is taken as
`npm run night` takes it, a scenario saved from the Studio among it.

## The streams

Each device's channels are grouped into one stream for each kind of signal and rate, as its own
streams are. The forehead band's is the one with a real device to mirror:

| Device                            | Stream                               | Type                                              | Channels                            | Rate        | Format       |
| --------------------------------- | ------------------------------------ | ------------------------------------------------- | ----------------------------------- | ----------- | ------------ |
| Forehead band, 4 channels         | `Remulator-EEG (forehead-4)`         | EEG                                               | TP9, AF7, AF8, TP10, in microvolts  | 256 Hz      | 32-bit float |
| the same, with `--names openmuse` | `Muse-EEG (simulated)`               | EEG                                               | EEG_TP9, EEG_AF7, EEG_AF8, EEG_TP10 | 256 Hz      | 32-bit float |
| Frontal band, 2 channels          | `Remulator-EEG (frontal-2)`          | EEG                                               | F7-Fpz, F8-Fpz                      | 256 Hz      | 32-bit float |
| Dry headband                      | `Remulator-EEG (dry-headband)`       | EEG                                               | F7-O1, F7-O2, F8-O1, F8-O2, F7-F8   | 250 Hz      | 32-bit float |
| Saline headset, 14 channels       | `Remulator-EEG (saline-14)`          | EEG                                               | AF3 to AF4, the headset's fourteen  | 128 Hz      | 32-bit float |
| Sleep laboratory                  | `Remulator-EEG (psg)` and eight more | EEG, EMG, ECG, Respiration, SpO2, Snore, Position | each as the laboratory records it   | 1 to 256 Hz | 32-bit float |

The laboratory's eye channels, E1 and E2, are in its EEG stream, each typed EOG in the stream's
description. Every stream's description names the device, and each channel's label, unit and type.

A band with other sensors sends them too, each kind in a stream of its own, as the band does.
[science/sensors.md](science/sensors.md) says what each one reads.

| Device                            | Stream                            | Type    | Channels                                                                                                   | Rate  |
| --------------------------------- | --------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------- | ----- |
| Forehead band, 4 channels         | `Remulator-Motion (forehead-4)`   | Motion  | ACC X, ACC Y, ACC Z in g, GYRO X, GYRO Y, GYRO Z in degrees a second                                       | 52 Hz |
| the same, with `--names openmuse` | `Muse-ACCGYRO (simulated)`        | ACCGYRO | ACC_X, ACC_Y, ACC_Z, GYRO_X, GYRO_Y, GYRO_Z                                                                | 52 Hz |
| Forehead band, 4 channels         | `Remulator-Optics (forehead-4)`   | PPG     | sixteen: each of the four detectors (LO, LI, RI, RO) with each light (730, 850 and 660 nm, and the room's) | 64 Hz |
| the same, with `--names openmuse` | `Muse-OPTICS (simulated)`         | PPG     | OPTICS_LO_NIR to OPTICS_RI_AMB, in OpenMuse's order                                                        | 64 Hz |
| Forehead band, 4 channels         | `Remulator-Battery (forehead-4)`  | Battery | Battery, in percent                                                                                        | 1 Hz  |
| the same, with `--names openmuse` | `Muse-BATTERY (simulated)`        | Battery | BATTERY_PERCENT                                                                                            | 1 Hz  |
| Dry headband                      | `Remulator-Motion (dry-headband)` | Motion  | ACC X, ACC Y, ACC Z in g                                                                                   | 50 Hz |
| Saline headset, 14 channels       | `Remulator-Motion (saline-14)`    | Motion  | ACC X, ACC Y, ACC Z in g, MAG X, MAG Y, MAG Z in microtesla                                                | 64 Hz |

They are 32-bit floats, as the electrodes are. The real band sends its battery once in five
seconds; here it is sent every second, as a file holds it. With `--names openmuse`, 730 nm is NIR,
850 nm IR, 660 nm RED and the room's light AMB, as OpenMuse names them.

Alongside them, `Remulator-Markers (<device>)` carries each cue as it was played, as JSON:

```json
{ "cue": "sound", "id": "a1", "loudnessDb": 60, "at": 5400, "outcome": "k-complex" }
```

`at` is the second of the night it was played at, and `outcome` one of `nothing`, `k-complex`,
`arousal`, `awakening` and `awake`. The marker is stamped at that second on the stream's clock.

**Time.** The bridge sets the pace by its own clock. A stream's first sample is due one lead after
pairing, and every sample after it is stamped on the Lab Streaming Layer clock at its own moment:
sample _n_ at the start plus _n_ divided by the rate. Nothing is dropped and nothing is sent twice.
A file saved from the Files sheet is the device's own recording, by its own drifting clock and with
its dropouts; a stream is the night's, by the night's clock.

## Sending a cue

A program on this computer asks for a sound in either of two ways.

```sh
curl -X POST http://127.0.0.1:5291/cue -H 'Content-Type: application/json' -d '{"loudnessDb": 60, "id": "a1"}'
```

The answer is the marker, with `lslTime` added: when the cue sits on the Lab Streaming Layer clock.
A cue still waiting after five seconds is answered `202`, and plays when it can.

Or push a JSON string such as `{"loudnessDb": 60, "id": "a1"}` on an LSL marker stream named
`Remulator-Cues`. The bridge finds such a stream whenever one appears.

The sound is played at the first whole second of the night not yet sent: the night hears a sound
by the second, and nothing already sent is ever made again. With the default lead, that is between
a quarter of a second and a second and a quarter after asking. The sleeper answers as they would in the Studio: a K-complex, an arousal,
an awakening, or nothing, by the stage they are in and how loud the sound is.

## What the bridge lets in

- It listens on 127.0.0.1 only, so nothing on the network can reach it.
- A page may connect only from this site, from a copy of it served on this computer at port 5200
  or 5201, or from an address given with `--origin`.
- The page must give the pairing code. After five wrong codes the bridge makes a new one.
- One stream at a time.
- The command port answers `POST /cue` alone, and refuses any request a browser makes: one that
  carries an `Origin` or `Sec-Fetch-Site` header. A web page cannot send a cue.

## Browsers

A page served over https that reaches a program on the visitor's own computer is guarded, and
browsers guard it differently. A copy of the site served from the same computer (`npm run dev`,
then `http://localhost:5200/studio/`) is asked nothing by any of them.

| Browser               | What appears                                                                                                      | What to do                                                                                           | What does not work                                                                                                                                                                                                                         | Tried here                                                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome 147 and later  | The first time the page connects, a prompt by the address bar asks whether the site may reach apps on this device | Allow. Once blocked, it stays blocked until it is changed in the site's settings, by the address bar | Nothing, once allowed                                                                                                                                                                                                                      | Chrome 157, in the end-to-end run: refused and allowed, by the browser's own setting. The prompt itself is from Chrome's documentation: a run with no window shows none |
| Edge                  | As Chrome: it is built on the same engine                                                                         | As Chrome                                                                                            | As Chrome                                                                                                                                                                                                                                  | Not installed here. From Chrome's documentation                                                                                                                         |
| Firefox 151 and later | Firefox asks before a site connects to apps on this device, as it rolls the change out to everyone                | Allow                                                                                                | Not known until it is tried                                                                                                                                                                                                                | Not installed here. From Firefox 151's release notes                                                                                                                    |
| Safari                | Nothing                                                                                                           | Run a copy of the site on this computer and stream from there, or use another browser                | The public site cannot reach the bridge at all: Safari blocks an https page's request to this computer as mixed content, and has no prompt that would let it through ([WebKit bug 171934](https://bugs.webkit.org/show_bug.cgi?id=171934)) | Not yet tried. From WebKit's bug and the compatibility data                                                                                                             |

The sheet says which of these applies before anything is pressed, and what the browser said: that
it lets the site through, that it will ask, or that it was told not to, with the way to change it.

**Chrome's rules, as its documentation gives them.** The permission is named `loopback-network`
from Chrome 145 (`local-network-access` before it). The first connection must come from the page
itself, on a press, not from a Worker: the sheet opens the socket as Connect is pressed. A page may
read the permission with `navigator.permissions.query`, and the sheet does, to say what the browser
answered.

## Checks

- `npm run bridge:test` starts a bridge, streams the forehead band to it from the command line,
  finds the stream with Lab Streaming Layer and checks its name, type, labels, rate and format,
  that the samples come at the band's pace, and that every sample is the engine's to the bit. It
  sends a cue over HTTP and finds it in the marker, in the night made again with the same sound, and
  in the stream after it. It checks the sensors' streams, with gravity in the accelerometer's, the
  names OpenMuse gives, and the refusals: another origin, a wrong code, a cue with nothing
  streaming, a cue from a web page.
- The end-to-end run streams from the built site in Chrome against a bridge: a wrong code, the
  stream, a cue sent by a program and answered in the sheet and the night on show, a stop, an
  address where nothing listens, and a browser that was told not to let the site through.
