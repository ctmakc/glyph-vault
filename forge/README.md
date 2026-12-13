# Glyph Vault for Confluence and Jira

A Forge app that seals a secret or a small file with a password into a PNG made of coloured triangles, attaches the picture to the Confluence page or Jira issue, and opens it again for anyone who knows the password. All cryptography runs in the browser, inside the app’s Custom UI frame. Atlassian stores only the picture.

The codec is the same file that runs https://glyph.mmix.biz: `../site/codec.js`, bundled into the Custom UI as is.

## Modules

| Module | Where it shows | What it does |
|---|---|---|
| `macro` (Confluence) `glyph-vault-macro` | Insert it on any page or blog post (`/Glyph Vault`) | Seal tab: text or file, password twice, picture name, then “Seal into glyph”, “Attach to this page”, “Download PNG”. Open tab: lists PNG attachments of the page, shows the selected picture, opens it with the password. |
| `jira:issuePanel` `glyph-vault-issue-panel` | Issue view, apps button under the summary, “Glyph Vault” | The same two tabs, attached to the issue. |

There are no backend functions, no app storage and no egress. `forge deploy` and `forge eligibility` report the app as eligible for Runs on Atlassian.

Scopes: `read:attachment:confluence`, `read:confluence-content.all`, `write:confluence-file` (list, download and upload page attachments), `read:jira-work`, `write:jira-work` (list, download and upload issue attachments). Every request goes through `@forge/bridge` as the signed-in user, so page and issue permissions apply as usual.

## Format

PBKDF2-SHA256 with 600,000 iterations derives the key; AES-256-GCM seals the file name and bytes, with the 40-byte header bound as additional data; Reed–Solomon blocks of up to 255 bytes carry 32 parity bytes each and are interleaved; every cell stores 4 bits as one of 4 inks times 4 triangle orientations. The app draws 6 px cells, which hold up to about 190 KB per picture (4,096 px per side). The codec tests in the repository root show what a glyph survives: a 6×6-cell blot, 1% of cells repainted, scaling, JPEG re-compression at quality 92 with 6 px cells.

## Build, test, deploy

Node 22 and Forge CLI 14 (`npm i -g @forge/cli@14`).

```
npm install
npm run build              # esbuild: main.js + host.js + ../site/codec.js + @forge/bridge -> static/vault/build
node test/ui.mjs [shots]   # the built UI in Chromium outside Atlassian, in-memory attachments:
                           # mismatched passwords refused, text round trip, wrong password rejected,
                           # binary file round trip and download, no console errors
forge deploy -e development
forge install -e development -s <site>.atlassian.net -p confluence
forge install -e development -s <site>.atlassian.net -p jira
```

Outside Atlassian (`window.top === window`) the UI runs with in-memory attachments, which is what `test/ui.mjs` uses. `@forge/bridge` is imported lazily because it throws when loaded outside a product frame.

## Privacy

See `PRIVACY.md` and `TERMS.md`. In short: the app has no server side, the secret and the password never leave the browser, and the picture is stored by Atlassian as an ordinary attachment.

## Licence

Apache License 2.0, as the rest of the repository.
