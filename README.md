# Remulator

A simulator of sleep and dream EEG that runs in the browser. Pick a sleeper, fit a headband, and watch a night of sleep through the eyes of
that one device: what it records, what it misses, and what was really going on underneath.

Everything Remulator shows is simulated. It is a tool for teaching and research. It is not a diagnostic tool and it gives no medical advice.

## How it is put together

One simulated sleeper is the ground truth: a night of sleep worked out from a seed, the same on every machine. A device is a lens on that
night. It decides which signals are picked up, where on the head, through what kind of contact, and with what hardware in the path. The 3D
scene, the traces and the exported files are all views of the same night.

| Folder            | What it holds                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `packages/engine` | The virtual sleeper and the devices. No browser code: it runs in a Worker, in Node and in tests                                 |
| `app`             | The site: the interface and the 3D stage                                                                                        |
| `tools/validate`  | Python that reads what the engine exports and checks it against published numbers                                               |
| `docs`            | The science, the validation reports, the decisions made along the way, and a ledger of everything that came from somewhere else |

## Where it stands

The engine makes whole nights, five devices record them, and the site shows them. The sleeper is not drawn yet: the scene is an
empty, lit studio.

- **A night.** From a seed and a sleeper (age, sex, head size and the rest), the engine works out eight hours of sleep: the slow
  drivers, every slow wave, spindle, eye movement, breath and heartbeat, and the stage of each 30 seconds by the scoring rules sleep
  laboratories use. The same settings give the same night to the last sample, on every machine.
- **Any stretch, at once.** Signals are made from the night on demand, four seconds at a time. A stretch reached by a jump is
  identical to the same stretch reached by playing through.
- **A lens.** The engine makes sources in the head (fifteen patches of cortex, the eyes, the muscles, the heart, the breath). A device
  is a description of where it listens, how fast it samples and in what steps. There are five: a sleep laboratory's montage of
  nineteen channels, a forehead band of four, a frontal band of two, a dry headband read from front to back, and a saline headset
  of fourteen. Contact, fit and the faults of real hardware are not modelled yet.
- **What if.** A sound can be dropped on the night: by its loudness and the depth of sleep it does nothing, calls up a K-complex,
  arouses or wakes the sleeper. Nothing before it changes.
- **Awake, on request.** For fitting a band: a sleeper who sits awake and opens or closes the eyes, looks left and right, blinks and
  clenches the jaw when asked.
- **Files.** A night is written as EDF+ or BDF+ with its hypnogram, and beside it the truth: every stage with the rule that decided
  it, and every event.
- **The site.** A first visit takes three steps: one of six sleepers, a band on their head (with a fitting room, where they do what
  is asked and the traces answer), and good night. Then the night: its hypnogram as a ribbon, a page of traces of thirty or ten
  seconds, the laboratory's channels beside the band's on request, marks for what happened, and sheets for the sleeper, the band
  and the night. A link carries a night to someone else, who sees the same one. The controls are glass over the scene, with a plain
  look for anyone who asks their system for less transparency or more contrast.

### Is it sleep?

`docs/validation/` holds the reports. In short:

- The structure of 200 nights at each of three ages is compared with published figures for healthy sleepers: total sleep, efficiency,
  stage shares, REM latency, arousals, and how each changes with age.
- An automatic stager trained on real nights (YASA) stages the simulated recordings and agrees with the engine's stages about as well
  as it agrees with human scorers on real nights. Its detectors find spindles, slow waves and eye movements at the rates they find them
  in real nights.
- The spectrum of each stage is compared with eight real nights from an open dataset, measured the same way.
- Pairs of channels are as alike as they are in the real nights, near and far, across the head and along it.
- The scoring rules are applied a second time, by code written from the page that states them, to 200 nights. Every epoch gets the
  same stage and the same rule both ways.
- A classifier is trained to tell simulated epochs from real ones and reports what it leans on (`docs/validation/compass/`). It can
  still tell. That page is the list of what to fix next.

What every number in the engine is, and where it came from, is in `docs/science/parameters.md`. The scoring rules as applied, and
where each was read, are in `docs/science/scoring-rules.md`. The head model is in `docs/science/head-model.md`.

## Run it

Node 24 (22.18 or newer works) and npm.

```sh
npm install
npm run dev        # http://localhost:5200
npm run check      # types, lint, formatting, unit tests
npm run build
npm run e2e        # the built site, driven in Chrome
npm run night -- --seed 7 --device psg --out night.edf    # a whole night, as a sleep laboratory records it
npm run cohort -- --ages 25,70 --nights 5                 # the sleep reports of many nights, without their signals
```

`npm run night` also takes `--age`, `--sex`, `--channels`, `--truth-only`, `--threads`, `--sounds` (sounds in the sleeper's room) and
`--evidence` (what the scoring rules read of the night, for anyone who wants to apply them again). A full night is about 190 MB.

The validation tool keeps its own Python environment, managed by [uv](https://docs.astral.sh/uv/):

```sh
npm run validate -- --suite night --quick     # two minutes; without --quick, twenty
npm run validate -- --suite lens
npm run validate -- --suite exports
uv run --project tools/validate python -m remulator_validate.compass --quick
```

## Checks

| Command               | What it shows                                                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`       | Types, lint, formatting and unit tests pass                                                                                                                                     |
| `npm run e2e`         | The built site opens in Chrome; the still matches the first live frame; nothing is drawn while nothing moves; the page carries its policy and asks no other origin for anything |
| `npm run bench:glass` | How long frames take with no controls, with plain controls, and with glass that repaints with the scene                                                                         |
| `npm run validate`    | One table per suite: metric, value, target, PASS or FAIL                                                                                                                        |

## Licence

MIT. See `LICENSE`.

What ships with the site and came from elsewhere is listed, with its licence and credit, in `docs/assets-ledger.md`.
