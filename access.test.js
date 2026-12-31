import test from 'node:test';
import assert from 'node:assert/strict';
import { lock, unlock, newCode } from './access.js';

test('shop code opens the key, a wrong code does not', async () => {
  const code = newCode();
  assert.match(code, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
  const file = await lock('secret-key', code);
  assert.ok(!file.includes('secret-key'));
  assert.equal(await unlock(JSON.parse(file), ` ${code.toLowerCase().replaceAll('-', ' ')} `), 'secret-key');
  assert.equal(await unlock(JSON.parse(file), newCode()), null);
});
