#!/bin/bash
# Publish the site to the server. Run from anywhere on the Mac: bash deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
host=$(cat .deploy-host)  # user@address of the server, kept out of git
# The username and password come from .env and go over on standard input. The server keeps only a hash of the password.
login=$(node --env-file=.env -e 'const { ADMIN_USER: user = "", ADMIN_PASSWORD: password = "", ADMIN_EMAIL: email = "" } = process.env;
  if (!user || password.length < 12) { console.error("Set ADMIN_USER and ADMIN_PASSWORD (12 characters or more) in .env."); process.exit(1); }
  console.log(JSON.stringify({ user, password, email }))')
npm test
ssh "$host" 'install -d -m 755 /opt/ccb-site'
rsync -rt --delete --exclude .DS_Store --exclude static/admin app admin deploy Dockerfile .dockerignore package.json package-lock.json "$host:/opt/ccb-site/"
ssh "$host" 'cd /opt/ccb-site && chmod -R u=rwX,go=rX app admin deploy && docker compose -p ccb-site -f deploy/compose.yaml --project-directory . up -d --build && docker restart ccb-site >/dev/null'
printf '%s' "$login" | ssh "$host" 'docker exec -i ccb-app node app/set-login.js'
