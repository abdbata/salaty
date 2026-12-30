# مخزون صلاتي

Fabric (أقمشة) and trims (كلف) inventory for [Salaty](https://www.instagram.com/salaty.amman).
Pick a model and how many sets: it shows what is left of every material, then deducts it.

Website: https://abdbata.github.io/salaty/

- This repo is public and holds only the website. Never commit inventory data or keys here.
- The inventory is saved in the private repo `abdbata/salaty-data` (`inventory.json`). Each save is a commit, so its history is the backup.
- Each device needs a fine-grained GitHub token for `salaty-data` only, with Contents: Read and write. Without one, data stays on that device.

`npm start` runs it on http://localhost:8123, `npm test` checks the stock math.
