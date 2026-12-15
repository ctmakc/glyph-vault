#!/bin/sh
# Record until a take passes the tool-call checks in record.mjs (the model is live, so a take can fail).
export PATH=$HOME/.nvm/versions/node/v22.22.3/bin:$PATH
cd "$(dirname "$0")"
for i in 1 2 3 4; do
  echo "take $i"
  node record.mjs "$@" && exit 0
done
exit 1
