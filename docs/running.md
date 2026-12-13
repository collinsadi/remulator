# Running Remulator

## The commands

Node 24 and npm. (Node 22.18 and anything newer in the 22 and 24 lines works.)

```sh
npm install
npm run dev        # http://localhost:5200 is the first page; the Studio is at /studio/
npm run check      # types, lint, formatting, unit tests
npm run build      # both pages, each weighed against its budget: the first page 10 kB, the Studio's shell 250 kB
npm run e2e        # the built site, driven in Chrome
npm run a11y       # every screen before an accessibility checker, and a keyboard-only run
npm run night -- --seed 7 --device psg --out night.edf    # a whole night, as a sleep laboratory records it
npm run night -- --seed 7 --device all --out nights/      # the same night through every device
npm run night -- --scenario scenario.json --out night.edf # a night saved from the Studio, made again
npm run cohort -- --ages 25,70 --nights 5                 # the sleep reports of many nights, without their signals
npm run kit -- --out kit/                                 # three nights to score, forty epochs to print, the answers apart
npm run stream -- --seed 7 --code 042317                  # a night, live, to the bridge: start it first with uv run tools/bridge/bridge.py
npm run bridge:test                                       # the bridge, streamed to, cued, and read back with Lab Streaming Layer
npm run rat -- --seed 7 --edf day.edf --hypnogram day.csv # a laboratory rat's day, through a tethered implant
```

`npm run night` also takes `--sleeper` (one of the six by name), `--age`, `--sex`, `--bedtime`, `--alarm`, `--fit` (how the device is
worn: `tension=0.1,height=12`), `--device-file` (a device of your own, as a file), `--channels`, `--truth-only`, `--threads`,
`--sounds` (sounds in the sleeper's room), `--conditions` (what the sleeper has and how severe it is: `obstructive-apnea:0.67`),
`--substances` (what was taken, how much and when: `caffeine:2@21:00`), `--levels` (groups of neurons, each from none of it
to twice as much: `orexin:0,adenosine:0.7`), `--room` (`noise=55,light=40,temperature=30`), `--after`
(the night written is the one after a night of that many hours in bed), `--cpap` (the second from which a mask with air under
pressure is worn), `--lucid` (how readily the sleeper's dreams turn lucid), `--signal` (the sleeper was asked to signal a
lucid dream with the eyes: left, right, left, right), `--evidence` (what the scoring rules read of the night,
for anyone who wants to apply them again) and `--sensors` (a band's other sensors after its channels: how the head lies and
moves, the light the forehead gives back, the battery). Beside each recording it writes the truth of the night and the truth of the device: how each electrode touched the
head minute by minute, what the link lost, how far the clock ran off. A full night of the laboratory is about 190 MB.
The forehead band's lights need 20 bits, so its night with `--sensors` is BDF+: give the file a `.bdf` ending (an `.edf`
one is refused, and the refusal says why). With `--device all`, each device's file is BDF+ where its sensors need it.

`--scenario` takes a scenario saved from the Studio's Files sheet in place of `--seed` and what makes a night: the same
night, recorded by the device it was recorded by there and worn as it was. With `--device` another device records it,
worn as it was designed to be. A scenario of another form, or made by another model of the engine, is refused: it would
not make the same night.

`npm run stream` sends a night to the bridge as the Studio's Live stream does, with no browser. The bridge republishes it
as Lab Streaming Layer; [streaming.md](streaming.md) says how, what a program reads, and how it sends a sound back.

`npm run rat` makes a laboratory rat's day from lights-on, as [rat.md](science/rat.md) tells. `--edf` writes what its
implant records as EDF+, 135 MB a day through the tethered one and 91 MB through the telemetered one; `--hypnogram`
writes its stages in epochs of four seconds; `--truth` writes what no scorer sees, its sleep pressure and how deep its
NREM was. `--scored` writes the day as a laboratory's rules score it, each epoch with the rule that decided it, and
`--evidence` what those rules read of it, a second at a time, as JSON. `--lights-on` gives the clock time of lights-on
(07:00 unless it is given), and `--hours` how many hours to make from it, up to 72 (24 unless it is given). `--implant`
names the implant the day is recorded through, `rat-tethered` (unless it is given) or `rat-telemetered`, and
`--implant-file` gives one of one's own, described in a file as those are (`packages/engine/src/rat/implants/`).

`npm run kit` writes a folder for someone who scores sleep, to open without the app: three nights of the laboratory as
EDF+ with nothing scored in them, a page of forty epochs from them to print and score blind, the answers in a folder of
their own, and a page that says what is where. It takes about 600 MB and a minute. To read every night of it back with
MNE-Python and check the answers against the nights:

```sh
uv run --project tools/validate python tools/validate/checks/kit/check_kit.py kit/
```

The validation tool keeps its own Python environment, managed by [uv](https://docs.astral.sh/uv/):

```sh
npm run validate -- --suite night --quick     # two minutes; without --quick, twenty
npm run validate -- --suite lens --quick      # three minutes; without --quick, eight
npm run validate -- --suite exports
npm run validate -- --suite conditions        # sounds in the night, and each condition held to its signs
npm run validate -- --suite mechanisms        # five groups of neurons, each turned down and up; a quarter of an hour
npm run validate -- --suite dreams            # what is lived in sleep, by stage and hour, and the trace it leaves
npm run validate -- --suite sensors           # a band's motion and light read back as the real band's are; half a minute
npm run validate -- --suite rat               # twenty rats' days against published figures, three read back from files; three minutes
uv run --project tools/validate python -m remulator_validate.compass --quick
```

So does the tool that builds the 3D models. Blender comes to it as a Python package, 245 MB, the first time a command needs it,
and stays inside `tools/assets`. `tools/assets/README.md` says what is fetched and what a built head holds.

```sh
npm run assets -- doctor                  # that Blender runs here, and how much room is left
npm run assets -- fetch gnm-head genome   # the head model and its sampler's weights: 61 MB
npm run assets -- head                    # a head as glTF, with its electrode sites, read back and checked
npm run assets -- head sam                # a sleeper's head, from its recipe
npm run look -- --out pictures            # pictures of what was built, taken in Chrome
npm run pack                              # writes each built sleeper's files as the site is sent them, lists them and weighs them
npm run pack:proof -- --sleeper sam --out folder   # the six standard shots as built and as packed, and where they differ
```

Eight more write files of the repository again from what they are made of. Each is run after a change to what it reads:

```sh
npm run parameters    # docs/science/parameters.md, from the engine's parameters
npm run devices       # docs/science/devices.md, from the catalogue's device files
npm run mechanisms    # docs/science/mechanisms.md, from the groups of neurons
npm run policy        # vercel.json, from the page policy and the hashes of the styles the site carries
npm run poster        # the still shown before the scene, from the live scene
npm run pictures      # the README's two pictures, from the built site
npm run social        # the picture a link to the site is shown with, and the one for the repository's page
uv run --project tools/validate python tools/validate/reference/excerpts.py   # Real or Remulator's real pages, from a night of the BOAS dataset
```

## What each check shows

| Command               | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`       | Types, lint, formatting and unit tests pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm run e2e`         | The built site opens in Chrome; the still matches the first live frame; nothing is drawn while nothing moves; the sleeper's head and shoulders are seen, with nothing over them, at six window sizes from a phone's to a wide monitor's; the page carries its policy and asks no other origin for anything                                                                                                                                                                                                                                                                       |
| `npm run bridge:test` | A night streamed to the bridge is found with Lab Streaming Layer under its name, type, labels, rate and format, at the band's pace and the engine's to the bit; a cue sent over HTTP is played, marked, and found in the night made again with it; the refusals hold                                                                                                                                                                                                                                                                                                             |
| `npm run a11y`        | An accessibility checker finds nothing on any screen, wide or narrow, with glass or plain; a night can be reached, moved in and set up with a keyboard alone                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `npm run bench:glass` | How long frames take with no controls, with plain controls, and with glass that repaints with the scene                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npm run cost`        | What the GPU takes over a frame in each room, from each of the camera's places, and whether any frame came late                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `npm run soak`        | A night played for a minute, or for ten with `-- --long`: how many of the page's frames came in time, the longest piece of work on its thread, the fewest pixels the stage drew, whether any glass over the scene was taken down while it played (glass that is taken down blinks), and that nothing is drawn while nothing moves. `-- --speed 30` plays it fast; `-- --size 2560x1440` plays it in another window, where the rows about frames are told and not judged                                                                                                          |
| `npm run clip`        | Films of the sleeper, kept wherever `-- --out` says: a rehearsal of body states (breaths fought for against a closed airway, a dream, a limb, a turn) from the bed and from the face; with `--what dream`, the night's first REM period at the face, with the traces                                                                                                                                                                                                                                                                                                             |
| `npm run pack`        | Each built sleeper's files as the site is sent them: the meshes packed by meshoptimizer with nothing rounded and nothing left out, each packed view unpacked again and compared byte for byte. What each file weighs, as packed and as a host would send it, against the budget for a sleeper; with `-- --check`, whether what is built and packed is what the lock names. Pictures go as they were built: a table (`tools/assets/packing.json`) can name one to be sent as KTX2, and names none; `-- --trial name --table file` packs by another table into a folder of its own |
| `npm run pack:proof`  | That packing does not change what is seen: the six standard shots of a sleeper as built, three times, and as packed; how many pixels differ and by how much, against how far the same files are from themselves; and a sheet for each shot of the two side by side with their difference                                                                                                                                                                                                                                                                                         |
| `npm run validate`    | One table per suite: metric, value, target, PASS or FAIL                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
