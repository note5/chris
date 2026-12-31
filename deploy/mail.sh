#!/bin/bash
# Send all of the site's email from info@ccb-technologies.co.ke (Postale). Run on the Mac: bash deploy/mail.sh
# It asks for the password of the mailbox, tries it, and only then saves it on the server. Nothing is kept on the Mac.
set -euo pipefail
cd "$(dirname "$0")/.."
host=$(cat .deploy-host) box=info@ccb-technologies.co.ke
read -rsp "Password of $box: " password; echo
case $password in ''|*"'"*) echo "Empty, or it has a single quote in it. Nothing changed."; exit 1;; esac
printf '%s' "$password" | ssh "$host" "docker exec -i ccb-app node --input-type=module -e '
  import { createRequire } from \"node:module\"; import { readFileSync } from \"node:fs\";
  const mail = createRequire(\"/site/\")(\"nodemailer\").createTransport({ host: \"mail.postale.io\", port: 587, requireTLS: true, connectionTimeout: 15000, auth: { user: \"$box\", pass: readFileSync(0, \"utf8\") } });
  mail.verify().then(() => console.log(\"The password works.\"), e => { console.log(\"Nothing changed. The mail server said: \" + e.message); process.exit(1); });'"
printf "EMAIL_HOST=mail.postale.io\nEMAIL_PORT=587\nEMAIL_USERNAME=$box\nEMAIL_PASSWORD='%s'\nEMAIL_FROM='CCB Technologies <$box>'\nMAIL_TO=$box\n" "$password" | ssh "$host" 'cd /opt/ccb-site && umask 077 && cp .env .env.before-mail &&
  { grep -vE "^(EMAIL_(HOST|PORT|USERNAME|PASSWORD|FROM)|MAIL_TO)=|^# Sends sign-in codes" .env.before-mail; cat; } > .env.new && mv .env.new .env &&
  docker compose -p ccb-site -f deploy/compose.yaml --project-directory . up -d app >/dev/null 2>&1 && sleep 3 && docker logs --tail 1 ccb-app'
echo "Done. Sign-in codes, password resets and contact messages now go out from $box."
