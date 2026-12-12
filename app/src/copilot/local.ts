// A model on the visitor's own computer: whether an address is one the page may reach, what the
// browser in use does with such a request, and a check that says why a connection fails.
//
// The page's policy names http://localhost and http://127.0.0.1 on any port, and nothing else
// that a visitor could type: an address elsewhere needs a copy of the site built for it.

/** Servers that are often run, and where they answer. */
export const KNOWN_SERVERS = [
  { name: 'Ollama', address: 'http://localhost:11434/v1' },
  { name: 'LM Studio', address: 'http://localhost:1234/v1' }
] as const;

/** An address the page may reach: http, on localhost or 127.0.0.1, with no name or password in it. */
export function onThisComputer(address: string): boolean {
  try {
    const url = new URL(address);
    return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1') && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * What the browser in use does when a page served over https asks a server on this computer: in a
 * line that stays in view, and in full.
 */
export function browserNote(agent: string): { line: string; more: string } | null {
  // Every browser on an iPhone or iPad is Safari's engine underneath, and is held to its rules.
  const apple = /iPhone|iPad|iPod/.test(agent) || (/Safari\//.test(agent) && !/Chrome\/|Chromium\/|Edg\/|Firefox\//.test(agent));
  if (apple)
    return {
      line: 'Safari cannot reach a server on this computer.',
      more: 'Safari, like every browser on an iPhone or iPad, does not let a page served over https reach a server on this computer. Chrome, Edge or Firefox on a computer can.'
    };
  if (/Chrome\/|Chromium\/|Edg\/|Firefox\//.test(agent))
    return {
      line: 'This browser will ask. The Copilot needs a yes.',
      more: 'The first time, this browser asks whether the site may reach apps on this device. The Copilot needs a yes.'
    };
  return null;
}

/** True where this browser has been told not to let the page reach this computer. */
export async function loopbackRefused(): Promise<boolean> {
  // The permission's name changed: loopback-network from Chrome 145, local-network-access before it.
  for (const name of ['loopback-network', 'local-network-access']) {
    try {
      const status = await navigator.permissions.query({ name } as unknown as PermissionDescriptor);
      return status.state === 'denied';
    } catch {
      // Not a permission this browser has.
    }
  }
  return false;
}

export type Checked = { ok: true; models: string[] } | { ok: false; why: string };

interface CheckOptions {
  key: string | null;
  /** This site's own address, for the setting that lets it in. */
  origin: string;
  fetcher?: typeof fetch;
  refused?: () => Promise<boolean>;
}

/** Asks the server which models it serves, and says in a sentence why that failed where it did. */
export async function checkServer(
  address: string,
  { key, origin, fetcher = fetch, refused = loopbackRefused }: CheckOptions
): Promise<Checked> {
  if (!onThisComputer(address))
    return { ok: false, why: 'The address must be on this computer: http://localhost or http://127.0.0.1, and a port.' };
  if (await refused())
    return {
      ok: false,
      why: 'This browser has been told not to let this site reach apps on this device. That can be changed in the site’s settings, by the address bar.'
    };
  let response: Response;
  try {
    response = await fetcher(`${address.replace(/\/+$/, '')}/models`, {
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    return {
      ok: false,
      why:
        'Nothing answered there, or the server does not let this site in. Check that it is running at that address. ' +
        `Ollama lets this site in once OLLAMA_ORIGINS names ${origin}; LM Studio, once Enable CORS is on in its server settings.`
    };
  }
  if (response.status === 401 || response.status === 403)
    return { ok: false, why: 'The server answered, and wants a key: the one it was started with.' };
  if (!response.ok)
    return { ok: false, why: 'The server answered, but not as a server of the OpenAI kind does. Does the address end in /v1?' };
  try {
    const body = (await response.json()) as { data?: { id?: unknown }[] };
    const models = (body.data ?? []).map((model) => model.id).filter((id): id is string => typeof id === 'string');
    if (models.length === 0) return { ok: false, why: 'The server answered, but has no model to offer. Load one in it, then check again.' };
    return { ok: true, models: models.slice(0, 50) };
  } catch {
    return { ok: false, why: 'The server answered, but not as a server of the OpenAI kind does. Does the address end in /v1?' };
  }
}
