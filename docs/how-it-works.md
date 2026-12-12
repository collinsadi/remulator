# How Remulator works

## How it is put together

One simulated sleeper is the ground truth: a night of sleep worked out from a seed, the same on every machine. A device is a lens on that
night. It decides which signals are picked up, where on the head, through what kind of contact, and with what hardware in the path. The 3D
scene, the traces and the exported files are all views of the same night.

| Folder            | What it holds                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `packages/engine` | The virtual sleeper and the devices. No browser code: it runs in a Worker, in Node and in tests                                 |
| `app`             | The site: the interface and the 3D stage                                                                                        |
| `tools/validate`  | Python that reads what the engine exports and checks it against published numbers                                               |
| `tools/assets`    | Python that builds the 3D models by script, with Blender as a package: nothing is made by hand                                  |
| `docs`            | The science, the validation reports, the decisions made along the way, and a ledger of everything that came from somewhere else |

## What it does

The engine makes whole nights, five devices record them, six sleepers are drawn on a stage, and the site shows them.

- **A night.** From a seed and a sleeper (age, sex, head size and the rest), the engine works out eight hours of sleep: the slow
  drivers, every slow wave, spindle, eye movement, breath and heartbeat, and the stage of each 30 seconds by the scoring rules sleep
  laboratories use. The same settings give the same night to the last sample, on every machine.
- **Any stretch, at once.** Signals are made from the night on demand, four seconds at a time. A stretch reached by a jump is
  identical to the same stretch reached by playing through.
- **A lens.** The engine makes sources in the head (fifteen patches of cortex, the eyes, the muscles, the heart, the breath). A device
  is a file of data: where it listens, how fast it samples and in what steps, what its electrodes are made of, and where each of
  those figures was found. There are five: a sleep laboratory's montage of nineteen channels, a forehead band of four, a frontal
  band of two, a dry headband read from front to back, and a saline headset of fourteen. `docs/science/devices.md` lists them,
  and a device of your own is one more file.
- **A band's other sensors.** The forehead band also reads how the head lies and moves, and the light the forehead gives back: a
  pulse with each heartbeat, the blood's oxygen in the ratio of its colours, and the slow changes of the blood behind it. They are
  made from the same night, when a file or a stream asks for them, and leave the electrodes' signals as they were. The dry
  headband and the saline headset read how the head lies and moves.
  `docs/science/sensors.md` describes them.
- **Contact and fit.** Each electrode has an impedance for every second of the night: from what it is made of, the skin and the hair
  under it, how long it has been on, how tightly the band sits, and how the sleeper lies. A poor contact adds noise, wander and mains
  hum, a felt dries, and an electrode that has come off leaves a flat line. A band worn higher, tilted or loose lands elsewhere and
  touches less well, without the night being made again.
- **The faults of real hardware.** A converter that reads its channels in turn, packets lost in the air, a clock a few parts in a
  million off, a battery that runs out before morning.
- **What if.** A sound can be dropped on the night: by its loudness and the depth of sleep it does nothing, calls up a K-complex
  (its trough half a second after the sound), arouses or wakes the sleeper. No signal before it changes. Of the stages before it,
  only REM that no eye movement had yet confirmed can, as when a scorer reads the night again. The sleeper's body can be asked
  for a leg movement, a bout of teeth grinding or of sleep talking, or a turn: each comes a moment later, the heart first.
- **Sleep apnea.** A sleeper can be given obstructive or central sleep apnea, from mild to severe. The throat closes or narrows,
  or the effort to breathe stops, for ten seconds and more: the airflow goes flat while the belts work on and fall out of step,
  the oxygen at the fingertip is lowest some twenty seconds after the breath comes back, the heart slows and then races, most
  events end with an arousal, and the night is broken up. A mask with air under pressure can be put on at any moment of the
  night: the events stop there, and nothing before it changes. Events are listed as a scorer would count them.
- **Nine more conditions.** Insomnia, narcolepsy, REM sleep behaviour disorder, periodic limb movements, bruxism, sleepwalking
  and sleep terrors, nightmares, depression and jet lag, each from none to severe. Each is a short table of changes to the same
  engine, and is held to the signs it is known by: sleep that takes over half an hour to come; REM sleep within a quarter of
  an hour of falling asleep on every other night; a chin that is active through a fifth of REM sleep; a leg that moves every
  twenty seconds or so, in runs; five episodes of grinding an hour in sleep that is otherwise untouched; the body roused out
  of deep sleep while the slow waves go on; awakenings out of REM sleep with a racing heart; an early first REM period; an
  hour or more of sleep lost to a clock six hours behind.
- **What was taken.** Coffee, alcohol, cannabis, a sleeping pill, an antidepressant, melatonin, and the nights after stopping:
  each as how much and when ("two cups at nine", "three drinks at ten"), acting for as long as the body takes to clear it.
  Coffee fades by half every six hours. Alcohol brings sleep fast and deep and holds REM off while it is in the blood, and
  leaves a restless second half of the night once it is cleared. A unit is a cup, a drink or a tablet, never a weight.
- **The room, and the night after.** A steady noise, a light left on and a hot night each break or lighten sleep, past a
  level; a quiet, dark, cool room changes nothing. A night hands the next one the sleep pressure its sleeper woke with: after
  four hours in bed, the following night comes sooner and has more deep sleep early. Two nights that share a beginning (a
  night and the same night with a sound dropped on it) make that beginning once.
- **The room can be heard.** A loudspeaker on the bar plays what the room sounds like while the night runs at the speed of a
  clock: the breath, a snore, the silence of a breath that has stopped and the gasp after it, a door. It is made in the browser
  from what the body is doing at that moment; nothing is recorded, and nothing sounds until the loudspeaker is pressed.
- **Given, made to happen, and set side by side.** On the site the Night sheet opens on six nights to start from (an ordinary
  one, a short one, the night after a night awake, moderate sleep apnea, two drinks at ten, jet lag). Each is only a set of the
  settings under it: one condition with how severe it is, then every condition, what was taken and when, the room, a mask. A plus
  on the bar lists eight things to make happen at the playhead (a sound, a call to wake, a breath that stops, a leg kick, teeth
  grinding, sleep talking, a turn, the mask), and the page says what came of each from the night's own record. Any night can be
  set beside another that differs in one thing: the night before the last thing done, with or without the mask, with nothing
  given, or the night after. The two are shown as hypnograms on one clock, with the figures of a sleep report for each.
- **Seen on the sleeper.** What happens in a night is seen in the bedroom as the traces show it: the chest drawn in
  against a closed throat while the belly goes out, the deep breath that ends it, a leg drawn up under the duvet,
  the jaw, a mouth that falls open with a snore, a turn in bed, with the band a millimetre or two further up or
  down the head after it. A sleeper who wears a mask is drawn with it (a cushion under the nose, a frame to the
  top of the head, a hose to a pump on the bedside table) from the second it goes on to the second it comes off.
- **Groups of neurons.** The Neurons sheet has five groups that hold a sleeper awake or asleep: orexin; the wake groups
  that make noradrenaline, serotonin and histamine; the preoptic group; adenosine; the clock. Each is a strip from none
  of it to twice as much. A strip changes numbers of the same engine, and the night is made again, its hypnogram over
  that of the same night with every group as it is. Six nights to start from are the teaching: no orexin, which is
  narcolepsy; coffee at ten; sleep that will not hold; the wake groups turned up; a night without the clock. It is a
  teaching model and says so: each strip names what it was read in and how firm that is, and
  `docs/science/mechanisms.md` says what is settled, what is being revised, and what the model leaves out.
- **Awake, on request.** For fitting a band: a sleeper who sits awake and opens or closes the eyes, looks left and right, blinks and
  clenches the jaw when asked.
- **Files.** A night is written as EDF+ or BDF+ with its hypnogram, and beside it the truth: every stage with the rule that decided
  it, and every event.
- **The site.** A first visit is asked one thing: how comfortable the visitor is with sleep recordings. Then it takes three
  steps, the same for everyone: one of six sleepers, who sits down to be seen as soon as they are chosen; a band on their head
  (with a fitting room, where they do what is asked and the traces answer); and good night. The first night of someone new to
  sleep recordings is guided: it stops at a few moments found in that night (sleep beginning, a K-complex, a spindle, deep
  sleep, REM) and says what each is, in the night's own numbers. The night of someone who reads them is at rest, with everything
  in reach. Then the night is the visitor's: its hypnogram as a ribbon, a page of traces of thirty or ten seconds (minutes when it
  plays fast) with the time of night along it, the laboratory's channels beside the band's on request (the front, the centre and
  the back of the head, the eyes and the chin), marks for what happened, the contact of every electrode, and sheets for the
  sleeper, the band, how it is worn, and the night. The fitting room can be gone back to from any night.
- **Beginner or Expert.** The answer to that first question is a setting, changed at any time in Settings or by typing. It says
  what is shown first and nothing else: the engine makes the same night at either level, and a link opens the same night for
  whoever opens it. A beginner is given a stage in plain words with its letter after ("Deep sleep (N3)"), what is happening on
  the page where an expert is given the scoring rule, two of the four tools over the traces, four of the seven buttons along
  the top, a band's fit as three choices in words, and single keys that are off. Nothing is locked: whatever an expert is shown
  first is one press further for a beginner, behind a "More" or in the search, and the plain words are a press away for an expert.
- **Learn.** Forty-six short lessons, reached from the dock or by an address of their own. A lesson does not describe a thing: it
  finds it, by rule, in the night on show, goes there, and says what to look at, with that moment's own numbers under the caption.
  A lesson whose thing no ordinary night holds is taken in a night of its own: a condition, something taken, a cue. A step may
  change the band, how it is worn, or the length of a page for as long as it is on show. After the last step come one thing to
  try, the words to know and two questions answered from the night. They come in seven parts: a night (eight), the signals
  (five), a band as a lens (six), breathing, conditions and substances (eighteen), dreams (three), scoring a stretch of night
  (one, which ends by scoring it), and how sleep is switched (five).
- **Score.** An hour of the night is scored by hand, a page of thirty seconds at a time, with W, 1, 2, 3 and R, and nothing on
  the page says what the engine scored. A hint comes in three steps (a question, where to look, part of the reason) and names
  no stage before the last. Arousals, apneas, hypopneas and leg movements are marked with a drag across the traces, or from the
  keyboard. The grade sets the stages against those the engine's own rules gave: the share that agrees, Cohen's kappa, a table
  of each stage against each, and each page scored otherwise, with the rule that decided it. It sets the marks against the
  events the engine counts on the pages scored. A mystery sleeper's night hides what the matter is until it is named; then it
  says where the night shows it. Real or Remulator, a page of its own, sets a page recorded in a sleep laboratory beside one of
  the engine's, of the same stage, and asks which is real. From the command line comes a kit for someone who scores sleep:
  three nights as EDF+ with nothing scored in them, forty epochs to print and score blind, and the answers apart.
- **Asked about where it stands.** A mark over the traces, a channel's label, the stage beside the clock and the number of the
  scale each say what they are when they are pressed: in fixed words, and for this one in the engine's own numbers, with another
  of its kind a press away. A control says what it is for at a press that is held, or at a question mark.
- **Reached every way.** Every action is also reached by typing (Cmd-K) and the common ones by a key. A link carries a night to
  someone else, who sees the same one. The controls are glass over the scene. Anyone who asks their system for less transparency
  or more contrast, and any browser that cannot draw the glass, gets a plain look with controls of its own.
- **Six sleepers on a stage.** All six are built, from 24 years old to 74, with a crop, a shaved head, hair worn loose and locs;
  skin shows its years. `tools/assets` makes the head from a published model of the human head (GNM Head, from Google) and the
  body from MakeHuman's figure: the mesh, the faces it can make, the joints, the skin, and 77 electrode sites measured over the
  head's own scalp from the nasion, the inion and the ears, as a technician measures them with a tape. The site shows the
  sleeper in two rooms: sitting in a fitting room while a band is fitted, and in bed for the night, in a room lit by the clock.
  The body is drawn from the engine's record of it at the moment the traces show: the eyes under their lids, the breath in the
  chest and the abdomen, the face, a turn in bed. A band is laid on the head by rule, where the engine listens, and each
  electrode is marked by how it touches. Each band is made for the kind of electrode it holds: a knitted strip for fabric, a
  slim strap over a patch of gel, a padded band with a strap over the top for dry pins, a stiff hoop with an arm and a holder
  for every wet felt. The laboratory's kit is glued on: a cup under gauze or tape at each place, a lead from each to a box in
  the room, a cannula under the nose and a clip on a finger. On request the head is looked through, to the standard sites, or
  into, to the cortex as the engine models it: fifteen patches, each tinted by what it is making at that moment. Hair is a crop
  that stands, or hair that hangs (locs, braids, hair worn loose), worked out afresh as the head is held. None of it is a
  photograph yet: `docs/decisions.md` says of each part what is not right.
