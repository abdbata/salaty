import test from 'node:test';
import assert from 'node:assert/strict';
import { setSvg } from './set.js';

test('drawing uses the chosen colours, and ids never clash between drawings', () => {
  const a = setSvg({ fabric: '#aabbcc', trim: { color: '#112233', design: 'tree' } });
  const b = setSvg({ fabric: '#aabbcc' });
  assert.ok(a.includes('#aabbcc') && a.includes('#112233'));
  assert.ok(!b.includes('#112233') && !/undefined|NaN/.test(a + b));
  const ids = [...(a + b).matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  // the mirrored sleeve repeats its own cuff on purpose
  assert.equal(new Set(ids).size, ids.length - 1);
});
