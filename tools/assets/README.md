# remulator-assets

Builds the 3D assets of Remulator, a sleep-EEG simulator: the sleepers, their hair, the rooms, the
bands and a laboratory rat. Every model is made by script from a recipe, so there is no hand-made
file to keep.

## What is here, and what is not

- **Committed:** the scripts, the recipes, and two lock files. `sources.lock.json` names every
  outside input (its address, version, size, hash and licence). `uv.lock` pins the Python
  packages.
- **Not committed:** downloads (`cache/`), the Blender environment (`.venv-blender/`), working
  files such as `.blend` files and bakes (`work/`), and what is built (`out/`).

Nothing is fetched that the lock file does not name, and nothing is used whose bytes do not match
it. Only licences that allow a public commercial site are accepted for an input: CC0, Apache-2.0,
MIT, BSD, and CC BY with credit. Blender is a tool of the build, run and never copied in.

## Set up and run

Python 3.13 in its own uv environment. From the repository root:

```sh
uv run --project tools/assets pytest -q tools/assets/tests        # the tests: no Blender, no network
uv run --project tools/assets python -m remulator_assets sources  # what the lock file holds
uv run --project tools/assets python -m remulator_assets fetch NAME
uv run --project tools/assets python -m remulator_assets doctor
```

Always pass `--project`. `npm run assets -- doctor` is the same thing, shorter.

A command that needs Blender is run again in an environment of its own, `.venv-blender`, which is
made the first time one is asked for. Blender comes as the `bpy` package: a download of 245 MB that
unpacks to about 0.7 GB, all of it inside this folder. `doctor` shows that it runs, that Cycles can
use the graphics processor, that a bake works, and how much room is left on the disk.

Every fetch and every bake checks the free space first and stops if it would leave less than
5 GiB.

## A head

```sh
npm run assets -- fetch gnm-head genome      # the head model and its sampler's weights: 61 MB
npm run assets -- head                       # the model's middle head, written to out/heads/middle.gltf
npm run assets -- head --seed 3              # the head a seed gives: out/heads/seed-3.gltf
npm run assets -- head sam                   # a sleeper's head, from its recipe: out/sleepers/sam/head.gltf
npm run look -- --out some/folder            # pictures of what was built, taken in Chrome
```

The head model is GNM Head 3.0. Its file is arrays of numbers, and `gnm.py` reads it with NumPy: a
head is the template plus a weighted sum of 253 directions, a face adds a weighted sum of 383
more, and a pose turns the result about four joints. The sampler's weights come from the source
of the genome add-on for Blender, which carries them converted to NumPy. That one file is read.
None of the add-on's code is run.

### A sleeper's head

A head is drawn from a seed and from nothing else: the weights that steer the sampler toward one
kind of head or another are drawn from the seed too, used once and thrown away. A sleeper's head
is chosen by eye from the heads of a run of seeds, and kept as a recipe:

```sh
npm run assets -- candidates 1-18 --name sheet-1                # eighteen heads side by side: out/candidates/sheet-1.glb
npm run look -- --out some/folder --at 'asset=candidates/sheet-1.glb&flat=1.25&view=0,0,3' --name sheet-1
npm run assets -- keep sam --seed 27 --circumference 0.58 --skin 0.1301,0.0513,0.0252 --hair 0.012,0.008,0.006
                                              # writes recipes/sleepers/sam.json
```

A recipe holds a name, the seed, how far round the finished head is to be in metres, the tone of
the skin and the colour of the hair, each as what it reflects of red, green and blue, and the 253
numbers the seed gave. It holds nothing else, and a recipe with anything else in it is refused. The build makes the head larger or
smaller, evenly, until it measures what the recipe says. Who a sleeper is (an age, a sex, a way of
sleeping) is said once, in the engine's cast.

### A skin

`skin.py` makes the skin of a head by rule: no photograph is in it. On the recipe's tone, each
part of the face that the head model marks shows more or less blood and more or less of the
skin's brown pigment (the lips, the cheeks, the nose, the ears, the skin round the eyes), and
noise mottles both. The noise is worked out at each texel's own place on the surface
(`uvspace.py` says where that is, `noise.py` has no state), so the pattern runs unbroken over the
head. Four pictures come of it, 2048 texels a side: `colour`, `roughness`, `flush` (where a rush
of blood shows) and `thickness` (where light comes through). A fifth is baked by Blender on the
graphics card: how open each texel is to the light about it, which darkens the inside of a
nostril and the folds of an ear.

A skin is also given the sleeper's age, from the engine's cast, and shows it by rule from
thirty-five on: lines where a face folds (across the forehead, between the brows, out from the
corners of the eyes, under the eyes, on the upper lip, round the neck), broad folds beside the
mouth, a fine creasing everywhere, more blotches, brown spots, paler lips. The lines are a sixth
picture, `relief`: middle grey is the skin's own level, and black lies a millimetre below it. A
skin that shows no years has none, and its other pictures are what they would be with no age given.

### What a head's file holds

A head is a glTF description (`head.gltf`) with its data (`head.bin`) and its pictures beside
it, each a plain file: a page that may ask only its own origin for things can load those. The
description names `colour.png` and `orm.png` for the skin (red: how open to the light; green:
roughness) and `eye.png` for the eyes (`eyeball.py` paints a pupil, an iris and a white by
rule), and in its `extras` those that glTF has no place for: `flush.png`, `thickness.png` and, for a skin that shows its years, `relief.png` with how deep its black lies. It is in the model's own axes: metres, +Y up, the face toward
+Z, the sleeper's left toward +X. It holds:

- the mesh in six parts, each with its own material: the model's five (skin, eye, cornea, teeth,
  tongue) and `lashes`, two narrow bands along each lid's edge, made by `lashes.py`, on which a
  head's lashes are drawn where it is shown. The teeth, the gums and the tongue are coloured at
  their vertices, darker toward the back of the mouth (`mouth.py`);
- a morph target for each face a sleeper makes: `eyes_closed`, `lids_up`, `lids_down`, `mouth_open`,
  `brow_tension`, `jaw_clench`, `twitch`. `expressions.py` works them out on each head from the
  model's own directions for the face, so that on that head the lids meet and the teeth go with
  the jaw;
- one skin of four joints (neck, head, left eye, right eye), none of which is turned at rest, so
  that a turn given to a joint is a turn in the head's axes;
- in the `extras` of the mesh's node, a `frame`: `sites`, the place of each of 77 electrode
  sites by name, and three lengths, `circumference`, `nasionToInion` and `earToEar`;
- there too, `eyes`: each eye as two balls, the eye about its joint (`radius`) and the cornea
  that stands out of its front (`corneaAhead`, `corneaRadius`). The closed lids are built with a
  low swell over the cornea, and the site moves that swell to wherever the eye points.

- and `hair`: `grows`, the name of a picture beside the file (`hair.png`: on the skin's square,
  red where the scalp's hair grows and green where the brows do), `colour`, what a hair reflects
  of red, green and blue, and `at`, how much of a full head of hair grows at each site, from 0
  to 1. `hair.py` draws the hairline through the head's own sites, so that the sites the engine
  holds to be bare are bare. How long the hair is and of what kind is the sleeper's, not the head's.

`sites.py` places the sites by the construction that defines them (the 10-20 system and its
10-10 extension), measured over that head's own scalp from four landmarks. The names and their
order are the engine's. `docs/decisions.md` says how the construction was settled where a head is
not a ball.

## A whole sleeper

```sh
npm run assets -- fetch mpfb makehuman-system-assets   # MakeHuman's figure and its clothes
npm run assets -- sleeper sam                          # out/sleepers/sam/sleeper.gltf, with its poses and its bed
```

A sleeper is its head, as above, on a body. The body is MakeHuman's figure, read by `makehuman.py`
(the base mesh and its shapes), `rig.py` (its joints and weights) and `clothes.py` (a garment and
how it hangs on the figure). None of the add-on that carries MakeHuman's data is run.

- **Who.** `cast.py` reads the sleeper's age, sex and body mass index from the engine's cast. The
  body is shaped for those: `Figure.build_for` looks for the weight that gives the index.
- **Under the head.** `bodies.py` lays the figure under the head by one scale and one move, moves
  its surface to meet the lower edge of the head model, hangs the cloth on it and keeps the cloth
  clear of the skin. The head is not changed.
- **Joints.** One set for everything: the body's (`root`, `spine05` to `spine01`, `neck`, and for
  each side `clavicle`, `shoulder01`, `upperarm01`, `upperarm02`, `lowerarm01`, `lowerarm02`,
  `wrist`, four `metacarpal` and fifteen `finger` joints, `pelvis`, `upperleg01`, `upperleg02`,
  `lowerleg01`, `lowerleg02`, `foot`, with `_L` or `_R`), then `head`, `left_eye` and
  `right_eye`. No joint is turned at rest, and no vertex is tied to more than four.
- **What is drawn.** The head; the hands and the feet (`<name>-body`); a `top` and `trousers`.
  What the cloth covers of the body is not in the file. The hands and feet are painted by the
  head's rule (`limbs.py`), on a square of their own: `body.png`, and `body-orm.png` for how
  dull they are. The cloth is made finer and smoothed once, and has a rim where it ends.

The build prints how tall the sleeper stands and what the body weighs, then reads the file back
and checks every mesh, joint and tie against what was worked out.

Beside the file goes `poses.json`: the five ways a sleeper lies, by the engine's names for them
(`back`, `left`, `right`, `front`, `upright`). For each, `turns` gives every joint that turns an
axis times an angle in radians, in the axes the joints above have left it in, and `move` is
added to where the first joint stands to set the sleeper down: lying, on the level of Y = 0 with
the head's joint over the origin; sitting, with the feet on that level, the first joint over the
origin and `seat` the height of the seat. `poses.py` holds the poses and says how they are
written. `npm run assets -- poses sam` works them out again without building anything else.

### A bed

Beside the file goes `bed.gltf` too, in the axes a lying pose sets the sleeper down in: the top
of the mattress at Y = 0, the head's joint over the origin, the feet toward +Z. It holds three
meshes, each with its own plain material:

- `mattress`: a block with rounded edges, 1.4 m by 2.3 m;
- `pillow`: its top as a grid of points a centimetre apart, pressed in where the head lies, and a
  side down to the mattress;
- `duvet`: a cloth 2.2 m by 1.6 m as a grid of points two centimetres apart, laid over the
  sleeper from the shoulders down, hanging down both sides of the mattress, stitched in squares
  and with its edge rolled under.

The pillow and the duvet are built for lying on the back and have a morph target for each other
way of lying (`left`, `right`, `front`), with the same points in the same order, so that a turn
from one way to another can be eased.

Beside the file go three grey pictures, each named in the `extras` of its mesh's node as
`shade`: `mattress-shade.png`, `pillow-shade.png` and `duvet-shade.png`. A picture says how open
each point is to the light that comes from all round, with the sleeper lying there: white where
nothing stands near, darker in a crease and round a head, black under whatever lies on it. It has
four tiles, one under another, for lying on the back, the left, the right and the front. In a
tile of the pillow's or the duvet's there is one pixel for each point of the sheet, and the
sheet's texture coordinates are the middles of those pixels. The mattress's tile has a pixel for
each centimetre of its top, and its corners have the corners of the tile.

`bedding.py` makes all of it by rule, with no cloth simulated: it says how at its top. The build
reads the file back and checks every point of every shape against what was worked out.
`npm run assets -- bed sam` builds the bed again without building anything else.

## A laboratory rat

```sh
uv run --project tools/assets python -m remulator_assets rat
```

builds the rat into `out/sleepers/rat/` from the two files of dm_control's virtual rodent that the
lock file names, `rodent` and `rodent-skin`: its skeleton as MJCF and its skin in MuJoCo's binary
form. No MuJoCo and no Blender is needed. `rodent.py` reads both and says at its top how the one
is fitted to the other. Three files are written:

- `sleeper.gltf` and `sleeper.bin`: the skin, bound to the skeleton's 65 joints at rest, with no
  picture. Each point carries the way its hair lies, as its tangent, and how long its hair is, as
  `_FUR`, in metres. The mesh's node has in its `extras` the places on the head the stage draws
  on, in the skull joint's own space: each eye and the way it faces, each pad of whiskers, the crown
  where an implant's cap sits, and the tip of the nose.
- `poses.json`: the rat crouched awake, curled up in NREM sleep and slack in REM, each as what it
  is, each joint's turn from rest (an axis times an angle in radians, in its parent's axes) and the
  move that sets the rat on Y = 0. A sleeping rat's tail is laid along the floor around it.

The rat faces +Z with its left toward +X, in metres. `npm run pack` packs it with the sleepers.

## Licences

The scripts here are under the repository's licence. They import `bpy`, which is under the GNU
General Public License, version 3 or later: Blender is run by them, and none of its code is copied
into this repository. What Blender produces is not under its licence.

The six sleepers and the rat in `out/packed` are in the repository as the site is sent them. The
sleepers' heads are built from GNM Head 3.0, Copyright 2026 Google LLC, under the Apache License 2.0,
whose text is kept in `app/licences/apache-2.0.txt`; their bodies and what they wear are built from data
under CC0. The rat is built from dm_control's virtual rodent, Copyright 2020 The dm_control Authors,
under the Apache License 2.0. What was changed of each, and the credit each is owed, is in
`docs/assets-ledger.md`.
