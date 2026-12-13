// What a link carries after its #: an object as JSON, in UTF-8, written in base64url with no padding. A browser keeps
// that part of an address to itself, so opening the link sends none of it anywhere.

/** An object as the text of a link. */
export function toLinkText(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** The object a link's text holds. It throws where the text holds none. */
export function fromLinkText(text: string): unknown {
  const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}
