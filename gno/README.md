# Glyph Vault ledger on Gno.land

Babylonian scribes pressed contracts into clay and the tablet itself carried the date. [Glyph Vault](https://glyph.mmix.biz) does the first half in the browser: a file and a password become a PNG of coloured triangles (PBKDF2-SHA256 600k, AES-256-GCM, Reed–Solomon). This realm does the second half: it keeps the SHA-256 fingerprint of a tablet, the block it was sealed in and the address that sealed it first.

Later anyone can take the PNG, hash it and check that this exact image existed at that block. Change one pixel and the fingerprint no longer matches.

Only fingerprints go on chain. The file, the password and the image never leave your machine.

| | |
|---|---|
| Realm | `gno.land/r/g1wf4lxcp0m69z2rqssqac09qkujypt02efwjem7/glyphvault` |
| Testnet (onyx-1) | https://onyx.testnets.gno.land/r/g1wf4lxcp0m69z2rqssqac09qkujypt02efwjem7/glyphvault |
| Mainnet (gnoland-1) | https://gno.land/r/g1wf4lxcp0m69z2rqssqac09qkujypt02efwjem7/glyphvault |
| Code | [`glyphvault/`](glyphvault) |
| Demo video | https://glyph.mmix.biz/demo/glyph-vault-ledger.mp4 (100 s, captions, no voice) |

## Functions

| Function | Kind | What it does |
|---|---|---|
| `SealHash(hash, note string) int` | transaction | Records a 64-character hex SHA-256 (any case) and an optional public note of up to 140 bytes. The first seal of a fingerprint wins; sealing it again is refused, so the earliest block stays the proof. Returns the seal number. |
| `Verify(hash string) (sealed bool, sealer address, height int64, unix int64, note string)` | read-only | Whether a fingerprint is sealed, by whom, at which block and at what block time. |
| `Count() int` | read-only | Number of sealed fingerprints. |
| `Render(path)` | gnoweb | `""` home and latest seals, `seal/<hash>` one tablet, `by/<g1addr>` all seals of an address, `page/<n>` all seals, 20 per page. |

Invalid input panics, so a refused seal leaves no state behind. Notes are escaped before they reach the markdown page.

## Use it

**In the browser.** Make a tablet at [glyph.mmix.biz](https://glyph.mmix.biz). Under the picture the page shows the tablet's SHA-256 with two links: one opens `SealHash` on gnoweb with the fingerprint filled in (sign with Adena or copy the `gnokey` command), the other opens the tablet's page in the ledger. The "open a tablet" side shows the same fingerprint and the ledger link for any PNG you drop in.

**From a terminal** with [`gnokey`](https://docs.gno.land/builders/getting-started):

```sh
# fingerprint and status
gno/seal.sh tablet.png

# seal it (NETWORK=testnet by default, NETWORK=mainnet for gnoland-1)
gno/seal.sh tablet.png "contract scan, 2026-12-13" mykey
```

or by hand:

```sh
gnokey maketx call \
  -pkgpath gno.land/r/g1wf4lxcp0m69z2rqssqac09qkujypt02efwjem7/glyphvault \
  -func SealHash -args "$(sha256sum tablet.png | cut -d' ' -f1)" -args "my note" \
  -gas-fee 10000ugnot -gas-wanted 10000000 \
  -chainid onyx-1 -remote https://rpc.latest.testnets.gno.land:443 mykey

gnokey query vm/qeval -remote https://rpc.latest.testnets.gno.land:443 \
  -data 'gno.land/r/g1wf4lxcp0m69z2rqssqac09qkujypt02efwjem7/glyphvault.Verify("<sha256>")'
```

## Test

Gno 1.8.1 (`curl -fsSL https://raw.githubusercontent.com/gnolang/gno/master/misc/install.sh | sh`). The prebuilt `gno` needs `GNOROOT` pointing at a checkout of the same tag for the standard library:

```sh
git clone --depth 1 --branch v1.8.1 https://github.com/gnolang/gno.git /tmp/gno
cd gno/glyphvault
GNOROOT=/tmp/gno gno test -v .
GNOROOT=/tmp/gno gno lint .
```

The tests cover hash validation, sealing and verifying, first-seal-wins, refused input leaving no trace, markdown escaping of notes, the per-address list and paging.

## Demo video

`gno/demo/record.cjs` records it end to end: it makes a tablet on glyph.mmix.biz, downloads the PNG, sends a real `SealHash` transaction, opens the gnoweb pages, flips one pixel, lets a second account try to seal the same tablet and runs `gno test`. Nothing on screen is mocked. The current recording runs the on-chain part on a local `gnodev` chain with the same realm code, because the testnet package was still waiting for the network's package approver at recording time.

## Why a fingerprint and not the tablet

A tablet can be tens of kilobytes; storing it on chain would lock a deposit for every byte and publish the ciphertext forever. A 32-byte fingerprint proves the same thing for timestamping: this exact file existed no later than this block. The tablet stays wherever you keep it: on a drive, in a mailbox, on a USB stick.
