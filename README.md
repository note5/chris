# Christopher Bartonjo - portfolio and blog

Live at https://ccb-technologies.co.ke.

- `app/` is the website: a small Node server (Hono) with an SQLite database. `content.js` holds the roles, projects and skills, `views.js` the pages, `static/` the CSS, fonts, logo and CV.
- `admin/` is the private admin page (Vue and Quasar): blog posts, images, contact messages.
- `deploy/` holds the server files. Everything runs in Docker from `/opt/ccb-site`: `ccb-site` (Caddy, in front), `ccb-app`, `ccb-umami` and `ccb-umami-db`. Traefik finds `ccb-site` by its Docker labels.
- `index.html` and `404.html` in the root only redirect the old GitHub Pages address.

## Write a post

1. `ssh -N -L 8200:127.0.0.1:8200 "$(cat .deploy-host)"`
2. Go to http://localhost:8200/admin. The password is `ADMIN_PASSWORD` in `.env` in this folder.

Drag, paste or upload pictures anywhere in the text, also in the middle of a sentence. Several next to each other become a row. Click one to place it (full, wide, left or right with text beside it, in the sentence) and to add a caption.
The files go to the server and the post only holds links. The Images page shows which post uses each one.

Posts are stored as Markdown. A picture is `![description](/images/x.webp "caption"){right small}` and a video is `youtube:VIDEO_ID` on its own line.

The admin page answers 404 on the public address. To change the password (12 characters or more), edit `.env` and run `bash deploy/deploy.sh`. `.env` is not in git. Put the value in single quotes if it has `#` or spaces.

## Contact messages

They are always saved and shown in the admin page. To also get them by email, add these to `/opt/ccb-site/.env` on the server and run the deploy again:

```
SMTP_URL=smtps://user:password@host:465
MAIL_FROM=address the mail server lets you send from
MAIL_TO=where you want to read them
```

## Change the site

- Run it here: `npm install`, `npm run admin`, `npm run dev`, then http://127.0.0.1:8940
- Test: `npm test`
- Publish: `bash deploy/deploy.sh`. It reads the server from `.deploy-host` (one line, `user@address`, not in git).

## API

`GET /api/posts` and `GET /api/posts/<address>` return the published posts as JSON. The rest is under `/api/admin/` and needs a sign-in.

## Visitor counts (Umami)

The site passes on only the tracker, the recorder and what they send (`deploy/Caddyfile`). Replays and heatmaps are switched on in the website's settings in Umami; what people type into forms is always masked. To open the dashboard:

1. `ssh -N -L 3000:127.0.0.1:3000 "$(cat .deploy-host)"`
2. Go to http://localhost:3000. The login is in `/opt/ccb-site/umami-admin.txt` on the server.

## Data

Posts, images and messages are in the Docker volume `ccb-site_site-data`, visitor counts in `ccb-site_umami-db`. Secrets are in `/opt/ccb-site/.env`. None of it is in git.
