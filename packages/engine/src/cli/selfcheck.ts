// Prints the engine's self-check as JSON, so the same file can be run by different JavaScript
// engines and the answers compared.
import { fingerprint, nightCheck, selfCheck } from '../selfcheck.ts';

console.log(JSON.stringify({ ...selfCheck(), ...nightCheck(), fingerprint: fingerprint() }));
