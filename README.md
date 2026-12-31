# مخزون صلاتي

Fabric (أقمشة) and trims (كلف) inventory for [Salaty](https://www.instagram.com/salaty.amman).
Pick a model and how many sets: it shows what is left of every material, then deducts it.

Website: https://abdbata.github.io/salaty/

- This repo is public and holds only the website. Never commit inventory data or keys here.
- The inventory is saved in the private repo `abdbata/salaty-data` (`inventory.json`). Each save is a commit, so its history is the backup.
- Everyone signs in with a personal code. `accounts.json` holds the accounts, locked with those codes. `key.json` holds a fine-grained GitHub token (`salaty-data` only, Contents: Read and write) sealed for each account. See `access.js`.
- First sign-in as owner asks for that token and publishes `key.json`. Renew it from the settings before it expires.
- To remove someone: delete their entry from `accounts.json`, delete the token on GitHub, then renew it.
- `node tools/create-accounts.js` replaces ALL accounts and prints new codes. Codes are stored nowhere.
- Photos are shrunk on the device and saved in `salaty-data/photos/`, never in this public repo.
- Fabric is stored in metres. Rolls bought are stored as rolls, so editing a roll's length corrects the stock.

`npm start` runs it on http://localhost:8123, `npm test` checks the stock math.
