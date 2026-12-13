# Contributing to Remulator

Remulator is a simulator of sleep and its EEG that runs in the browser. Everything it shows is simulated, and it is only as
good as it is true to real recordings. A correction from someone who reads sleep recordings is the most useful thing this
project can be given, and it does not need a line of code: see "This looks wrong" below.

## Run it and check it

Node 24 and npm (Node 22.18 and anything newer in the 22 and 24 lines works). The checks also need
[uv](https://docs.astral.sh/uv/), which keeps the Python tools' environments, and the end-to-end runs need Chrome.

```sh
npm install
npm run dev        # http://localhost:5200 is the first page; the Studio is at /studio/
npm run check      # types, lint, formatting, the unit tests, and the tests of the Python tools: about four minutes
npm run e2e        # the built site, driven in Chrome
npm run a11y       # every screen before an accessibility checker, and a keyboard-only run
```

`npm run check` is what runs on every pull request. `npm run e2e` and `npm run a11y` are worth running yourself for a change
to the site. More commands, and what each shows, are in [docs/running.md](docs/running.md).

## What a change has to hold to

- **The same night, every time.** The same seed and settings give the same night to the last sample, on every machine. The
  engine draws its randomness from generators keyed by the seed and a place in the night, and uses its own maths
  (`packages/engine/src/core/maths.ts`) in place of `Math.sin`, `Math.exp` and their relatives, which differ between
  browsers. A lint rule says so when one slips in.
- **The past is fixed.** Something that happens at 03:10 changes nothing before 03:10, and a stretch reached by a jump is
  the stretch reached by playing through. Tests hold both with checksums.
- **Every number has a source.** A number that shapes a signal lives in `packages/engine/src/params/`, with what it does and
  where it came from, and says whether the source itself was read. A source that could not be read is marked so. A citation
  is never made up. `npm run parameters` writes `docs/science/parameters.md` from them.
- **A target is not loosened to pass.** The validation's targets are in `tools/validate/targets.json`, each with its source.
  If a row cannot pass, say so with the numbers; if a target was wrong, the reason goes in `docs/decisions.md`.
- **Only what may be shared.** Data and assets come in under CC0 or CC BY only, and each is entered in
  `docs/assets-ledger.md` with its licence and credit. The sleepers are synthetic: nothing is fitted to a real person's face.
- **Plain words.** The site says what a thing is in words a newcomer can read, and says wherever a condition is named that
  it is a simulator and not a diagnostic tool. Nothing on it is a placeholder.

Pull requests are squashed into one commit when they are merged, so commit as suits you while you work.

## Easy ways in

Three kinds of change need little of the engine, and each is checked by tests that are already there.

### A device file for a new headband

A device is a file of data: where it listens, how fast, in what steps, through what kind of electrode, and where each of
those figures was found. The lens needs no code for a new one. The five devices of the catalogue are in
`packages/engine/src/devices/`, and `docs/science/devices.md` lists what each field means.

A band with two dry electrodes at the temples, each against the middle of the forehead:

```json
{
  "schema": 1,
  "id": "temple-2",
  "name": "Temple band, 2 channels",
  "about": "Two dry fabric electrodes at the temples, each against the middle of the forehead.",
  "electrode": "dry-fabric",
  "whenOff": "flat",
  "inputImpedanceMohm": 1000,
  "mainsMicrovolts": 2,
  "driftMicrovolts": 10,
  "converter": null,
  "link": null,
  "clockPpm": 20,
  "batteryHours": 10,
  "cues": [],
  "defaults": {
    "kind": "head",
    "minus": "Fpz",
    "rate": 250,
    "unit": "uV",
    "highPassHz": 0.3,
    "lowPassHz": 45,
    "noise": 1.5,
    "range": [-1000, 1000],
    "step": 0.05,
    "transducer": "Dry fabric electrode"
  },
  "channels": [
    { "label": "FT9-Fpz", "plus": "FT9" },
    { "label": "FT10-Fpz", "plus": "FT10" }
  ],
  "facts": [
    {
      "about": "Everything",
      "covers": [
        "sites",
        "rate",
        "range",
        "filters",
        "noise",
        "electrode",
        "input-impedance",
        "when-off",
        "converter",
        "link",
        "clock",
        "battery",
        "cues"
      ],
      "says": "A band that is not on sale: every figure is of the usual kind for a dry band.",
      "status": "stand-in"
    }
  ]
}
```

Record a night with it, without touching the repository:

```sh
npm run night -- --seed 7 --device-file temple-2.json --out temple-2.edf
```

A file that is wrong is refused with every fault it has, in one message. For a device that is on sale, each fact names where
its figure was read (`"status": "read"`, with a `source`), was taken from a second hand (`"secondary"`), or stands in for a
figure the maker does not publish (`"stand-in"`). To add it to the catalogue: put the file in `packages/engine/src/devices/`,
read it in `packages/engine/src/devices.ts` beside the others, run `npm run devices` to write its entry in
`docs/science/devices.md`, and run `npm run check`. A band is drawn on the head by rule, from the kind of electrode it holds.

A rat's implant is a file of the same kind, in `packages/engine/src/rat/implants/`: its channels, where each screw is in
millimetres from bregma or which muscle the wires are in, their filters, and a fact for each part. A screw is read
against the reference unless its channel names another screw to be read `against`. To record a day through one that is
not in the engine: `npm run rat -- --seed 7 --edf day.edf --implant-file mine.json`. To add it to the engine: put the
file beside the others, read it in `packages/engine/src/rat/implant.ts` with them, run `npm run devices`, and run
`npm run check`. The Studio offers it on the rat's Implant sheet from then on.

### A lesson

A lesson does not describe a thing: it finds it, by rule, in the night on show, goes there, and says what to look at. The
lessons are in `app/src/learn/lessons.ts`. Each is three to six steps, one thing to try, the words to know, and two
questions whose answers are read off the night. A step is a second of the night, a title, a caption that holds no number of
that night's, and, apart from it, that moment's own numbers:

```ts
{
  id: 'first',
  time: deep * EPOCH + 2,
  title: 'Deep sleep',
  text: 'Large slow waves fill a fifth of this page or more: that is the whole rule for deep sleep, N3.',
  detail: `${minutes((deep - Math.max(0, asleep)) * EPOCH)} after sleep began.`,
  view: 'shoulder',
  asks: ['stage:N3', 'What is deep sleep?']
}
```

Here `deep` is the first epoch the night scores as N3, found with the helpers at the top of the file. Nothing in a lesson is
written for one night: a step the night has nothing for is left out, and the steps a lesson cannot do without are named in
its `needs`. Add the lesson to `LESSONS` at the foot of the file. `app/tests/lessons.test.ts` then holds it to what every
lesson is held to: that it lands on every one of the first sleeper's nights, that its steps come in the order of the night,
that another night gives it other numbers and the same words, and that each question's answer is among its choices.

### A condition's table of parameters

A condition is not a second simulator. It is a short table of changes to numbers the engine already has, as strong as the
condition is severe. Insomnia, in `packages/engine/src/model/causes.ts`:

```ts
insomnia: {
  changes: [
    { id: 'onset.minutes', times: how.insomnia.onset },
    { id: 'onset.noise', times: how.insomnia.steady },
    { id: 'awakening.chance_at_25', times: how.insomnia.awakens },
    { id: 'awakening.tail', times: how.insomnia.staysAwake },
    { id: 'arousal.per_hour_at_25', times: how.insomnia.arousals },
    { id: 'nrem.peak_depth_gain', times: how.insomnia.depth }
  ];
}
```

Each `id` is a parameter by the name it is registered under, and each size is itself a parameter with a source, in
`packages/engine/src/params/conditions.ts`. To change what a condition does, or to add one:

1. Find what is published of the sleep of people who have it, and read it. An abstract is a source if it says the thing;
   say that it was the abstract.
2. Register each size in `packages/engine/src/params/conditions.ts` with its source, and list the changes in the table. A
   change to a parameter that no night is tuned through is refused by name.
3. Give it a row in `tools/validate/src/remulator_validate/suites/conditions.py` that measures the sign it is known by on
   simulated sleepers who are given it, against the same sleepers without it, and a target for that row in
   `tools/validate/targets.json` with the source. Where a source gives a direction and no amount, the target says so.
4. Give it its words in `app/src/sheets/given.ts`: a name, and one line on what it does to a night.
5. Run `npm run parameters`, `npm run validate -- --suite conditions` and `npm run check`.

## This looks wrong

If you read sleep recordings and something here is not what a real night looks like, a real band records, or a real scorer
would mark, open an issue with the template "This looks wrong to a sleep expert". Say what you were looking at (a link to
the night carries it: the link button at the top of the Studio copies one), what you saw, and what you would expect. A
reference is welcome and not needed.

Bugs have a template of their own, and so has a device you would like to see added.

## Licence

Remulator is under the MIT licence (see `LICENSE`). By contributing you agree that your contribution is under it too. What
came from elsewhere is listed, with its licence and credit, in `docs/assets-ledger.md`.
