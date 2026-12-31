#!/bin/bash
# The content list in the editor, from the Mac. Show it: bash deploy/track.sh
# Change it, one topic per line: echo '{"topic":"RS485","short":{"status":"scheduled","at":"2027-01-28T20:00+03:00","url":"https://youtu.be/ID"}}' | bash deploy/track.sh -
# Kinds: blog short long linkedin tiktok x. States: idea written draft review scheduled live private.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" = - ]; then exec 3<&0; else exec 3</dev/null; fi
ssh "$(cat .deploy-host)" 'docker exec -i ccb-app node app/track.js' <&3
