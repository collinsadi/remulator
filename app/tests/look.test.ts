import { describe, expect, it } from 'vitest';
import { FIRST_SHOT, shotOf } from '../src/look/shot.ts';

describe('a shot, read from an address', () => {
  it('is the first shot when the address says nothing', () => {
    expect(shotOf('')).toEqual(FIRST_SHOT);
  });

  it('takes the asset, the faces, the gaze, the turn of the head and the place of the camera', () => {
    const shot = shotOf(
      '?asset=sam/head.gltf&face=wink_left:0.5,happy&gaze=25,-10&turn=-30,5&pose=left&hair=coily,short-crop,0.8,2&view=40,10,0.8&aim=0.07,0.27,0.02&sites=1&flat=1.3&light=raking&clock=2.5&lamp=0.4&lids=0&webgl=1'
    );
    expect(shot).toEqual({
      asset: 'sam/head.gltf',
      faces: { wink_left: 0.5, happy: 1 },
      gaze: [25, -10],
      turn: [-30, 5],
      pose: 'left',
      hair: { type: 'coily', style: 'short-crop', density: 0.8, lengthCm: 2 },
      view: [40, 10, 0.8],
      aim: [0.07, 0.27, 0.02],
      sites: true,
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
});
