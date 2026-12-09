import { describe, expect, it } from 'vitest';
import { AWAKE } from '../src/stage/binding.ts';
import { VIEWS, roomOf } from '../src/stage/framing.ts';
import { FIRST_SHOT, SHOTS, shotOf } from '../src/look/shot.ts';

describe('a shot, read from an address', () => {
  it('is the first shot when the address says nothing', () => {
    expect(shotOf('')).toEqual(FIRST_SHOT);
  });

  it('takes the asset, the faces, the gaze, the turn of the head and the place of the camera', () => {
    const shot = shotOf(
      '?asset=sam/head.gltf&face=wink_left:0.5,happy&gaze=25,-10&turn=-30,5&tilt=8&breath=0.5,1&flush=0.7&limb=0.5&mask=1&inside=spindle&pose=left&hair=coily,short-crop,0.8,2&view=40,10,0.8&aim=0.07,0.27,0.02&place=face&orbit=-20,5,1.2&band=forehead-4&fit=5,-3,8&sites=1&through=1&flat=1.3&light=raking&clock=2.5&lamp=0.4&lids=0&webgl=1'
    );
    expect(shot).toEqual({
      asset: 'sam/head.gltf',
      faces: { wink_left: 0.5, happy: 1 },
      gaze: [25, -10],
      turn: [-30, 5],
      tilt: 8,
      breath: [0.5, 1],
      flush: 0.7,
      limb: 0.5,
      inside: 'spindle',
      pose: 'left',
      hair: { type: 'coily', style: 'short-crop', density: 0.8, lengthCm: 2 },
      view: [40, 10, 0.8],
      aim: [0.07, 0.27, 0.02],
      place: 'face',
      orbit: [-20, 5, 1.2],
      band: 'forehead-4',
      fit: [5, -3, 8],
      mask: true,
      sites: true,
      through: true,
      flat: 1.3,
      light: 'raking',
      clock: 2.5,
      lamp: 0.4,
      lids: false,
      webgl: true
    });
  });

  it('keeps a weight between nothing and all of a face', () => {
    expect(shotOf('?face=happy:3,squint:-1').faces).toEqual({ happy: 1, squint: 0 });
  });

  it('shows only files from the folder the asset build writes to', () => {
    for (const asset of ['../secret.glb', '/etc/passwd', 'https://example.org/a.glb', 'a/../../b.glb', 'head.glb', 'a b/c.glb']) {
      expect(shotOf(`?asset=${encodeURIComponent(asset)}`).asset).toBe(FIRST_SHOT.asset);
    }
  });

  it('falls back, part by part, on what it cannot read', () => {
    const shot = shotOf('?gaze=left&view=1,2&turn=3,4&aim=1,2&sites=yes&flat=-2');
    expect(shot.gaze).toEqual(FIRST_SHOT.gaze);
    expect(shot.view).toEqual(FIRST_SHOT.view);
    expect(shot.turn).toEqual([3, 4]);
    expect(shot.aim).toBeNull();
    expect(shot.sites).toBe(false);
    expect(shot.flat).toBeNull();
    expect(shot.light).toBe('studio');
    expect(shotOf('?light=moon').light).toBe('moon');
    expect(shotOf('?light=noon').light).toBe('studio');
    // An hour is one of a day's, and a lamp is on by a share of all it gives: anything else is no hour, and a lamp as far on as it goes.
    expect([shot.clock, shot.lamp]).toEqual([null, 0]);
    expect([shotOf('?clock=24').clock, shotOf('?clock=-1').clock, shotOf('?clock=dawn').clock, shotOf('?clock=0').clock]).toEqual([
      null,
      null,
      null,
      0
    ]);
    expect([shotOf('?lamp=3').lamp, shotOf('?lamp=-2').lamp, shotOf('?lamp=on').lamp]).toEqual([1, 0, 0]);
    expect(shot.lids).toBe(true);
    // A pose is a plain word, the name of one in the file of poses: anything else is no pose.
    expect(shot.pose).toBeNull();
    expect(shotOf('?pose=../back').pose).toBeNull();
    expect(shotOf('?pose=upright').pose).toBe('upright');
    // Hair is the cast's unless the address says none, or says all four things of it.
    expect(shot.hair).toBe('cast');
    expect(shotOf('?hair=none').hair).toBe('none');
    expect(shotOf('?hair=coily,short-crop').hair).toBe('cast');
    expect(shotOf('?hair=frizzy,short-crop,0.5,2').hair).toBe('cast');
    expect(shotOf('?hair=straight,loose,2,40').hair).toBe('cast');
  });

  it("stands the camera at one of the site's own places, turned by hand, where it is asked to", () => {
    expect([shotOf('?place=eyes').place, shotOf('?place=bed').place, shotOf('?place=roof').place, shotOf('').place]).toEqual([
      'eyes',
      'bed',
      null,
      null
    ]);
    expect(shotOf('?orbit=30,-5,0.8').orbit).toEqual([30, -5, 0.8]);
    // A camera is some number of times nearer, and never no times: an orbit that says otherwise is no orbit.
    expect([shotOf('?orbit=30,-5,0').orbit, shotOf('?orbit=30,-5').orbit, shotOf('?orbit=round').orbit]).toEqual([
      [0, 0, 1],
      [0, 0, 1],
      [0, 0, 1]
    ]);
    expect(shotOf('?light=room').light).toBe('room');
  });

  it('puts a band on the sleeper where it is asked to, worn as it is said to be', () => {
    expect(shotOf('?band=frontal-2').band).toBe('frontal-2');
    expect([shotOf('').band, shotOf('?band=../psg').band, shotOf('?band=Forehead 4').band]).toEqual([null, null, null]);
    expect(shotOf('?band=forehead-4&fit=12,0,-9').fit).toEqual([12, 0, -9]);
    // A fit is three numbers: anything else is the band as it was designed to sit.
    expect([shotOf('?fit=12').fit, shotOf('?fit=high,0,0').fit, shotOf('').fit]).toEqual([
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0]
    ]);
  });

  it('knows the six standard shots by name, three in each room', () => {
    expect(Object.keys(SHOTS)).toEqual(['fitting-room', 'band', 'eyes', 'bed-at-night', 'sleeping-face', 'face-at-dawn']);
    const shots = Object.keys(SHOTS).map((name) => shotOf(`?shot=${name}`));
    for (const shot of shots) {
      // Each is of a whole sleeper, posed, from one of the camera's own places in the room the pose belongs to.
      expect(shot.asset).toMatch(/^sleepers\/[a-z]+\/sleeper\.gltf$/);
      expect(shot.place).not.toBeNull();
      expect(roomOf(shot.place!)).toBe(shot.pose === 'upright' ? 'studio' : 'bedroom');
      // The sleeper wears the first band of the catalogue, as it was designed to sit.
      expect(shot.band).toBe('forehead-4');
      expect(shot.fit).toEqual([0, 0, 0]);
    }
    // The fitting room's three are in its own light, with the eyes open as an awake sitter's are.
    for (const shot of shots.slice(0, 3)) {
      expect(shot.light).toBe('room');
      expect(shot.clock).toBeNull();
      expect(shot.faces).toEqual(AWAKE.faces);
    }
    expect(shots.slice(0, 3).map((shot) => shot.place)).toEqual(['seated', 'side', 'eyes']);
    // The first is at three-quarter view, from the lamp's side, and drawn back to take in the sitter.
    expect(Math.abs(shots[0]!.orbit[0])).toBeGreaterThan(25);
    expect(Math.abs(shots[0]!.orbit[0])).toBeLessThan(55);
    expect(shots[0]!.orbit[2]).toBeLessThan(1);
    // The bedroom's three are by the clock, asleep: the bed and the face in the night, and the same face at dawn.
    for (const shot of shots.slice(3)) expect(shot.faces).toEqual({ eyes_closed: 1 });
    expect(shots.slice(3).map((shot) => shot.place)).toEqual(['bed', 'face', 'face']);
    expect(shots[3]!.clock).toBe(shots[4]!.clock);
    expect(shots[4]!.clock).toBeLessThan(4);
    expect(shots[5]!.clock).toBeGreaterThan(5.5);
    expect(shots[5]!.clock).toBeLessThan(7.5);
    expect({ ...shots[5]!, clock: 0 }).toEqual({ ...shots[4]!, clock: 0 });
    for (const place of [...VIEWS.studio, ...VIEWS.bedroom]) expect(shotOf(`?place=${place}`).place).toBe(place);
  });

  it('takes what an address says over what the shot it names says, and a name it does not know for nothing', () => {
    const shot = shotOf('?shot=eyes&gaze=20,0&orbit=10,0,1.5&asset=sleepers/kai/sleeper.gltf');
    expect(shot.place).toBe('eyes');
    expect(shot.gaze).toEqual([20, 0]);
    expect(shot.orbit).toEqual([10, 0, 1.5]);
    expect(shot.asset).toBe('sleepers/kai/sleeper.gltf');
    expect(shotOf('?shot=selfie')).toEqual(FIRST_SHOT);
    expect(shotOf('?shot=toString')).toEqual(FIRST_SHOT);
  });
});
