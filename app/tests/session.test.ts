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
  });

  it('counts the hours in bed across midnight', async () => {
    const { hoursInBed, ORDINARY_NIGHT } = await import('../src/session/setup.ts');
    expect(hoursInBed({ ...ORDINARY_NIGHT, bedtime: '22:30', alarm: '06:00' })).toBe(7.5);
    expect(hoursInBed({ ...ORDINARY_NIGHT, bedtime: '01:00', alarm: '09:00' })).toBe(8);
    expect(hoursInBed({ ...ORDINARY_NIGHT, bedtime: '23:00', alarm: '23:00' })).toBe(24);
  });
});
