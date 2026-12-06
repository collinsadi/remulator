# Decisions

What was decided while building Remulator, why, and what else was considered. Each entry stands alone. The newest are at the bottom.

## Node 24, and nothing older than 22.18

6 December 2026

**Decided.** Node 24.20.0 is the pinned version (`.node-version`, and the `volta` field of `package.json`). `engines` accepts 22.18 or newer.

**Why.** The test runner needs Node 22.12 or newer. The engine's command line is TypeScript that Node runs directly, with the types
stripped, which needs 22.18. Node 24 is a long-term-support line, kept up until April 2028, and static hosts build on it.

**Also considered.** Node 22 as the pin: it is already in maintenance. Node 26: it became the newest long-term-support line a few weeks
before this was written. `engines` allows it, and it can become the pin once the toolchain has settled on it.

## Exact versions, and TypeScript 6

6 December 2026

**Decided.** Every dependency is pinned to an exact version, with no ranges. `.npmrc` sets it for new installs and a unit test fails if a
range slips in. TypeScript stays at 6.0.3.

**Why.** A build made next month should be the build made today. TypeScript 7 is out, but the lint tooling in use
(`typescript-eslint` 8.74) supports TypeScript below 6.1 only, and lint that understands types is worth more here than the newer compiler.

**Also considered.** TypeScript 7 with lint that does not read types. It will be taken up when the lint tooling supports it.

## The engine's core gives the same bits on every machine

6 December 2026

**Decided.** A lint rule covers `packages/engine/src`, the command line apart. It refuses the clock, `Math.random`, formatting by locale,
the `**` operator, anything from a browser or from Node, and these functions of `Math`: `sin`, `cos`, `tan`, `asin`, `acos`, `atan`,
`atan2`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`, `exp`, `expm1`, `log`, `log1p`, `log2`, `log10`, `pow`, `cbrt`, `hypot`. A unit
test proves the rule on a sample that breaks it in every way. The engine will carry its own versions of the functions it needs, built from
addition, subtraction, multiplication, division and square root.

**Why.** A night is meant to be the same file, byte for byte, on every machine: that is what lets a link reopen the same night, and what
lets a jump into the middle of a night be tested against playing through to it. The language defines `+ − × ÷` on doubles exactly, and
square root is correctly rounded by every processor. It leaves the functions listed above to each implementation, and browsers differ in
the last bit.

**Also considered.** Using `Math` as it is and testing across browsers: that finds the problem late and leaves no fix short of rewriting.
A WebAssembly kernel: it also gives exact results, and it is kept in reserve for speed, not needed for correctness.

## The stage draws only when something has changed

6 December 2026

**Decided.** The 3D stage is a plain module with a small handle (`invalidate`, `setMotion`, `onFrame`, `capture`, `dispose`). The page hands
it a canvas; nothing in it decides what to show. It is drawn with three.js r187 and its WebGPU renderer, which falls back to WebGL 2. A
frame is drawn only when something asks for one, and never while the scene is at rest. The library loads apart from the page. The page
shows a still at once, and the live scene fades in over it.

The still is drawn by the live scene itself (`npm run poster`), 2.4 times as wide as it is tall. The camera keeps its vertical field of
view in any window narrower than that and its horizontal one in any window wider, so the still, cropped to cover a window, is what the
camera sees in it. The end-to-end run compares the two.

Where a browser has no WebGPU, the renderer is told to use WebGL 2 from the start. Asking for WebGPU first and falling back logs a warning,
and the page is held to an empty console.

**Why.** A laptop without a fan throttles under a scene that redraws for no reason. A still that is taken from the scene cannot drift away
from it. A page that is usable before a megabyte of 3D code arrives is a faster page.

**Also considered.** A React renderer for three.js: it puts a second reconciler on the path of every frame, for a scene the interface does
not need to describe. A poster painted by hand: it would have to be kept in step with the scene by eye.

## Controls are built with Liquid Glass UI

6 December 2026

**Decided.** The controls (buttons, groups of buttons, tabs, sliders, switches, menus, the slide control) are built with Liquid Glass UI.
The kit is not a package: its folder is copied into `app/src/components/liquid-glass` at a pinned commit and is never edited. It is left
out of lint and formatting, and checked for types only. To update it, the whole folder is copied again at a new commit. With it come
Tailwind CSS v4, in place of hand-written stylesheets, and the UI SDK library for keyboard, focus and ARIA, at the exact version the kit
pins.

Panels that hold data (traces, tables, readouts) are not glass. They are plain elements on an opaque or frosted ground, which is also the
kit's own rule.

**Why.** The kit draws real refracting glass with spring physics, puts real buttons, sliders and dialogs underneath it, follows reduced
motion throughout, and stops drawing completely when nothing moves. Its look lives in exact shader constants and spring values, which is
why it is copied verbatim and customised only through props and classes.

**What it costs.** Every module of the kit, with the part of the behaviour library it uses, is 73 kB gzipped, loaded as it is needed. The
kit and its behaviour library are both young, so the keyboard and the accessibility checks are run on every screen with the glass on and
with it off.

**Also considered.** Glass made with CSS `backdrop-filter`: cheaper, with blur but no refraction. It remains as the plain look, below.

## The glass reads a copy of the scene

6 December 2026

**Decided.** Under the 3D scene lies a plain 2D canvas. Each finished frame is copied into it, in the same task that drew the frame, at one
copy pixel for each CSS pixel. The glass kit reads that copy; the scene's own canvas is marked for the kit to skip. Glass that floats over
the scene repaints while the scene is moving and is left alone while it rests. With the plain look on, no copy is made.

**Why.** The kit bends a picture of the page that it paints itself, canvases included. A canvas drawn with WebGPU holds its picture only
until the frame has been shown: read at any other moment, it is empty. The copy is always readable.

**Measured.** An Apple M4 laptop without a fan, Chrome 157, WebGPU, a window of 1440 × 900 at two device pixels for each CSS pixel, six
glass surfaces (a dock, a transport bar, four round buttons) over a scene that never stops moving, 30 seconds each:

| Controls                      | Frames a second | Frame time, 95th centile | Script time a frame, mean (95th centile) |
| ----------------------------- | --------------- | ------------------------ | ---------------------------------------- |
| None                          | 60.0            | 17.7 ms                  | 0.70 ms (1.00)                           |
| Plain look                    | 60.0            | 17.7 ms                  | 0.66 ms (0.90)                           |
| Glass, not repainting         | 60.0            | 17.6 ms                  | 0.61 ms (0.80)                           |
| Glass, repainting every frame | 60.0            | 17.6 ms                  | 1.29 ms (2.20)                           |

`npm run bench:glass` repeats the measurement.

**Also considered.** Tinted glass, which reads no backdrop: it is the fallback for a machine that cannot afford the repaint. Drawing the
glass inside the 3D renderer: that is a second implementation of the glass to keep in step with the kit.

## A plain look for anyone who asks for less glass

6 December 2026

**Decided.** Before anything is drawn, the site looks at three settings of the visitor's system (`prefers-reduced-transparency: reduce`,
`prefers-contrast: more`, `forced-colors: active`) and at the visitor's own choice, kept in the browser. If any asks for it, the glass kit
is kept from getting a drawing context. Each of its components then keeps the plain CSS look it was written to fall back to, and the site's
own styles make every such surface opaque, with an edge. The visitor's choice wins over the system in both directions.

**Why.** The kit follows reduced motion, but it takes no notice of those three settings, and once its glass draws it hides the element's
own background and border. A control could lose its edge exactly where an edge was asked for.

**Also considered.** Editing the kit to read the settings: that breaks the rule that the copy is verbatim, and every update would undo it.
Switching the glass off control by control: only the kit's lowest layer has such a switch, and the packaged components do not pass it on.

## One policy for the page, sent as headers and written into it

6 December 2026

**Decided.** What the built site may load and talk to is one list in `app/policy.ts`. It is sent as response headers by the host
(`vercel.json` is written from it) and by the local preview, and it is written into each built page. Scripts come from the site itself
and nowhere else, with nothing inline and nothing evaluated. The page may send requests only to itself; an origin is added when a feature
needs it, with a test. A unit test compares the host's configuration with the list, and the end-to-end run checks the header and the page.

The glass kit adds its styles to the page as inline blocks. Each is allowed by the hash of its exact contents, collected from the built
pages by `npm run policy`. The end-to-end run fails if a page holds a style block that the policy does not name.

**Why.** A policy written into a page governs the page, but a Worker takes its policy from the response that delivered its script. The
engine will run in a Worker, so the header is the copy that counts there; the copy in the page keeps a build on any other static host
covered. The kit's style blocks are constants, so a hash names each one exactly.

**Also considered.** Allowing all inline styles: it is simpler, and it gives away the protection for the one kind of injection the kit
makes easy to rule out. A nonce: a static host cannot mint one for each response.

## Inter Tight, served by the site

6 December 2026

**Decided.** The typeface is Inter Tight, as a variable font served from the site itself. No font, script or style is requested from
another origin.

**Why.** It is the typeface of the Duet site, and a page that asks no third party for anything leaks nothing about its visitors.

**Also considered.** Onest, the typeface of the Duet app.
