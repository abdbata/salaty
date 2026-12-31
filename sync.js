// Keeps the data on this device, and in a PRIVATE GitHub repo once a key is entered.
import { empty, replay, apply } from './store.js';

const REPO = 'abdbata/salaty-data';
const FILE = 'inventory.json';
const API = `https://api.github.com/repos/${REPO}`;
const KEYS = { base: 'salaty.base', pending: 'salaty.pending', token: 'salaty.token', name: 'salaty.name', owner: 'salaty.owner' };

const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

let base = load(KEYS.base, empty()); // last data seen on GitHub
let pending = load(KEYS.pending, []); // changes made here and not on GitHub yet
let running = null;
let onChange = () => {};

export let state = replay(base, pending);
export let status = 'local'; // local | saving | saved | offline | auth
export const hasToken = () => !!localStorage.getItem(KEYS.token);
export const getToken = () => localStorage.getItem(KEYS.token);
export const userName = () => localStorage.getItem(KEYS.name) || '';
export const setName = (name) => localStorage.setItem(KEYS.name, name);
export const isOwner = () => !!localStorage.getItem(KEYS.owner);
export const pendingCount = () => pending.length;
export const listen = (fn) => (onChange = fn);

function setStatus(next) {
  if (status === next) return;
  status = next;
  onChange(false);
}

// Another tab of this browser may have added changes; take its copy before touching ours.
function reload() {
  base = load(KEYS.base, empty());
  pending = load(KEYS.pending, []);
}

export function commit(...ops) {
  reload();
  pending.push(...ops);
  localStorage.setItem(KEYS.pending, JSON.stringify(pending));
  state = replay(base, pending);
  onChange(true, true);
  sync();
}

const request = (url, token, init = {}, accept = 'application/vnd.github+json') =>
  fetch(url, {
    cache: 'no-store',
    ...init,
    headers: {
      Accept: accept,
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });

const encode = (text) => {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
};
const decode = (b64) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

class AuthError extends Error {}

async function pull(token) {
  const res = await request(`${API}/contents/${FILE}`, token);
  if (res.status === 401 || res.status === 403) throw new AuthError();
  if (res.status === 404) {
    // Either nothing was saved yet, or the key cannot see the repo. Never guess.
    if (!(await request(API, token)).ok) throw new AuthError();
    return { data: empty(), sha: undefined };
  }
  if (!res.ok) throw new Error(`GET ${res.status}`);
  const body = await res.json();
  // GitHub leaves `content` out above 1 MB; the blob endpoint still returns it.
  let content = body.content;
  if (!content) {
    const blob = await request(`${API}/git/blobs/${body.sha}`, token);
    if (!blob.ok) throw new Error(`BLOB ${blob.status}`);
    content = (await blob.json()).content;
  }
  return { data: JSON.parse(decode(content)), sha: body.sha };
}

async function run(token) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, sha } = await pull(token);
    reload();
    const sending = pending.slice();
    let merged = data;
    if (sending.length) {
      merged = replay(data, sending);
      const res = await request(`${API}/contents/${FILE}`, token, {
        method: 'PUT',
        body: JSON.stringify({ message: 'Update inventory', content: encode(JSON.stringify(merged)), sha }),
      });
      if (res.status === 409 || res.status === 422) {
        await new Promise((r) => setTimeout(r, 300 + Math.random() * 700));
        continue; // someone else saved first: fetch theirs and re-apply ours
      }
      if ([401, 403, 404].includes(res.status)) throw new AuthError();
      if (!res.ok) throw new Error(`PUT ${res.status}`);
    }
    reload();
    base = merged;
    pending = pending.slice(sending.length); // keep what was added while saving
    localStorage.setItem(KEYS.base, JSON.stringify(base));
    localStorage.setItem(KEYS.pending, JSON.stringify(pending));
    const before = JSON.stringify(state);
    state = pending.reduce(apply, structuredClone(base));
    if (JSON.stringify(state) !== before) onChange(true);
    if (!pending.length) return;
  }
  throw new Error('busy');
}

export function sync() {
  const token = localStorage.getItem(KEYS.token);
  if (!token) return setStatus('local');
  if (running) return running;
  setStatus('saving');
  // One sync at a time across all tabs of this browser.
  const job = () => run(token);
  running = (navigator.locks ? navigator.locks.request('salaty-sync', job) : job())
    .then(() => setStatus('saved'))
    .catch((e) => setStatus(e instanceof AuthError ? 'auth' : 'offline'))
    .finally(() => {
      running = null;
      if (status === 'saved' && pending.length) sync();
    });
  return running;
}

/* Photos are separate files in the same private repo. A new photo always gets a new name,
   so a copy kept on the device never goes stale. */
const PHOTO = /^photos\/[\w-]+\.jpg$/;
const PHOTO_CACHE = 'salaty-photos';
const photoUrls = new Map();

export async function uploadPhoto(blob, name) {
  const token = getToken();
  const path = `photos/${name}.jpg`;
  let bin = '';
  for (const b of new Uint8Array(await blob.arrayBuffer())) bin += String.fromCharCode(b);
  const body = JSON.stringify({ message: 'Add photo', content: btoa(bin) });
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await request(`${API}/contents/${path}`, token, { method: 'PUT', body });
    if (res.ok) {
      photoUrls.set(path, Promise.resolve(URL.createObjectURL(blob)));
      return path;
    }
    if (res.status !== 409) throw new Error(`PHOTO ${res.status}`);
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 700)); // someone saved at the same moment
  }
  throw new Error('busy');
}

async function fetchPhoto(path) {
  const url = `${API}/contents/${path}`;
  const cache = await globalThis.caches?.open(PHOTO_CACHE);
  let res = await cache?.match(url);
  if (!res) {
    res = await request(url, getToken(), {}, 'application/vnd.github.raw+json');
    if (!res.ok) throw new Error(`PHOTO ${res.status}`);
    await cache?.put(url, res.clone());
  }
  return URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'image/jpeg' }));
}

// Resolves to an address for <img>, or null when it cannot be loaded now.
export function photoUrl(path) {
  if (!PHOTO.test(path)) return Promise.resolve(null);
  if (!photoUrls.has(path))
    photoUrls.set(
      path,
      fetchPhoto(path).catch(() => {
        photoUrls.delete(path);
        return null;
      }),
    );
  return photoUrls.get(path);
}

export async function connect(token, owner = false) {
  const res = await request(API, token);
  if (!res.ok) return false;
  localStorage.setItem(KEYS.token, token);
  if (owner) localStorage.setItem(KEYS.owner, '1');
  await sync();
  return true;
}

export function disconnect() {
  // Unsent changes stay, so signing in again still sends them.
  for (const k of [KEYS.token, KEYS.owner, KEYS.base]) localStorage.removeItem(k);
  globalThis.caches?.delete(PHOTO_CACHE);
  photoUrls.clear();
  reload();
  state = replay(base, pending);
  setStatus('local');
}

addEventListener('online', sync);
addEventListener('storage', (e) => {
  if (e.key !== KEYS.pending && e.key !== KEYS.base) return;
  reload();
  state = replay(base, pending);
  onChange(true);
});
document.addEventListener('visibilitychange', () => document.hidden || sync());
setInterval(() => document.hidden || sync(), 60000);
