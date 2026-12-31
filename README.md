# مخزون صلاتي

Fabric (أقمشة) and trims (كلف) inventory for [Salaty](https://www.instagram.com/salaty.amman).
Pick a model and how many sets: it shows what is left of every material, then deducts it.

Website: https://abdbata.github.io/salaty/

- This repo is public and holds only the website. Never commit inventory data or keys here.
- The inventory is saved in the private repo `abdbata/salaty-data` (`inventory.json`). Each save is a commit, so its history is the backup.
- The owner connects once with a fine-grained GitHub token for `salaty-data` only (Contents: Read and write), then creates a shop code in the settings. Workers sign in with their name and that code.
- `access.json` is the token encrypted with the shop code. To remove a worker: delete the token on GitHub, make a new one, and create a new code.
- Fabric is stored in metres. Rolls bought are stored as rolls, so editing a roll's length corrects the stock.

`npm start` runs it on http://localhost:8123, `npm test` checks the stock math.
