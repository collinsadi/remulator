import { describe, expect, it } from 'vitest';
import { KIT_NIGHTS, kitConfig } from '../src/export/kit.ts';
import { eventsCsv, stagesCsv } from '../src/export/tables.ts';
import { createNight } from '../src/night.ts';

describe('a night as tables', () => {
  // The kit's second night: a sleeper with apnea, so that the breathing events are there to list.
  const config = kitConfig(KIT_NIGHTS[1]!);
  const night = createNight(config);
  const text = eventsCsv(night);
  const lines = text.trim().split('\n');
  const rows = lines.slice(1).map((line) => line.split(','));

  it('lists every event but the beats of the heart and the breaths, in time order', () => {
    expect(lines[0]).toBe('id,kind,start_s,duration_s,clock,values');
    const kinds = new Set(rows.map((row) => row[1]));
    expect(kinds.has('heartbeat')).toBe(false);
    expect(kinds.has('breath')).toBe(false);
    for (const kind of ['spindle', 'k-complex', 'arousal', 'apnea']) expect(kinds.has(kind), kind).toBe(true);
    for (let i = 1; i < rows.length; i += 1) expect(Number(rows[i]![2])).toBeGreaterThanOrEqual(Number(rows[i - 1]![2]));
    expect(new Set(rows.map((row) => row[0])).size).toBe(rows.length);
  });

  it('gives each event six fields: a time of day, and its numbers by name', () => {
    for (const row of rows) {
      expect(row).toHaveLength(6);
      expect(row[4]).toMatch(/^\d{2}:\d{2}:\d{2}$/);
      for (const pair of row[5]!.split(' ').filter(Boolean)) expect(pair).toMatch(/^[a-zA-Z]+=(-?\d+(\.\d+)?|[a-z-]+)?$/);
    }
    const arousals = rows.filter((row) => row[1] === 'arousal');
    expect(arousals.every((row) => /\bscored=[01]\b/.test(row[5]!))).toBe(true);
    // A number that stands for something is its word, as the engine names it.
    expect(arousals.every((row) => /\bcause=[a-z-]+\b/.test(row[5]!))).toBe(true);
    const breathing = rows.filter((row) => row[1] === 'apnea' || row[1] === 'hypopnea');
    expect(breathing.length).toBeGreaterThan(0);
    expect(breathing.every((row) => /\bkind=(obstructive|central|mixed|hypopnea|central-hypopnea)\b/.test(row[5]!))).toBe(true);
  });

  it('is the same text every time, with no number that is not one', () => {
    expect(eventsCsv(createNight(config))).toBe(text);
    expect(text).not.toMatch(/NaN|Infinity/);
  });

  it('starts the hypnogram at lights out, an epoch a row', () => {
    const stages = stagesCsv(night).trim().split('\n');
    expect(stages[0]).toBe('epoch,start_s,clock,stage,rule');
    expect(stages).toHaveLength(night.score.labels.stages.length + 1);
    expect(stages[1]).toMatch(new RegExp(`^1,0,${config.night.bedtime}:00,`));
  });
});
