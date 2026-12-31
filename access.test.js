import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccounts, openAccount, sealKey, readKey, newCode } from './access.js';

test('each code opens only its own account, and each account opens the key', async () => {
  const { file, codes } = await createAccounts([
    { name: 'Owner', role: 'owner' },
    { name: 'Worker', role: 'worker' },
  ]);
  const sealed = await sealKey(file, 'github-key');
  const published = JSON.stringify([file, sealed]);
  for (const secret of ['github-key', 'Owner', 'Worker', codes[0].code, codes[1].code]) assert.ok(!published.includes(secret));

  for (const { name, role, code } of codes) {
    assert.match(code, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
    const account = await openAccount(file, ` ${code.toLowerCase().replaceAll('-', ' ')} `);
    assert.deepEqual([account.name, account.role], [name, role]);
    assert.equal(await readKey(account, sealed), 'github-key');
  }
  assert.equal(await openAccount(file, newCode()), null);

  // a removed person is not in the next key
  const worker = await openAccount(file, codes[1].code);
  assert.equal(await readKey(worker, await sealKey({ users: file.users.slice(0, 1) }, 'new-key')), null);
});
