# Remulator

A simulator of sleep and dream EEG that runs in the browser. Pick a sleeper, fit a headband, and watch a night of sleep through the eyes of
that one device: what it records, what it misses, and what was really going on underneath.

Everything Remulator shows is simulated. It is a tool for teaching and research. It is not a diagnostic tool and it gives no medical advice.

## How it is put together

One simulated sleeper is the ground truth: a night of sleep worked out from a seed, the same on every machine. A device is a lens on that
night. It decides which signals are picked up, where on the head, through what kind of contact, and with what hardware in the path. The 3D
scene, the traces and the exported files are all views of the same night.

| Folder            | What it holds                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `packages/engine` | The virtual sleeper and the devices. No browser code: it runs in a Worker, in Node and in tests |
| `app`             | The site: the interface and the 3D stage                                                        |
| `tools/validate`  | Python that reads what the engine exports and checks it against published numbers               |
| `docs`            | The decisions made along the way, and a ledger of everything that came from somewhere else      |

## Where it stands

Early. Nothing here makes a signal yet. What exists today:

- the workspace, with one fast check for types, lint, formatting and unit tests
- the engine's public types and its command line, which reads its arguments and says plainly that it cannot make a night yet
- the site's shell: an empty, lit studio drawn with WebGPU (with WebGL 2 where there is none), shown first as a still
- the glass kit the controls will be built from, a plain look for anyone who asks their system for less transparency or more contrast, and a
  page that measures what the glass costs over a moving scene
- the page's security policy, sent as response headers and written into each page
- the validation tool, which prints its table and has no rows yet

## Run it

Node 24 (22.18 or newer works) and npm.

```sh
npm install
npm run dev        # http://localhost:5200
npm run check      # types, lint, formatting, unit tests
npm run build
npm run e2e        # the built site, driven in Chrome
```

The validation tool keeps its own Python environment, managed by [uv](https://docs.astral.sh/uv/):

```sh
npm run validate -- --suite night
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
