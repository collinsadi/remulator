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
- **Follow a laboratory rat's day.** Beside the six people, a rat that sleeps in hundreds of short bouts, most of them
  in the light: its 24 hours from lights-on, what a tethered or a telemetered implant records of it four seconds at a
  time, and the recording and its stages as files. Above it, the rat in its cage: up and about, curled up asleep or
  slack in REM, breathing and twitching as its day has it.
- **Ask the Copilot.** With a key of your own, a model you choose works the simulator for you: it finds a moment and
  goes there, explains what is in view from the night's own numbers, tells a dream in the sleeper's voice, and
  proposes changes to the night that wait for you to accept them. While a night is being scored it gives hints, never
  the answers. Without a key the simulator explains itself, as it does everywhere else.
- **Take it with you.** A link carries a night to someone else, who sees the same one. The Files sheet saves the night
  as files another program opens, made in the browser: what any of the five devices recorded, as EDF+ or BDF+ with the
  stages and the events noted in it, and the band's other sensors after its channels if asked (how the head moves, and
  the forehead band's light and battery); the hypnogram and the events as CSV; and the scenario, as JSON, which holds
  what the link holds. From the command line a night is written as EDF+ or BDF+, with the truth of every stage and
  every event beside it, and a kit is written for someone who scores sleep: three nights with nothing scored in them,
  forty epochs to print and score blind, and the answers apart.
- **Stream it to your own code.** The Live stream sends the night, sample by sample at the device's own pace, to a small
  program on your computer that republishes it as Lab Streaming Layer, shaped like the device's own streams, its motion
  and light among them. A program can send a sound back, and the sleeper hears it. [docs/streaming.md](docs/streaming.md)
  says how, and what each browser does.

## The Copilot and your key

The Copilot is optional, and does nothing until it is given a key or a server. It reaches a model from your browser,
with your own key: nothing goes through a server of the site's.

- **Where it goes.** To Anthropic or to OpenRouter, with a key of yours, or to a model served on your own computer by
  Ollama or LM Studio, with none. The page may reach those and nothing else new.
- **What is sent.** Your words, the night's settings, where you are in the app, and the facts of the stretch in view,
  with the Copilot's instructions and the app's own reference on stages, rules, devices, conditions and where each
  thing is done. Nothing else: no name, no
  identifier. Under each answer, "See what was sent" shows the request as it went. What each provider keeps of it is
  linked where the key is given.
- **How a key is kept.** In the page's memory for the visit, and gone when the page is closed. Kept in this browser
  only if you ask, and then locked with AES-256-GCM under a passphrase of yours, which is never stored. "Forget it
  all" in Settings forgets it with the rest.
- **What a visit may spend.** A cap you choose, from $0.25 to $5, $1 at first. Before each call the most it could
  cost is counted, from the provider's published prices, and a call that could pass the cap is not made. What was
  spent is shown as it is spent.
- **What it cannot do.** Make a signal, or change the night by itself. Every number in an answer is checked against
  the numbers the simulator gave it: an answer with one of its own is set aside, and the simulator's own words are
  shown in its place. A change is a card, before and after, that waits for you.

A key in a browser can be read by anything else running in that page or in that browser profile. Use a key with a
spending limit set at the provider.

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
  [the devices](docs/science/devices.md), [a band's other sensors](docs/science/sensors.md),
  [the head model](docs/science/head-model.md) and [the groups of neurons](docs/science/mechanisms.md)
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
