// A laboratory rat, as a sleeper of another kind: its day of wake and sleep from lights-on, its
// signals, the implant they are recorded through, and its day as a laboratory's rules score it. It is
// reached through its own entry, so that a page that makes no rat carries none of it.

export { ratDay, type RatDay, type RatDayOptions } from './day.ts';
export { RAT_EPOCH, RAT_STAGE_NAMES, ratStages, ratStagesCsv, ratTruthCsv, type RatStages } from './hypnogram.ts';
export { beatsBetween, ratEvents, type RatEvents } from './events.ts';
export { ratBodyAt, ratBodySource, type RatBody, type RatBodySource } from './body.ts';
export {
  createRatSignals,
  RAT_BLOCK,
  RAT_FS,
  RAT_SLOW_BAND,
  RAT_THETA_BAND,
  type RatBlock,
  type RatSecond,
  type RatSignals
} from './signals.ts';
export {
  RAT_IMPLANTS,
  ratImplantById,
  recordRat,
  tetheredImplant,
  type RatChannel,
  type RatImplant,
  type RatRecording
} from './implant.ts';
export { RAT_TOPICS, ratImplantFromFile } from './implant-file.ts';
export { ratTugs, type RatTugs } from './tether.ts';
export { ratFile, type RatFile, type RatFileOptions } from './file.ts';
export { ratMarks, type RatMark } from './marks.ts';
// The version of the model, which a link to a day carries as a link to a night does.
export { MODEL_VERSION } from '../version.ts';
export { RAT_REASONS, ratEvidence, ratEvidenceJson, ratScoredCsv, scoreRat, type RatEvidence, type RatScore } from './score.ts';
