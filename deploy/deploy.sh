#!/bin/bash
# Publish the site to the server. Run from anywhere on the Mac: bash deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
host=$(cat .deploy-host)  # user@address of the server, kept out of git
npm test
ssh "$host" 'install -d -m 755 /opt/ccb-site'
rsync -rt --delete --exclude .DS_Store --exclude static/admin app admin deploy Dockerfile .dockerignore package.json package-lock.json "$host:/opt/ccb-site/"
ssh "$host" 'cd /opt/ccb-site && chmod -R u=rwX,go=rX app admin deploy && docker compose -p ccb-site -f deploy/compose.yaml --project-directory . up -d --build && docker restart ccb-site >/dev/null'
