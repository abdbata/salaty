// Workers sign in with one shop code. access.json is public, but it only holds the
// GitHub key encrypted with that code. The code is random (80 bits), never typed by a
// person when created, so the public file cannot be guessed open.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const clean = (code) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const newCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => ALPHABET[b & 31])
    .join('')
    .replace(/(.{4})(?=.)/g, '$1-');

async function keyFrom(code, salt) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(clean(code)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function lock(token, code) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(code, salt), new TextEncoder().encode(token));
  return JSON.stringify({ salt: b64(salt), iv: b64(iv), data: b64(data) });
}

// Returns null when the code is wrong.
export async function unlock({ salt, iv, data }, code) {
  try {
    const key = await keyFrom(code, bytes(salt));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, key, bytes(data)));
  } catch {
    return null;
  }
}
