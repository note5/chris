# Christopher Bartonjo - portfolio and blog

Live at https://ccb-technologies.co.ke.

- `app/` is the website: a small Node server (Hono) with an SQLite database. `content.js` holds the roles, projects and skills, `views.js` the pages, `static/` the CSS, fonts, logo and CV.
- `admin/` is the private admin page (Vue and Quasar): blog posts, images, contact messages.
- `deploy/` holds the server files. Everything runs in Docker from `/opt/ccb-site`: `ccb-site` (Caddy, in front), `ccb-app`, `ccb-umami` and `ccb-umami-db`. Traefik finds `ccb-site` by its Docker labels.
- `index.html` and `404.html` in the root only redirect the old GitHub Pages address.

## Write a post

Go to https://ccb-technologies.co.ke/admin. Sign in with `ADMIN_USER` (or `ADMIN_EMAIL`) and `ADMIN_PASSWORD` from `.env` in this folder, then the code sent to `ADMIN_EMAIL`.
Or add a passkey on the Account page once, and sign in with Touch ID, Face ID or the device PIN alone.
If email or that address is down: `ssh -N -L 8200:127.0.0.1:8200 "$(cat .deploy-host)"`, then http://localhost:8200/admin, where the password alone is enough.

Drag, paste or upload pictures anywhere in the text, also in the middle of a sentence. Several next to each other become a row. Click one to place it (full, wide, left or right with text beside it, in the sentence) and to add a caption.
The files go to the server and the post only holds links. The Images page shows which post uses each one.

Posts are stored as Markdown. A picture is `![description](/images/x.webp "caption"){right small}` and a video is `youtube:VIDEO_ID` on its own line.

`/admin` is https only, up to the server. Change the password (12 characters or more) on the Account page, or with "Forgot password?" on the sign-in page, which emails a code to `ADMIN_EMAIL`. A deploy keeps it. To change the username, or to set the password from the Mac, edit `.env` and run `bash deploy/deploy.sh`: `.env` is only used when it has changed since the last deploy. `.env` is not in git. Put the value in single quotes if it has `#` or spaces.

## Content list

https://ccb-technologies.co.ke/admin/content has one row per topic with the state of its blog post, short, long video, LinkedIn, TikTok and X post. The blog state comes from the post itself, the rest is set by hand or from the Mac:

- Show it: `bash deploy/track.sh`
- Change it, one topic per line. Only what is named changes: `echo '{"topic":"My topic","short":{"status":"scheduled","at":"2027-01-28T20:00+03:00","url":"https://youtu.be/ID"}}' | bash deploy/track.sh -`

## Contact messages

They are always saved and shown in the admin page. The server's `/opt/ccb-site/.env` has the email account for sign-in codes
(`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USERNAME`, `EMAIL_PASSWORD`, `EMAIL_FROM`). `bash deploy/mail.sh` asks for the mailbox password and switches to info@ccb-technologies.co.ke. Add `MAIL_TO=address` there to get contact messages by email too.

## Change the site

- Run it here: `npm install`, `npm run admin`, `npm run dev`, then http://127.0.0.1:8940
- Test: `npm test`
- Publish: `bash deploy/deploy.sh`. It reads the server from `.deploy-host` (one line, `user@address`, not in git).

## API

`GET /api/posts` and `GET /api/posts/<address>` return the published posts as JSON, for anyone.

The editor's API is under `/api/admin/` and needs its sign-in:

| | |
|---|---|
| `GET posts` | all posts, drafts too |
| `POST posts`, `PUT posts/<id>` | JSON with `title`, `slug`, `summary`, `body` (Markdown), `cover`, `published`, `publish_at`. PUT replaces the whole post, so send every field. |
| `GET images`, `POST images` | list, or upload one as form field `file`; the answer has its `url` |
| `POST preview` | JSON with `body`, returns the HTML |

Upload the pictures first, then put their `url` in the text.

## Visitor counts (Umami)

The site passes on only the tracker, the recorder and what they send (`deploy/Caddyfile`). Replays and heatmaps are switched on in the website's settings in Umami; what people type into forms is always masked.

The dashboard is at https://stats.ccb-technologies.co.ke. The login is in `/opt/ccb-site/umami-admin.txt` on the server.
If that address is down: `ssh -N -L 3000:127.0.0.1:3000 "$(cat .deploy-host)"`, then http://localhost:3000.

## Writing posts

- A line `Read more: [A](/blog/a), [B](/blog/b)` only shows the posts that are published. Links to drafts and scheduled posts appear by themselves later.
- A post with 8 or more `##` headings gets a contents list at the top.

## Data

Posts, images and messages are in the Docker volume `ccb-site_site-data`, visitor counts in `ccb-site_umami-db`. Secrets are in `/opt/ccb-site/.env`. None of it is in git.
