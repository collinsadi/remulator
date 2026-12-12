<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/remulator-on-dark.svg" />
    <img src="docs/images/remulator-on-light.svg" alt="Remulator" height="48" />
  </picture>
</h1>

A sleep laboratory in the browser. Pick a sleeper, fit a headband, and watch a whole night of sleep with its EEG: what the
band records, what it misses, and what was going on underneath.

**[Try it at remulator.duetdreaming.com](https://remulator.duetdreaming.com)**

Everything Remulator shows is simulated. It is a tool for teaching and research: it is not a medical device or a diagnostic
tool, and it gives no medical advice.

![One of the six sleepers asleep in a bedroom at night, wearing a forehead band](docs/images/sleeper.webp)

![A night in the Studio: the sleeper in bed, the hypnogram along the bar, and a page of the traces a forehead band records](docs/images/night.webp)

## What you can do with it

- **Watch a night.** One of six sleepers lies in a bedroom lit by the clock. The night runs as a recording does, from the
  speed of a clock to six hundred times it, with its hypnogram, a page of traces, and the body drawn from the same record:
  the eyes under their lids, the breath, a turn in bed.
- **See what a headband sees.** Five devices record the same night: a sleep laboratory's nineteen channels and four
  headbands, each with its own electrodes, contact and hardware. Worn loose or high, a band records less well, and the
  laboratory's channels can be set beside the band's to see what it misses.
- **Ask what anything is.** A mark over the traces, a channel, a stage, a number: each says what it is, in that night's own
  numbers. Forty-six short lessons, in seven parts, find what they teach in the night on show, or in a night of their own.
- **Score it yourself.** An hour of the night, a page of thirty seconds at a time, with the stages out of sight and a hint
  that asks rather than tells. It is graded against the stages the engine's own rules gave: the share that agrees,
  Cohen's kappa, and each page scored otherwise, with the rule that decided it. Arousals, apneas, hypopneas and leg
  movements are marked with a drag across the traces, and graded against the events the engine counts. A mystery
  sleeper's night hides what the matter is as well: score it, say what it is, and be told where the night shows it.
  Real or Remulator sets a page recorded in a sleep laboratory beside one of the engine's, of the same stage, and asks
  which is real.
- **Change the night.** Eleven conditions, from sleep apnea to jet lag; coffee, alcohol and five more things taken; the
  room; a mask; a sound dropped in at any moment. Two nights are set side by side on one clock.
- **Wake the sleeper and ask.** What a sleeper lives through in sleep is drawn at the rates of studies that woke
  sleepers to ask, and leaves its mark at the back of the head, where some bands can read it and a forehead band cannot.
  A dream can turn lucid; a lucid dreamer can signal it with the eyes and answer a question; a cue can be taken into a
  dream; clicks can be aimed at the slow oscillation.
- **Turn groups of neurons down or up.** Orexin, the wake groups, the preoptic group, adenosine and the clock, as a teaching
  model that names what it was read in and where the doubt is.
- **Take it with you.** A link carries a night to someone else, who sees the same one. From the command line a night is
  written as EDF+ or BDF+, with the truth of every stage and every event beside it, and a kit is written for someone who
  scores sleep: three nights with nothing scored in them, forty epochs to print and score blind, and the answers apart.

## Run it locally

Node 24 and npm. (Node 22.18 and anything newer in the 22 and 24 lines works.)

```sh
git clone https://github.com/collinsadi/remulator.git
cd remulator
npm install
npm run dev        # http://localhost:5200 is the first page; the Studio is at /studio/
```

`npm run check` runs the types, the lint, the formatting and the tests; it also needs [uv](https://docs.astral.sh/uv/) for the
Python tools. Every other command, and what each shows, is in [docs/running.md](docs/running.md).

## How it works

One simulated sleeper is the ground truth: a night of sleep worked out from a seed, the same on every machine. A device is
a lens on that night. The 3D scene, the traces and the exported files are all views of the same night.

- [How it is put together, and what it does](docs/how-it-works.md)
- [Is it sleep? What was checked, and against what](docs/validation/README.md)
- The science: [every number and its source](docs/science/parameters.md), [the scoring rules](docs/science/scoring-rules.md),
  [the devices](docs/science/devices.md), [the head model](docs/science/head-model.md) and
  [the groups of neurons](docs/science/mechanisms.md)
- [The decisions made along the way, and what is known to be wrong](docs/decisions.md)
- [What came from elsewhere, with its licence and credit](docs/assets-ledger.md)

## Contributing

A correction from someone who reads sleep recordings is the most useful thing this project can be given:
[report a problem](https://github.com/collinsadi/remulator/issues/new/choose). To change the code, see
[CONTRIBUTING.md](CONTRIBUTING.md), which has worked examples for a new headband, a lesson and a condition.

## Licence

MIT. See [LICENSE](LICENSE). What came from elsewhere keeps its own licence: each is listed with its credit in
[docs/assets-ledger.md](docs/assets-ledger.md), and the site carries the texts at
[/licences.txt](https://remulator.duetdreaming.com/licences.txt).
