# Glyph Vault

Glyph Vault turns a file or a text and a password into a PNG made of coloured triangles, and turns that PNG back into the original bytes. It runs entirely in the browser: no server sees the file, the password or the image.

Live: https://glyph.mmix.biz

## How it works

1. **Key.** PBKDF2-SHA256 with 600,000 iterations derives a 256-bit key from the password and a random salt.
2. **Encryption.** The file is deflate-compressed when that makes it smaller, then AES-256-GCM seals the file name and bytes. The 40-byte header (magic, format version, iteration count, salt, nonce, ciphertext length) is bound to the ciphertext as additional authenticated data, so any edit to the header fails authentication.
3. **Error correction.** The stream is cut into Reed–Solomon blocks of up to 255 bytes with 32 parity bytes each (up to 16 byte errors per block are repaired), then interleaved so that a local blot spreads across many blocks.
4. **Picture.** Each cell carries 4 bits: one of 4 inks times one of 4 triangle orientations. A calibration row shows all 16 states, so the reader learns the colours even after recompression. A dashed frame on the top and left edges tells the reader the grid size.

## Measured, not claimed

All numbers come from the code in this repository.

| Side, cells | QR code, bytes (level L) | Glyph, bytes | Ratio |
|---|---|---|---|
| 57 (QR v10) | 271 | 1,232 | 4.5× |
| 97 (QR v20) | 858 | 3,830 | 4.5× |
| 137 (QR v30) | 1,732 | 7,826 | 4.5× |
| 177 (QR v40) | 2,953 | 13,202 | 4.5× |

QR capacity is computed with the `qrcode` library at level L (about 7% recovery); the glyph block repairs about 6%. The test file is random, so compression does not help either side. QR stops at 177 modules; a glyph grows with the image, up to 4,096 px per side on the page.

Robustness, tested on an 8,000-byte file with 10 px cells (`npm test`):

- a 6×6-cell blot in the middle: recovered;
- 1% of cells repainted with random colours: recovered;
- scaling ×1.5 and ×0.75 with bilinear smoothing: recovered;
- JPEG re-compression at quality 80 (10 px cells) and 92 (6 px cells), checked in Chromium: recovered;
- 2% of cells repainted at random: **fails**, some blocks get more than 16 errors.

A wrong password is rejected by the GCM tag. Round-trip test: 20 files from 1 byte to 100 KB, byte-for-byte identical.

## On-chain ledger (Gno.land)

Clay tablets carried their own date. The [`gno/`](gno) folder adds that to Glyph Vault: a Gno realm that keeps the SHA-256 fingerprint of a tablet, the block it was sealed in and who sealed it first. Only the fingerprint goes on chain. The page shows each tablet's fingerprint with links to seal it and to check it. Details, functions and tests: [`gno/README.md`](gno/README.md).

Realm: `gno.land/r/g1wf4lxcp0m69z2rqssqac09qkujypt02efwjem7/glyphvault`

## Limits

- Reading from a phone camera (corner search, perspective correction) is not built yet; the reader expects a straight, uncropped image.
- The password is the only secret. A weak password is still a weak password, even at 600,000 iterations.

## Run

```
npm install
npm test                 # round-trip and damage tests in Node
node test/e2e.cjs <url>  # the page in Chromium, including JPEG
npx wrangler dev         # local preview
cd gno/glyphvault && GNOROOT=<gno v1.8.1 checkout> gno test -v .   # the Gno realm
```

`site/codec.js` is one dependency-free module used by both the browser page and the Node tests.

## Inside Confluence and Jira

`forge/` holds Glyph Vault for Confluence and Jira, an Atlassian Forge app (Custom UI, a Confluence macro and a Jira issue panel) that runs this same `site/codec.js` in the browser and stores only the picture as a page or issue attachment. See `forge/README.md`.

## Licence

Apache License 2.0. See `LICENSE`.
