// The virtual sleeper. Nothing in this package touches a browser or a file: the same code runs in a
// Worker, in Node and in tests.

export type * from './types.ts';
export { createNight, EVENT_KINDS, portableScore, viewNight } from './night.ts';
export type { NightView } from './night.ts';
export type { Score } from './score/score.ts';
export { CORTEX_PATCHES, emptyBrain } from './brain.ts';
export { bodyAt } from './body.ts';
export { breathFullness } from './synth/body-sources.ts';
export { APNEA, CAUSE, HEARD } from './score/drivers.ts';
export { REASONS } from './score/labels.ts';
export { PEOPLE, RAT, SPECIES, stageNames, stageNumbers } from './species.ts';
export type { Species, SpeciesStage, StageNames, StageNumbers } from './species.ts';
export type { EngineNight } from './night.ts';
export { CATALOGUE, DEVICES, deviceById } from './devices.ts';
export { AS_DESIGNED, fitFor, isWorn, landing, SIZES, sizeFor } from './lens/fit.ts';
export { landings, type Landing } from './lens/landings.ts';
export { SITE_NAMES, siteDirections, type SiteName } from './head/sites.ts';
export { scalpRadiusOf } from './head/sphere.ts';
export type { Vec3 } from './head/vector.ts';
export { CAST, castMember, type CastMember } from './model/cast.ts';
export { averageSleeper } from './model/sleeper.ts';
export { debtAfter, nightAfter } from './model/nights.ts';
export { CONDITION_IDS, groupsOf, maskWorn, SUBSTANCE_IDS } from './model/causes.ts';
export type { GroupCourse } from './model/causes.ts';
export { CLAIMS, GROUP_IDS, GROUPS, MISSING, NOT_SHOWN, TEACHING_MODEL } from './model/mechanisms.ts';
export type { Claim, Firmness, Group, Missing } from './model/mechanisms.ts';
export { summarize, summarizeBreathing, summarizeSigns } from './score/summary.ts';
export type { BreathingSummary, NightSigns, NightSummary } from './score/summary.ts';
export type { Channel, ChannelKind, Device, Place } from './lens/device.ts';
export { bitsFor, LIGHTS, OPTIC_PLACES, SENSOR_KINDS, SENSOR_STREAMS } from './sensors/sensor.ts';
export type { Axis, Light, OpticPlace, Sensor, SensorKind, SensorStreamId } from './sensors/sensor.ts';
export type { SensorLens } from './sensors/lens.ts';
export { pulseRatio730, ratioAt, saturationFor } from './sensors/optics.ts';
export { parameters } from './params/index.ts';
export type { Parameter, ParameterSource } from './params/index.ts';

export { MODEL_VERSION } from './version.ts';
export { fingerprint } from './selfcheck.ts';
export { recordNight, annotationsOf, formatFor } from './export/recording.ts';
export type { Recording, RecordingOptions } from './export/recording.ts';
export { evidenceOf, type Evidence } from './export/evidence.ts';
export { deviceReportOf, type DeviceReport } from './export/device-report.ts';
export { truthOf } from './export/truth.ts';
export type { Truth, TruthTable } from './export/truth.ts';
export { readScenario, SCENARIO_SCHEMA, type Scenario } from './export/scenario.ts';
export { annotationsCsv, eventsCsv, stagesCsv } from './export/tables.ts';
export {
  BRIDGE_ADDRESS,
  decodeBlock,
  encodeBlock,
  LOUDEST_CUE_DB,
  readBridgeMessage,
  STREAM_PROTOCOL,
  streamsOf
} from './stream/protocol.ts';
export type { BridgeMessage, CueOutcome, CueRequest, DeviceDescription, PageMessage, StreamDescription } from './stream/protocol.ts';
export { createStreamer, type Streamer, type StreamOptions, type StreamSource, type StreamState } from './stream/streamer.ts';
export { nightSource, outcomeAt } from './stream/source.ts';
