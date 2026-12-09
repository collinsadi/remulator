import { describe, expect, it } from 'vitest';
import { createClock, SPEEDS } from '../src/session/clock.ts';
import { createStore } from '../src/session/store.ts';

describe('the clock of a night being played', () => {
  it('stands still until it is played, then runs at its speed', () => {
    const clock = createClock(28800);
    expect(clock.advance(100)).toBe(false);
    expect(clock.time).toBe(0);
    clock.play();
    clock.setSpeed(30);
    expect(clock.advance(100)).toBe(true);
    expect(clock.time).toBeCloseTo(3, 9);
    clock.pause();
    clock.advance(100);
    expect(clock.time).toBeCloseTo(3, 9);
  });

  it('does not leap when the tab was hidden for a while', () => {
    const clock = createClock(28800);
    clock.play();
    clock.advance(60_000);
    expect(clock.time).toBeCloseTo(0.25, 9);
  });

  it('stops at the end of the night, and starts again from the beginning', () => {
    const clock = createClock(100, 99.9);
    clock.play();
    clock.setSpeed(600);
    clock.advance(16);
    expect(clock.time).toBe(100);
    expect(clock.playing).toBe(false);
    clock.play();
    expect(clock.time).toBe(0);
    expect(clock.playing).toBe(true);
  });

  it('jumps where it is told, within the night', () => {
    const clock = createClock(100);
    clock.seek(250);
    expect(clock.time).toBe(100);
    clock.seek(-5);
    expect(clock.time).toBe(0);
    clock.seek(42.5);
    expect(clock.time).toBe(42.5);
    expect(() => clock.setSpeed(0)).toThrow(RangeError);
    expect(SPEEDS[0]).toBe(1);
  });
});

describe('a store', () => {
  it('tells its listeners once for each change, and not at all for none', () => {
    const store = createStore({ playhead: 0, playing: false });
    let told = 0;
    const stop = store.subscribe(() => (told += 1));
    store.set({ playhead: 10, playing: true });
    expect(told).toBe(1);
    expect(store.get()).toEqual({ playhead: 10, playing: true });
    store.set({ playhead: 10 });
    expect(told).toBe(1);
    const before = store.get();
    store.set({ playhead: 11 });
    expect(store.get()).not.toBe(before);
    stop();
    store.set({ playhead: 12 });
    expect(told).toBe(2);
  });
});

describe('what the visitor has set up', () => {
  it('opens on a sleeper of the cast and an ordinary night', async () => {
    const { configOf, firstSetup, hoursInBed, isChanged } = await import('../src/session/setup.ts');
    const setup = firstSetup();
    expect(setup.sleeperId).toBe('sam');
    expect(isChanged(setup)).toBe(false);
    expect(hoursInBed(setup.night)).toBe(8);
    expect(configOf(setup)).toMatchObject({
      seed: 7,
      sleeper: { age: 31, sex: 'male' },
      night: { bedtime: '23:00', alarm: '07:00' },
      events: []
    });
  });

  it('wears a sleeper’s hair another way at a length that hair worn so can have', async () => {
    const { firstSetup, isChanged, withHairWorn, withSleeper } = await import('../src/session/setup.ts');
    const sam = firstSetup();
    expect(sam.profile.hair).toMatchObject({ type: 'coily', style: 'short-crop', lengthCm: 2 });
    // A crop of two centimetres is not locs: worn as locs it is as long as locs usually are, of the same kind and as thick.
    const locs = withHairWorn(sam, 'locs').profile.hair;
    expect(locs).toEqual({ ...sam.profile.hair, style: 'locs', lengthCm: 30 });
    expect(withHairWorn(sam, 'loose').profile.hair.lengthCm).toBe(35);
    expect(withHairWorn(sam, 'shaved').profile.hair.lengthCm).toBeLessThan(0.5);
    expect(isChanged(withHairWorn(sam, 'locs'))).toBe(true);
    // Worn as they came, it is their own again, whatever it was between.
    expect(withHairWorn(withHairWorn(sam, 'locs'), 'short-crop').profile.hair).toEqual(sam.profile.hair);
    expect(isChanged(withHairWorn(withHairWorn(sam, 'locs'), 'short-crop'))).toBe(false);
    // Hair already long enough to be worn so keeps its length.
    const maya = withSleeper(sam, 'maya');
    expect(maya.profile.hair).toMatchObject({ style: 'loose', lengthCm: 40 });
    expect(withHairWorn(maya, 'braids').profile.hair).toEqual({ ...maya.profile.hair, style: 'braids' });
    // And one worn long is cropped to a crop's length.
    expect(withHairWorn(maya, 'short-crop').profile.hair.lengthCm).toBe(3);
  });

  it('makes another night of any change, and keeps what was done only to the same night', async () => {
    const { firstSetup, isChanged, withEvent, withNight, withProfile, withSeed, withSleeper } = await import('../src/session/setup.ts');
    const sound = { kind: 'sound' as const, at: 3600, loudnessDb: 65 };
    const heard = withEvent(firstSetup(), sound);
    expect(heard.events).toEqual([sound]);
    // The original is left as it was: every change gives a new value.
    expect(firstSetup().events).toEqual([]);

    const older = withProfile(heard, { age: 60 });
    expect(older.profile.age).toBe(60);
    expect(older.profile.sex).toBe('male');
    expect(older.events).toEqual([]);
    expect(isChanged(older)).toBe(true);

    expect(withSleeper(older, 'kai')).toMatchObject({ sleeperId: 'kai', profile: { age: 74 }, events: [] });
    expect(isChanged(withSleeper(older, 'sam'))).toBe(false);
    expect(withNight(heard, { bedtime: '22:30' })).toMatchObject({ night: { bedtime: '22:30', alarm: '07:00' }, events: [] });
    expect(withSeed(heard, 12.4)).toMatchObject({ seed: 12, events: [] });
    expect(withSeed(heard, -3).seed).toBe(0);
  });

  it('changes the device without making another night', async () => {
    const { configOf, firstSetup, lensOf, withDevice, withEvent } = await import('../src/session/setup.ts');
    const heard = withEvent(firstSetup(), { kind: 'sound', at: 3600, loudnessDb: 65 });
    const lab = withDevice(heard, 'psg');
    expect(lab.deviceId).toBe('psg');
    // What was done to the night stays: it is the same night, heard another way.
    expect(lab.events).toEqual(heard.events);
    expect(configOf(lab)).toEqual(configOf(heard));
    expect(lensOf(lab)).toMatchObject({ device: 'psg', room: { mainsHz: 50 } });
    expect(lensOf(lab, 'forehead-4').device).toBe('forehead-4');

    // How a band is worn is the band's own: it is kept through what is done to the night, and another band starts as designed.
    const { withFit } = await import('../src/session/setup.ts');
    const loose = withFit(heard, { tension: 0.1 });
    expect(lensOf(loose).fit.tension).toBe(0.1);
    expect(loose.events).toEqual(heard.events);
    expect(lensOf(loose, 'psg').fit.tension).toBe(0.5);
    expect(withDevice(loose, 'frontal-2').fit.tension).toBe(0.5);
  });

  it('puts the band on in the size that fits the sleeper, and keeps its fit within what a band can do', async () => {
    const { firstSetup, fitWithin, isAsDesigned, withFit, withProfile, withSleeper } = await import('../src/session/setup.ts');
    // Sam's head is 58 cm around, Maya's 54.5.
    expect(firstSetup().fit).toEqual({ size: 'L', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 });
    expect(isAsDesigned(firstSetup())).toBe(true);
    const moved = withFit(firstSetup(), { heightMm: 10, tension: 0.8 });
    expect(isAsDesigned(moved)).toBe(false);
    // Another sleeper puts the band on anew; the same sleeper with another head keeps how it sat, in the size that fits.
    expect(withSleeper(moved, 'maya').fit).toEqual({ size: 'S', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 });
    expect(withProfile(moved, { headCircumferenceCm: 56 }).fit).toEqual({ ...moved.fit, size: 'M' });
    expect(withProfile(moved, { age: 40 }).fit).toBe(moved.fit);
    // A size can be worn that does not fit.
    expect(withFit(moved, { size: 'S' }).fit.size).toBe('S');

    expect(fitWithin({ size: 'XXL', heightMm: 400, tiltDeg: -90, turnDeg: 77, tension: 3 })).toEqual({
      size: 'M',
      heightMm: 25,
      tiltDeg: -12,
      turnDeg: 20,
      tension: 1
    });
    expect(withFit(moved, { tension: -2 }).fit.tension).toBe(0);
  });

  it('counts the hours in bed across midnight', async () => {
    const { hoursInBed, ORDINARY_NIGHT } = await import('../src/session/setup.ts');
    expect(hoursInBed({ ...ORDINARY_NIGHT, bedtime: '22:30', alarm: '06:00' })).toBe(7.5);
    expect(hoursInBed({ ...ORDINARY_NIGHT, bedtime: '01:00', alarm: '09:00' })).toBe(8);
    expect(hoursInBed({ ...ORDINARY_NIGHT, bedtime: '23:00', alarm: '23:00' })).toBe(24);
  });
});

describe('a night as a link', () => {
  it('opens the night it was made from', async () => {
    const { linkOf, openLink } = await import('../src/session/link.ts');
    const { firstSetup, withDevice, withEvent, withFit, withNight, withProfile, withSeed, withSleeper } =
      await import('../src/session/setup.ts');
    let setup = withSleeper(firstSetup(), 'ada');
    setup = withProfile(setup, { age: 66, chronotypeHours: -1.25 });
    setup = withNight(setup, { bedtime: '22:15', sleepDebtHours: 4 });
    setup = withSeed(setup, 123456);
    setup = withDevice(setup, 'dry-headband');
    setup = withFit(setup, { tension: 0.2, heightMm: 12 });
    setup = withEvent(setup, { kind: 'sound', at: 3600.5, loudnessDb: 65 });
    setup = withEvent(setup, { kind: 'sound', at: 7210, loudnessDb: 58 });

    const link = linkOf(setup);
    expect(link).toMatch(/^#night=1\.[A-Za-z0-9_-]+$/);
    expect(openLink(link)).toEqual({ setup, view: { time: 0, compare: false }, otherModel: false });
    // Where the sender was looking, and how, travels with it.
    expect(openLink(linkOf(setup, { time: 3612.4, compare: true }))?.view).toEqual({ time: 3612, compare: true });
  });

  it('carries what the sleeper has, what they took and the mask, and drops what it does not know', async () => {
    const { linkOf, openLink } = await import('../src/session/link.ts');
    const { firstSetup, withCondition, withEvent, withMask, withSubstance } = await import('../src/session/setup.ts');
    let setup = withCondition(firstSetup(), 'obstructive-apnea', 2 / 3);
    setup = withCondition(setup, 'bruxism', 1);
    setup = withSubstance(setup, 'alcohol', 2, '22:00');
    setup = withMask(setup, true);
    setup = withEvent(setup, { kind: 'cpap-off', at: 9000 });
    setup = withEvent(setup, { kind: 'apnea', at: 9600 });
    expect(openLink(linkOf(setup))?.setup).toEqual(setup);

    const pack = (value: unknown): string => `#night=1.${btoa(JSON.stringify(value)).replace(/=+$/, '')}`;
    const odd = openLink(
      pack({
        m: 0,
        s: 'sam',
        k: 7,
        d: 'psg',
        h: [
          ['insomnia', 0.5],
          ['a-cold', 1],
          ['narcolepsy', 4],
          ['bruxism', '1']
        ],
        x: [
          ['caffeine', 2, '21:00'],
          ['tea', 1, '21:00'],
          ['alcohol', 2, 'late'],
          ['cannabis', 40, '22:00']
        ],
        q: 'yes'
      })
    );
    expect(odd?.setup).toMatchObject({
      conditions: [{ id: 'insomnia', severity: 0.5 }],
      substances: [{ id: 'caffeine', dose: 2, takenAt: '21:00' }],
      mask: false
    });
  });

  it('is short for a night that is as it comes', async () => {
    const { linkOf, openLink } = await import('../src/session/link.ts');
    const { firstSetup } = await import('../src/session/setup.ts');
    const link = linkOf(firstSetup());
    expect(link.length).toBeLessThan(80);
    expect(openLink(link)?.setup).toEqual(firstSetup());
  });

  it('says when another model made it, and refuses what is not a link', async () => {
    const { linkOf, openLink } = await import('../src/session/link.ts');
    const { firstSetup } = await import('../src/session/setup.ts');
    const pack = (value: unknown): string => `#night=1.${btoa(JSON.stringify(value)).replace(/=+$/, '')}`;
    expect(openLink(pack({ m: -1, s: 'kai', k: 3, d: 'psg' }))).toMatchObject({
      otherModel: true,
      setup: { sleeperId: 'kai', seed: 3, deviceId: 'psg' }
    });
    for (const wrong of ['', '#', '#night=2.e30', '#night=1.not-a-link', linkOf(firstSetup()).slice(0, -6)])
      expect(openLink(wrong)).toBeNull();
    expect(openLink(pack({ m: 0, s: 'nobody', k: 3, d: 'psg' }))).toBeNull();
    expect(openLink(pack({ m: 0, s: 'kai', k: -3, d: 'psg' }))).toBeNull();
    expect(openLink(pack({ m: 0, s: 'kai', k: 3, d: 'a-toaster' }))).toBeNull();
    // What a link says of a sleeper is taken only where it names a trait, with a value of its kind.
    const odd = openLink(
      pack({ m: 0, s: 'kai', k: 3, d: 'psg', p: { age: 'old', sex: 'female', wings: 2, hair: { colour: 'green' } }, n: { bedtime: 7 } })
    );
    expect(odd?.setup.profile).toMatchObject({ age: 74, sex: 'female', hair: { style: 'short-crop' } });
    expect(odd?.setup.profile).not.toHaveProperty('wings');
    expect(odd?.setup.night.bedtime).toBe('23:00');
    // A band is worn in the size that fits unless the link says otherwise, and never further off than a band can go.
    expect(odd?.setup.fit).toEqual({ size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 });
    const worn = openLink(pack({ m: 0, s: 'sam', k: 3, d: 'forehead-4', f: { size: 'S', tension: 9, heightMm: 'high', wings: 1 } }));
    expect(worn?.setup.fit).toEqual({ size: 'S', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 1 });
  });
});
