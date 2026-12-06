// The virtual sleeper. Nothing in this package touches a browser or a file: the same code runs in a
// Worker, in Node and in tests.

export type * from './types.ts';
export { parameters } from './params/index.ts';
export type { Parameter, ParameterSource } from './params/index.ts';

/**
 * The version of the model behind a night. A shared night carries it, so a link made with one model
 * is never silently replayed on another.
 */
export const MODEL_VERSION = 0;
