// Locks a secret under a passphrase, for keeping a key in this browser between visits.
//
// The lock is AES-256-GCM. Its key is drawn from the passphrase by PBKDF2 with SHA-256 and a random
// salt, so what is stored is of no use without the passphrase, and a wrong passphrase is told apart
// from a right one instead of giving nonsense. Nothing here leaves the page.

export interface SealedSecret {
  version: 1;
  kdf: 'PBKDF2-SHA-256';
  iterations: number;
  /** Base64, as are the two after it. */
  salt: string;
  iv: string;
  data: string;
}

export class WrongPassphrase extends Error {
  constructor() {
    super('That passphrase does not open the key.');
    this.name = 'WrongPassphrase';
  }
}

/** OWASP's figure for PBKDF2 with HMAC-SHA-256. */
export const ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 8;

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

async function lockFor(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt'
  ]);
}

export async function seal(secret: string, passphrase: string): Promise<SealedSecret> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const lock = await lockFor(passphrase, salt, ITERATIONS);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, new TextEncoder().encode(secret));
  return {
    version: 1,
    kdf: 'PBKDF2-SHA-256',
    iterations: ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(data))
  };
}

/** Opens a sealed secret. A wrong passphrase, or a record changed since it was sealed, throws WrongPassphrase. */
export async function unseal(sealed: SealedSecret, passphrase: string): Promise<string> {
  const lock = await lockFor(passphrase, fromBase64(sealed.salt), sealed.iterations);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(sealed.iv) }, lock, fromBase64(sealed.data));
    return new TextDecoder().decode(plain);
  } catch {
    throw new WrongPassphrase();
  }
}

export function isSealedSecret(value: unknown): value is SealedSecret {
  const record = value as Partial<SealedSecret> | null;
  return Boolean(
    record &&
    typeof record === 'object' &&
    record.version === 1 &&
    record.kdf === 'PBKDF2-SHA-256' &&
    typeof record.iterations === 'number' &&
    record.iterations >= ITERATIONS &&
    typeof record.salt === 'string' &&
    typeof record.iv === 'string' &&
    typeof record.data === 'string'
  );
}
