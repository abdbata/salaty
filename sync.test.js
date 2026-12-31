import test from 'node:test';
import assert from 'node:assert/strict';
import { stock } from './store.js';

// A tiny stand-in for the GitHub contents API, and one browser storage per phone.
let file = null;
let sha = 0;
let loseReply = false;
let offline = false;
let writable = true;
let hideContent = false;
const reply = (status, body = {}) => ({ ok: status < 300, status, json: async () => body });
globalThis.fetch = async (url, init) => {
  if (offline) throw new TypeError('offline');
  if (init.headers.Authorization !== 'Bearer good') return reply(401);
  if (init.method === 'PUT') {
    if (!writable) return reply(403);
    const body = JSON.parse(init.body);
    if (file && body.sha !== String(sha)) return reply(body.sha ? 409 : 422);
    file = body.content;
    sha++;
    if (loseReply) {
      loseReply = false;
      throw new TypeError('lost');
    }
    return reply(200);
  }
  if (url.includes('/git/blobs/')) return reply(200, { content: file });
  if (url.includes('/contents/')) return file ? reply(200, { content: hideContent ? '' : file, sha: String(sha) }) : reply(404);
  return reply(200);
};
globalThis.addEventListener = () => {};
globalThis.setInterval = () => {};
globalThis.document = { addEventListener() {}, hidden: false };
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });

const storages = {};
let current;
globalThis.localStorage = {
  getItem: (k) => storages[current][k] ?? null,
  setItem: (k, v) => (storages[current][k] = String(v)),
  removeItem: (k) => delete storages[current][k],
};
async function phone(name) {
  storages[name] ??= {};
  current = name;
  return import(`./sync.js?${name}`);
}
const move = (id, d) => ({ op: 'move', entry: { id, t: 0, type: 'in', deltas: { satin: d } } });
const on = (name, fn) => ((current = name), fn());

test('two phones share one stock', async () => {
  const a = await phone('a');
  on('a', () => a.commit({ op: 'item', item: { id: 'satin', name: 'ساتان زهري' } }, move('1', 20)));
  assert.equal(a.status, 'local');
  assert.equal(await on('a', () => a.connect('bad')), false);
  assert.equal(await on('a', () => a.connect('good')), true);
  assert.equal(a.status, 'saved');
  assert.equal(a.pendingCount(), 0);

  const b = await phone('b');
  await on('b', () => b.connect('good'));
  assert.equal(b.state.items.satin.name, 'ساتان زهري');
  assert.equal(stock(b.state).satin, 20);

  // a goes offline and uses 3 while b uses 5
  offline = true;
  on('a', () => a.commit(move('2', -3)));
  await on('a', () => a.sync());
  assert.equal(a.status, 'offline');
  assert.equal(stock(a.state).satin, 17);
  offline = false;
  on('b', () => b.commit(move('3', -5)));
  await on('b', () => b.sync());
  await on('a', () => a.sync());
  await on('b', () => b.sync());
  assert.equal(stock(a.state).satin, 12);
  assert.equal(stock(b.state).satin, 12);

  // the save lands but the reply is lost: the retry must not deduct again
  loseReply = true;
  on('b', () => b.commit(move('4', -2)));
  await on('b', () => b.sync());
  assert.equal(b.status, 'offline');
  await on('b', () => b.sync());
  assert.equal(b.status, 'saved');
  assert.equal(stock(b.state).satin, 10);

  // someone saves between our read and our write
  const realFetch = globalThis.fetch;
  let raced = false;
  globalThis.fetch = async (url, init) => {
    if (init.method === 'PUT' && !raced) {
      raced = true;
      sha++;
    }
    return realFetch(url, init);
  };
  on('b', () => b.commit(move('5', -1)));
  await on('b', () => b.sync());
  globalThis.fetch = realFetch;
  assert.equal(b.status, 'saved');
  assert.equal(stock(b.state).satin, 9);

  // files over 1 MB come back without content
  hideContent = true;
  await on('a', () => a.sync());
  assert.equal(stock(a.state).satin, 9);
  hideContent = false;

  // a read-only key is reported and the change is kept
  writable = false;
  on('a', () => a.commit(move('6', -1)));
  await on('a', () => a.sync());
  assert.equal(a.status, 'auth');
  assert.equal(a.pendingCount(), 1);
  writable = true;
});

test('photo: retried after a collision, linked to the item, kept when the item is edited', async () => {
  const realFetch = globalThis.fetch;
  let tries = 0;
  let saved;
  globalThis.fetch = async (url, init) => {
    if (!url.includes('/photos/')) return realFetch(url, init);
    if (++tries === 1) return { ok: false, status: 409 };
    saved = { url, body: JSON.parse(init.body) };
    return { ok: true, status: 201 };
  };
  const p = await phone('p');
  await on('p', () => p.connect('good'));
  const path = await on('p', () => p.uploadPhoto(new Blob([new Uint8Array([255, 216, 1])]), 'satin-x1'));
  assert.equal(path, 'photos/satin-x1.jpg');
  assert.ok(saved.url.endsWith('/salaty-data/contents/photos/satin-x1.jpg'));
  assert.equal(saved.body.content, '/9gB');
  on('p', () => p.commit({ op: 'photo', id: 'satin', photo: path }));
  assert.equal(p.state.items.satin.photo, path);
  assert.equal(await p.photoUrl('../key.json'), null);
  globalThis.fetch = realFetch;
});
