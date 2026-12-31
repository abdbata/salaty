// Sign-in without a server. Both files below are public, and useless without a code.
//   accounts.json  per person: a public key, and { name, role, private key } locked with their code
//   key.json       the shop's GitHub key, sealed separately to each person's public key
// Codes are random (80 bits), so the public files cannot be guessed open. Renewing the
// GitHub key, or removing someone, does not change anyone else's code.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const utf8 = (text) => new TextEncoder().encode(text);
const random = (n) => crypto.getRandomValues(new Uint8Array(n));

export const newCode = () =>
  Array.from(random(16), (b) => ALPHABET[b & 31])
    .join('')
    .replace(/(.{4})(?=.)/g, '$1-');

async function codeKey(code, salt) {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const raw = await crypto.subtle.importKey('raw', utf8(clean), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// people: [{ name, role }]. Returns the public file and the codes, which are stored nowhere.
export async function createAccounts(people) {
  const salt = random(16);
  const users = [];
  const codes = [];
  for (const { name, role } of people) {
    const code = newCode();
    const pair = await crypto.subtle.generateKey(
      { ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
      true,
      ['encrypt', 'decrypt'],
    );
    const secret = JSON.stringify({ name, role, key: b64(await crypto.subtle.exportKey('pkcs8', pair.privateKey)) });
    const iv = random(12);
    users.push({
      id: b64(random(6)),
      pub: b64(await crypto.subtle.exportKey('spki', pair.publicKey)),
      iv: b64(iv),
      box: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await codeKey(code, salt), utf8(secret))),
    });
    codes.push({ name, role, code });
  }
  return { file: { salt: b64(salt), users }, codes };
}

// The person whose code this is, or null.
export async function openAccount({ salt, users }, code) {
  const key = await codeKey(code, bytes(salt));
  for (const u of users) {
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(u.iv) }, key, bytes(u.box));
      return { id: u.id, ...JSON.parse(new TextDecoder().decode(plain)) };
    } catch {
      // not this person
    }
  }
  return null;
}

export async function sealKey({ users }, token) {
  const sealed = {};
  for (const u of users) {
    const pub = await crypto.subtle.importKey('spki', bytes(u.pub), RSA, false, ['encrypt']);
    sealed[u.id] = b64(await crypto.subtle.encrypt(RSA, pub, utf8(token)));
  }
  return sealed;
}

export async function readKey(account, sealed) {
  if (!sealed?.[account.id]) return null;
  const priv = await crypto.subtle.importKey('pkcs8', bytes(account.key), RSA, false, ['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt(RSA, priv, bytes(sealed[account.id])));
}
