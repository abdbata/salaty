import test from 'node:test';
import assert from 'node:assert/strict';
import { empty, replay, stock, preview, maxSets, num } from './store.js';

const move = (id, deltas) => ({ op: 'move', entry: { id, t: 0, type: 'in', deltas } });
const base = replay(empty(), [move('a', { satin: 20, lace: 10 })]);
const recipe = [{ item: 'satin', qty: 3.3 }, { item: 'lace', qty: 4 }];

test('one set: before, used and after', () => {
  const { rows, ok } = preview(stock(base), recipe, 1);
  assert.deepEqual(rows[0], { item: 'satin', before: 20, use: 3.3, after: 16.7 });
  assert.deepEqual(rows[1], { item: 'lace', before: 10, use: 4, after: 6 });
  assert.ok(ok);
});

test('refuses more sets than the stock can make', () => {
  assert.equal(preview(stock(base), recipe, 3).ok, false);
  assert.deepEqual(maxSets(stock(base), recipe), { max: 2, limit: 'lace' });
});

test('decimals do not drift or lose a set', () => {
  const s = replay(empty(), [move('a', { x: 0.3 }), move('b', { x: -0.1 }), move('c', { x: -0.1 })]);
  assert.equal(stock(s).x, 0.1);
  assert.equal(maxSets({ x: 0.3 }, [{ item: 'x', qty: 0.1 }]).max, 3);
});

test('same material on two lines is added together', () => {
  const lines = [{ item: 'satin', qty: 12 }, { item: 'satin', qty: 12 }];
  assert.equal(preview(stock(base), lines, 1).ok, false);
});

test('two phones: both changes count, and a resend does not deduct twice', () => {
  const phoneA = move('p1', { satin: -3 });
  const phoneB = move('p2', { satin: -5 });
  const merged = replay(replay(base, [phoneA]), [phoneB, phoneA]);
  assert.equal(stock(merged).satin, 12);
});

test('undo gives the stock back once', () => {
  const s = replay(base, [move('u', { satin: -3 }), { op: 'undo', id: 'u' }, { op: 'undo', id: 'u' }]);
  assert.equal(stock(s).satin, 20);
});

test('reads Arabic digits and rejects nonsense', () => {
  assert.equal(num('٣٫٥'), 3.5);
  assert.equal(num('2,5'), 2.5);
  for (const bad of ['', '-1', 'abc', '1.2.3']) assert.ok(Number.isNaN(num(bad)));
});

test('a roll is 100 m until its length is edited; metres already cut stay cut', () => {
  const ops = [
    { op: 'item', item: { id: 'pink' } },
    { op: 'move', entry: { id: 'r', t: 1, type: 'in', deltas: {}, rolls: { pink: 4 } } },
    { op: 'move', entry: { id: 'c', t: 2, type: 'use', deltas: { pink: -3.5 } } },
  ];
  assert.equal(stock(replay(empty(), ops)).pink, 396.5);
  assert.equal(stock(replay(empty(), [...ops, { op: 'roll', value: 90 }])).pink, 356.5);
  assert.equal(stock(replay(empty(), [...ops, { op: 'item', item: { id: 'pink', roll: 50 } }])).pink, 196.5);
});

test('a hand count replaces what came before it, and undo brings it back', () => {
  const ops = [
    { op: 'move', entry: { id: 'r', t: 1, type: 'in', deltas: {}, rolls: { pink: 1 } } },
    { op: 'move', entry: { id: 'u', t: 3, type: 'use', deltas: { pink: -5 } } },
    { op: 'move', entry: { id: 'c', t: 2, type: 'count', deltas: {}, set: { pink: 60 } } },
  ];
  assert.equal(stock(replay(empty(), ops)).pink, 55);
  assert.equal(stock(replay(empty(), [...ops, { op: 'undo', id: 'c' }])).pink, 95);
});
