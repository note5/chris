import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import nodemailer from 'nodemailer';
import { openDb, useLogin } from './db.js';
import { createApp } from './app.js';

const env = process.env, dataDir = env.DATA_DIR ?? './data', dev = !!env.DEV;
mkdirSync(dataDir, { recursive: true });

// Email is for sign-in codes. Contact messages are always saved; with MAIL_TO set they are emailed too.
let sendMail = null, sendCode = null;
if (env.EMAIL_HOST && env.EMAIL_USERNAME && env.EMAIL_PASSWORD) {
  const port = Number(env.EMAIL_PORT || 587), from = env.EMAIL_FROM || env.EMAIL_USERNAME;
  const smtp = nodemailer.createTransport({ host: env.EMAIL_HOST, port, secure: port === 465, requireTLS: port !== 465, connectionTimeout: 15000, socketTimeout: 20000,
    auth: { user: env.EMAIL_USERNAME, pass: env.EMAIL_PASSWORD } });
  sendCode = (to, code, use) => smtp.sendMail(use === 'reset' ? { from, to, subject: `Password reset code ${code}`,
    text: `Your code to set a new password is ${code}\n\nIt works once and for 10 minutes.\nIf you didn't ask for it, ignore this email. Your password stays the same.\n` } : { from, to, subject: `Sign-in code ${code}`,
    text: `Your sign-in code is ${code}\n\nIt works once and for 10 minutes.\nIf you didn't just try to sign in, someone knows your password: change it.\n` });
  if (env.MAIL_TO) sendMail = m => smtp.sendMail({
    from, to: env.MAIL_TO, replyTo: { name: m.name, address: m.email },
    subject: `Website: ${m.subject || 'message from ' + m.name}`, text: `${m.name} <${m.email}>\n\n${m.body}`,
  });
}

const db = openDb(join(dataDir, 'site.db'));
if (env.ADMIN_USER && env.ADMIN_PASSWORD) useLogin(db, env.ADMIN_USER, env.ADMIN_PASSWORD, env.ADMIN_EMAIL);
const app = createApp({
  db, dataDir, sendMail, sendCode, secureCookie: !dev,
  adminHost: env.ADMIN_HOST || null, // the public address of the editor; localhost always works too
});
const server = serve({ fetch: app.fetch, port: Number(env.PORT ?? 8000), hostname: dev ? '127.0.0.1' : '0.0.0.0' },
  i => console.log(`listening on ${i.port}, email ${sendCode ? 'on' : 'off'}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(); process.exit(0); });
