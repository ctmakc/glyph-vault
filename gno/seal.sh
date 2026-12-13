#!/bin/sh
# Seal or check a Glyph Vault tablet on Gno.land.
#
#   gno/seal.sh tablet.png                  print its SHA-256 and whether it is sealed
#   gno/seal.sh tablet.png "note" <keyname> seal it with your gnokey key
#
# NETWORK=testnet (default) or mainnet.
set -eu

FILE=${1:?usage: seal.sh <tablet.png> [note] [gnokey key name]}
NOTE=${2:-}
KEY=${3:-}
PKG="gno.land/r/g1wf4lxcp0m69z2rqssqac09qkujypt02efwjem7/glyphvault"

case "${NETWORK:-testnet}" in
  testnet) REMOTE="https://rpc.latest.testnets.gno.land:443"; CHAIN="onyx-1"; WEB="https://onyx.testnets.gno.land" ;;
  mainnet) REMOTE="https://rpc.gno.land:443"; CHAIN="gnoland-1"; WEB="https://gno.land" ;;
  *) echo "NETWORK must be testnet or mainnet" >&2; exit 2 ;;
esac

HASH=$(sha256sum "$FILE" | cut -d' ' -f1)
echo "SHA-256: $HASH"
echo "Ledger:  $WEB/r/${PKG#gno.land/r/}:seal/$HASH"

if [ -z "$KEY" ]; then
  gnokey query vm/qeval -remote "$REMOTE" -data "$PKG.Verify(\"$HASH\")"
  exit 0
fi

gnokey maketx call -pkgpath "$PKG" -func SealHash -args "$HASH" -args "$NOTE" \
  -gas-fee 10000ugnot -gas-wanted 10000000 -chainid "$CHAIN" -remote "$REMOTE" "$KEY"
