// A shot of the rat's cage, for judging it: drawn by the cage's own stage, as the rat's bench draws
// it, with the whole window free. The same address always gives the same picture.
//
//   look.html?cage                          lit, with a tether, from where the bench puts the camera
//   look.html?cage&light=0                  in the dark, by the red lamp
//   look.html?cage&tether=0                 standing on the receiver of a telemetered implant
//   look.html?cage&turn=round,high,near     the camera turned from its place, as a hand turns it
//   look.html?cage&webgl                    drawn with WebGL 2
import './look.css';
import { createCageStage } from '../stage/cage-stage';

const canvas = document.querySelector<HTMLCanvasElement>('#look')!;
const asked = new URLSearchParams(location.search);
/** A number the address gives, or what it is where the address gives none. */
const number = (name: string, otherwise: number): number => {
  const value = Number(asked.get(name));
  return asked.has(name) && Number.isFinite(value) ? value : otherwise;
};

const stage = await createCageStage({ canvas, forceWebGL: asked.has('webgl'), tier: 'finest' });
stage.setFree(null);
stage.setLight(number('light', 1), true);
stage.setTethered(number('tether', 1) === 1);
const [round = 0, high = 0, near = 1] = (asked.get('turn') ?? '').split(',').map(Number);
if (round || high || near !== 1) stage.turn({ round, high, near });
stage.invalidate();

// The camera goes to where it is turned over a few frames: the picture is the one it comes to rest at.
let before = -1;
while (stage.framesDrawn === 0 || stage.framesDrawn !== before) {
  before = stage.framesDrawn;
  await new Promise((done) => setTimeout(done, 300));
}
document.body.dataset.ready = stage.backend;
