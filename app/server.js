import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import nodemailer from 'nodemailer';
import { openDb, usePassword } from './db.js';
import { createApp } from './app.js';

const env = process.env, dataDir = env.DATA_DIR ?? './data', dev = !!env.DEV;
mkdirSync(dataDir, { recursive: true });

// Contact messages are always saved. With SMTP_URL set they are also emailed to MAIL_TO.
let sendMail = null;
if (env.SMTP_URL && env.MAIL_TO && env.MAIL_FROM) {
  const smtp = nodemailer.createTransport(env.SMTP_URL);
  sendMail = m => smtp.sendMail({
    from: env.MAIL_FROM, to: env.MAIL_TO, replyTo: { name: m.name, address: m.email },
    subject: `Website: ${m.subject || 'message from ' + m.name}`, text: `${m.name} <${m.email}>\n\n${m.body}`,
  });
}

const db = openDb(join(dataDir, 'site.db'));
if (env.ADMIN_PASSWORD) usePassword(db, env.ADMIN_PASSWORD);
const app = createApp({
  db, dataDir, sendMail, secureCookie: !dev,
  adminHosts: (env.ADMIN_HOSTS ?? 'localhost,127.0.0.1').split(','),
});
const server = serve({ fetch: app.fetch, port: Number(env.PORT ?? 8000), hostname: dev ? '127.0.0.1' : '0.0.0.0' },
  i => console.log(`listening on ${i.port}, email ${sendMail ? 'on' : 'off'}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(); process.exit(0); });
