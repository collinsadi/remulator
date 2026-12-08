import { describe, expect, it } from 'vitest';
import { LAMP, LATITUDE, NOON, daylightAt, lampAt, openedFor } from '../src/stage/daylight.ts';

const RADIANS = Math.PI / 180;
const long = (vector: readonly number[]): number => Math.hypot(...vector);

describe('the light through the bedroom window, by the clock', () => {
  it('has the sun highest at noon, toward the window, and as far below the horizon at midnight', () => {
    const noon = daylightAt(NOON);
    expect(noon.sun).toBeCloseTo(90 - LATITUDE);
    // The window is at -X and looks toward where the sun passes.
    expect(noon.toward[0]).toBeCloseTo(-Math.sin(LATITUDE * RADIANS));
    expect(noon.toward[1]).toBeCloseTo(Math.cos(LATITUDE * RADIANS));
    expect(noon.toward[2]).toBeCloseTo(0);
    expect(daylightAt(NOON + 12).sun).toBeCloseTo(LATITUDE - 90);
    expect(daylightAt(NOON - 6).sun).toBeCloseTo(0);
    expect(daylightAt(NOON + 6).sun).toBeCloseTo(0);
  });

  it('has the sun come up beyond the head of the bed and go down beyond its foot', () => {
    // The head of the bed is toward -Z, and that way is east.
    expect(daylightAt(NOON - 5.5).toward[2]).toBeLessThan(-0.9);
    expect(daylightAt(NOON + 5.5).toward[2]).toBeGreaterThan(0.9);
    for (const hour of [7, 9, 12, 15, 18]) {
      const day = daylightAt(hour);
      expect(day.sun).toBeGreaterThan(0);
      expect(day.toward[1]).toBeGreaterThan(0);
      expect(long(day.toward)).toBeCloseTo(1);
    }
  });

  it('has the full moon where the sun was twelve hours before', () => {
    for (const hour of [20, 22, 0.5, 2.5, 4]) {
      const night = daylightAt(hour);
      const day = daylightAt((hour + 12) % 24);
      expect(night.sun).toBeLessThan(0);
      expect(night.toward[0]).toBeCloseTo(day.toward[0]);
      expect(night.toward[1]).toBeCloseTo(day.toward[1]);
      expect(night.toward[2]).toBeCloseTo(day.toward[2]);
      // The way to it is up: what it lights, it lights from above.
      expect(night.toward[1]).toBeGreaterThan(0);
    }
    // Early in the night the moon is beyond the head of the bed, and its light falls toward the feet.
    // In the small hours it is beyond the feet, and its light reaches the pillow.
    expect(daylightAt(23).toward[2]).toBeLessThan(-0.3);
    expect(daylightAt(2.5).toward[2]).toBeGreaterThan(0.4);
  });

  it('lights the night blue and the morning warm, and nothing while neither is up', () => {
    const night = daylightAt(1).beam;
    expect(night.strength).toBeGreaterThan(1);
    expect(night.colour[2]).toBeGreaterThan(night.colour[0] + 0.2);
    const morning = daylightAt(NOON - 5).beam;
    expect(morning.strength).toBeGreaterThan(night.strength);
    expect(morning.colour[0]).toBeGreaterThan(morning.colour[2] + 0.2);
    // At the moment the one goes down and the other comes up, the beam is out: it can change sides unseen.
    expect(daylightAt(NOON - 6).beam.strength).toBeCloseTo(0, 6);
    expect(daylightAt(NOON + 6).beam.strength).toBeCloseTo(0, 6);
    // The moon pales before the sun is up: the grey before dawn has no beam in it at all.
    expect(daylightAt(NOON - 6.4).beam.strength).toBe(0);
    expect(daylightAt(NOON - 7.5).beam.strength).toBeGreaterThan(0);
  });

  it('brightens the sky from night through the grey before dawn to morning, and closes the lens as it does', () => {
    const hours = [2, NOON - 7, NOON - 6.5, NOON - 6, NOON - 5.5];
    const skies = hours.map((hour) => daylightAt(hour));
    for (let later = 1; later < skies.length; later += 1) {
      expect(skies[later]!.sky.strength).toBeGreaterThan(skies[later - 1]!.sky.strength);
      expect(skies[later]!.exposure).toBeLessThanOrEqual(skies[later - 1]!.exposure);
    }
    expect(skies[0]!.sky.strength).toBeLessThan(0.1);
    expect(skies.at(-1)!.sky.strength).toBeGreaterThan(1);
    // A night sky is blue. A morning sky is nearly white.
    expect(skies[0]!.sky.colour[2]).toBeGreaterThan(2 * skies[0]!.sky.colour[0]);
    const pale = skies.at(-1)!.sky.colour;
    expect(Math.max(...pale) - Math.min(...pale)).toBeLessThan(0.2);
  });

  it('makes no jump anywhere in a night', () => {
    // Minute by minute from early evening to mid-morning.
    let before = daylightAt(19);
    for (let minute = 1; minute <= 15 * 60; minute += 1) {
      const now = daylightAt((19 + minute / 60) % 24);
      // (The sun takes an hour to come up: no minute of that brings in more than a fortieth of its light.)
      expect(Math.abs(now.beam.strength - before.beam.strength)).toBeLessThan(0.25);
      expect(Math.abs(now.sky.strength - before.sky.strength)).toBeLessThan(0.03);
      expect(Math.abs(now.exposure - before.exposure)).toBeLessThan(0.02);
      for (const channel of [0, 1, 2]) expect(Math.abs(now.sky.colour[channel]! - before.sky.colour[channel]!)).toBeLessThan(0.02);
      // Where the beam is to be seen, the thing it comes from moves across the sky and never leaps.
      if (now.beam.strength > 0 && before.beam.strength > 0)
        expect(long(now.toward.map((value, axis) => value - before.toward[axis]!))).toBeLessThan(0.006);
      before = now;
    }
  });

  it('is the same for the same hour, and goes round with the day', () => {
    expect(daylightAt(3.25)).toEqual(daylightAt(3.25));
    expect(daylightAt(27.25).sun).toBeCloseTo(daylightAt(3.25).sun);
  });
});

describe('the bedside lamp', () => {
  it('is on as a night begins, and goes out as it gets under way', () => {
    expect(lampAt(0)).toBe(1);
    expect(lampAt(LAMP.on)).toBe(1);
    expect(lampAt(LAMP.on + LAMP.fades)).toBe(0);
    expect(lampAt(3600)).toBe(0);
    const levels = Array.from({ length: 21 }, (_, step) => lampAt(LAMP.on + (step / 20) * LAMP.fades));
    expect(levels.every((level, step) => step === 0 || level <= levels[step - 1]!)).toBe(true);
    expect(lampAt(LAMP.on + LAMP.fades / 2)).toBeCloseTo(0.5);
  });
});

describe('the lens, for a face looked at from close', () => {
  it('opens further the darker the room is, and no further by day', () => {
    const [night, dawn, day] = [daylightAt(1), daylightAt(6.2), daylightAt(12.5)].map((light) => openedFor(light.exposure));
    expect(night).toBeCloseTo(1.45);
    expect(day).toBe(1);
    expect(dawn).toBeGreaterThan(day);
    expect(dawn).toBeLessThan(night);
    // Whatever a room is given, the lens is never closed for a face, and never opened beyond that.
    expect([openedFor(0.2), openedFor(9)]).toEqual([1, 1.45]);
  });

  it('opens further for a dark face than for a pale one, at any hour', () => {
    const day = daylightAt(12.5).exposure;
    const night = daylightAt(1).exposure;
    // A face of which nothing is known is taken for a pale one.
    expect(openedFor(day, 0.4)).toBe(openedFor(day));
    expect(openedFor(day, 0.06)).toBeCloseTo(1.65);
    expect(openedFor(night, 0.06)).toBeCloseTo(2.1);
    // Between the palest and the darkest it goes by degrees, and no further than either.
    expect(openedFor(day, 0.2)).toBeGreaterThan(openedFor(day, 0.3));
    expect(openedFor(day, 0.2)).toBeLessThan(openedFor(day, 0.1));
    expect(openedFor(day, 0.01)).toBe(openedFor(day, 0.06));
    expect(openedFor(day, 0.9)).toBe(1);
  });

  it('opens by degrees through a night, as the room does', () => {
    let before = openedFor(daylightAt(0).exposure);
    for (let minute = 1; minute <= 24 * 60; minute += 1) {
      const now = openedFor(daylightAt(minute / 60).exposure);
      expect(Math.abs(now - before)).toBeLessThan(0.02);
      before = now;
    }
  });
});
