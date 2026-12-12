# A band's other sensors

What a band carries besides its electrodes, and how the engine makes what each one reads. The forehead band has a sensor of
motion (an accelerometer and a gyroscope), lights that look into the forehead with four detectors, and a battery that says how
full it is. The dry headband has an accelerometer, and the saline headset an accelerometer and a magnetometer. Each sensor,
with its rate, range and step, is listed with its device in [devices.md](devices.md). The body they read is described here,
and every number in it is in [parameters.md](parameters.md), under `motion.` and `optics.`, with where it came from.

The code is in `packages/engine/src/sensors/`:

- `sensor.ts`: what a sensor is, the head's axes, the places of the detectors and the lights.
- `motion.ts`: how the head lies and moves through the night.
- `optics.ts`: the light that comes back from the forehead.
- `lens.ts`: the sensors of one band on one night, with the band's own clock, lost packets and battery.

## When they are made

Only when they are asked for: `npm run night -- --sensors`, the switch in the Studio's Files sheet, and every live stream. They
draw on random numbers of their own, so a recording of a band's electrodes is the same, to the bit, with them or without them.

They share what the band's electrodes go through: the band's clock, which runs a little off, the stretches its link loses, and
its battery. A stretch the link loses is lost from every stream, each holding its last sample, and when the battery is empty they
stop with the rest.

## The head's frame

x points out of the forehead, y toward the left ear and z toward the crown. The room's frame is up, toward the head of the bed, and
across the bed. The head's pose is the turn that takes one frame to the other.

## Motion

An accelerometer at rest reads what holds it up against gravity: 1 g straight up, along whichever of the head's axes points up.
So the band tells how the head lies, not the body. On the front with the face turned to the right, the left ear is down, much as
when the sleeper lies on their left side.

- **Lying.** Each position has its pose. On the back, a pillow tips the forehead toward the feet. On the front, the face is turned
  to one side and partly down into the pillow. Sitting up, the head is bowed. No two times a sleeper settles are quite alike, so
  each pose is drawn a few degrees from its usual.
- **Turning.** Between two positions the head turns over the move's few seconds, smoothly, as a hand moves (the minimum-jerk
  path), and the gyroscope reads how fast. A half turn goes by way of a quarter: from one side to the other over the back, and
  from the back to the front over the side the face will be turned to.
- **Shaken.** While the body moves, the head it carries is jolted and wobbles on top of its turn.
- **At rest.** The head still moves a little. Each breath rocks it on the pillow: it nods on the back and rolls on a side. Each
  beat of the heart jolts it along the body, with a slight nod, as the blood is thrown up the aorta (the ballistocardiogram).
- **The band itself.** Each axis has an offset from zero, set when the band was made, and noise of its own. A magnetometer,
  where a band has one, reads the Earth's field, dipping into the ground.

## Light

The band shines light of three colours into the forehead, red at 660 nm and near-infrared at 730 and 850 nm, and four detectors
read what comes back. The inner two, near the lights, see mostly the skin and the scalp. The outer two, farther off, see light
that has gone deeper, and half of what they read has passed through the brain. A fourth reading at each detector, with every light
off, is the room's light alone.

Blood takes up the light, and how much depends on the colour and on how much oxygen the blood carries. So the light:

- **dims with every beat of the heart.** This is the pulse wave, or photoplethysmogram. Each wave reaches the forehead a fraction
  of a second after the heart's R wave, rises quickly and falls more slowly, with a smaller wave reflected back from the body
  after it. The wave is larger in deep sleep, as the vessels of the skin widen, and smaller for some seconds after an arousal, as
  they narrow.
- **sways with the breath.** Both the light's level and the size of its pulse change.
- **carries the blood's oxygen.** The red and 730 nm pulses are set, against the infrared's, so that the usual "ratio of ratios"
  gives back the oxygen in the forehead's blood by a pulse oximeter's straight-line calibration (110 − 25·R). The forehead learns
  of a change in the lungs some seconds before a fingertip does. The laboratory's oxygen channel is a finger probe's, so the
  forehead's oxygen runs ahead of it.
- **drifts with the slow changes of the blood.** These are what functional near-infrared spectroscopy reads: haemoglobin with
  oxygen and without, in the scalp and in the brain behind it. They are made from the night and turned into light by the modified
  Beer–Lambert law, using haemoglobin's extinction coefficients at each colour, the path length of the adult forehead by colour and
  by age, and the gap from each light to each detector. There are Mayer waves near a tenth of a hertz, smaller in deep sleep. The
  brain's blood holds a little less oxygen in deep sleep, and both scalp and brain take on oxygenated blood after an arousal. The
  tissue's haemoglobin loses its oxygen when the blood does.
- **depends on how the band sits.** Each detector gets back more or less light from one wearer and night to the next. After each
  move the band settles again a little differently, and while the body moves the light shakes. Some of the room's light gets
  under the band, and every detector has a dark level.

So two standard readings come back out of the samples as they would from a real band: the oxygen, by a pulse oximeter's formula,
and the changes in haemoglobin, by the modified Beer–Lambert law.

## Battery

Full when the night begins, and emptied evenly through it at the band's rate, until the recording ends for want of it. It is read
once a second, in whole steps of its converter, rounded down. The real band sends it once in five seconds. A file's records are a
second long, and one cannot hold a fifth of a sample, so here it is sent every second in a stream too.

## In a file and in a stream

In a file, the sensors are written after the channels, each as a signal at its own rate. The forehead band's lights need 20 bits,
which EDF+ cannot hold, so a recording with them is BDF+, which holds 24. The night command refuses EDF+ for them and says why;
the Files sheet turns the format to BDF+ when the sensors are switched on, and turns them off if EDF+ is chosen.

In a stream, they are sent in three streams beside the electrodes: motion, optics and battery. [streaming.md](../streaming.md)
lists their names and the names they take with `--names openmuse`.

## Checks

- `packages/engine/tests/sensors.test.ts` checks the band as it lies in each position. Gravity points as it should. Every change of
  position shows on the gyroscope, with gravity somewhere new after it, and the head is still between moves. A dip in the light
  comes with each heartbeat. The oxygen read from the light, by the ratio of ratios, follows the night's. The battery empties at
  the band's rate. It also checks the files: which format each needs, and that the electrodes' signals do not change when the
  sensors are added. A night with its sensors is the same night every time.
- The `sensors` validation suite reads the night of a man of 52 with moderate obstructive sleep apnea, recorded with the forehead
  band and its sensors, back from the file with edfio. It reads the pulse rate from the light against the heartbeats of the
  truth, the changes of position from the motion, and the falls in oxygen from the light as a pulse oximeter reads them, against
  the apneas and hypopneas of the truth. Its report is in [docs/validation/sensors/](../validation/sensors/report.md).
- `npm run bridge:test` finds the three sensor streams through Lab Streaming Layer, with their labels, and gravity in the
  accelerometer's.

## What is read, and what is not known

Read in their sources: haemoglobin's extinction coefficients, from Prahl's table; the path length of the adult forehead, by
Scholkmann and Wolf's equation as Hebden printed it; the oximeter's line, 110 − 25·R, as Al-Halawani and colleagues give it;
the time from the R wave to the pulse's first rise, 0.12 s at the ear lobe lying down (Obata and colleagues, 2017); how far a
pillow 5 cm high bows the head, 19° (Kim and colleagues, 2025); and a small motion sensor's offsets, from ST's datasheet for
the LSM6DSO.

These are stand-ins, of the usual size, and are marked so in [parameters.md](parameters.md). Beside each, the nearest that
was found:

- the size of the pulse at the forehead in sleep. At the temple, sitting, it is 3 to 4.4 % of the infrared light, by the
  sensor (Ricci and colleagues, 2026); over the whole face, lying on the side, 1.3 % of green light (Kamshilin and
  colleagues, 2018);
- the shape of the pulse at the forehead. Fits published for the pulse elsewhere are a finger's, whose wave is slower;
- the head's jolt with each heartbeat lying down, and its axis. At the temple, sitting with the head held still, it is 10
  to 15 thousandths of a g (Halabi and colleagues, 2023);
- how far a breath rocks the head on a pillow. Lying on the back it nods (Power and colleagues, 2019), but no size was
  found;
- the sizes of the slow changes in micromoles a litre. Studies of sleepers' foreheads give their directions in words and
  their sizes in figures only (Näsi and colleagues, 2011 and 2012);
- the gaps between the real band's lights and detectors, which its maker does not publish.
