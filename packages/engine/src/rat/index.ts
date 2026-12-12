// A laboratory rat, as a sleeper of another kind: its day of wake and sleep from lights-on, and its
// signals. It is reached through its own entry, so that a page that makes no rat carries none of it.

export { ratDay, type RatDay, type RatDayOptions } from './day.ts';
export { RAT_EPOCH, RAT_STAGE_NAMES, ratStages, ratStagesCsv, ratTruthCsv, type RatStages } from './hypnogram.ts';
export { beatsBetween, ratEvents, type RatEvents } from './events.ts';
export { createRatSignals, RAT_BLOCK, RAT_FS, type RatBlock, type RatSignals } from './signals.ts';
