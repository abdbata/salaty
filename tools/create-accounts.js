// Replaces ALL accounts and prints the new codes once.
// Usage: node tools/create-accounts.js "Owner name" "Worker" "Worker" ...
import { writeFileSync } from 'node:fs';
import { createAccounts } from '../access.js';

const names = process.argv.slice(2);
if (!names.length) throw new Error('Give the owner name, then the workers.');
const { file, codes } = await createAccounts(names.map((name, k) => ({ name, role: k ? 'worker' : 'owner' })));
writeFileSync(new URL('../accounts.json', import.meta.url), JSON.stringify(file, null, 1) + '\n');
for (const c of codes) console.log(`${c.name}\t${c.role}\t${c.code}`);
