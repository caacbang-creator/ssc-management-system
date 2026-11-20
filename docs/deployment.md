# Deployment guide (W16)

How to put the system online. The app needs **one Node.js web service** and **one MySQL (or MariaDB) database**.
Any host that offers both works. The steps below are written for a typical "web service + managed MySQL" host;
names of buttons differ between hosts.

> **Decision for the team:** which host to use. Check that it offers MySQL 8 (or MariaDB 10.4+), lets you set
> environment variables, gives HTTPS, and that its free tier is allowed for a school project.
> Never put real student data on a free host — the deployed copy uses the fake seed data only.

## 1. Before you start
- `npm test` passes on your computer.
- The branch you deploy has been reviewed and merged into `main`.
- `npm audit --omit=dev` shows 0 vulnerabilities.

## 2. Create the database
1. Create a MySQL database on the host. Note its host name, port, user, password and database name.
2. Allow connections from the web service (most hosts do this automatically inside the same account).

## 3. Create the web service
1. Connect the GitHub repository and choose the `main` branch.
2. **Build command:** `npm ci --omit=dev` (installs exactly the versions in `package-lock.json`, without the test tools)
3. **Start command:** `npm start` (runs `server.js`, which listens on `process.env.PORT` — the host sets it)
4. **Node version:** 22 or 24.

## 4. Environment variables (the host's settings page — never a file in the repository)

| Name | Value |
|---|---|
| `NODE_ENV` | `production` (turns on secure cookies and `trust proxy`, C39) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | from step 2 |
| `SESSION_SECRET` | a **new** random string of 64 characters (not the one on your computer) |
| `SEED_PASSWORD` | a **new** demo password, shared only with the team and the panel |
| `SITE_URL` | the public address, e.g. `https://your-app.example.com` (used in e-mail links) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | optional; empty = e-mails are only logged |

## 5. Create the tables and demo data (once)
Run `npm run db:reset` once from the host's shell (or from your computer with the host's database values in a
temporary `.env` — delete it afterwards). **It deletes everything in that database**, so never run it again after
real people have started using the site.

## 6. Check the deployed site
- [ ] The home page opens over `https://`
- [ ] Log in as the SASO head; log out; log in again
- [ ] Restart the service; you are still logged in (sessions are in the database, C39)
- [ ] Response headers include `Content-Security-Policy` and `Strict-Transport-Security`
- [ ] A wrong URL shows the 404 page; nothing shows a stack trace
- [ ] Uploaded photos appear. **Note:** many hosts erase files on every deploy. If photos disappear after a
      redeploy, record it in Known issues (`docs/turnover.md`); a permanent fix needs file storage the host keeps.

Write the deployed URL in `README.md` and in the turnover note.
