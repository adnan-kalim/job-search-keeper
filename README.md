# Daybook

A calm, local record of the work you put into a job search: applications, outreach to industry contacts and professors, work sessions and interviews. Applications can be added from Gmail confirmation emails.

Everything runs on your computer. Your data is one readable JSON file, the app only listens on `127.0.0.1`, and it works offline (Gmail import aside).

## Run it

Needs Node.js 22 or newer. There are no packages to install.

```powershell
npm start
```

Then open <http://127.0.0.1:4321>.

To use another port: `$env:PORT = 5000; npm start`.

## What's where

| Tab | What it holds |
|---|---|
| **Today** | This week's time and output at a glance, the 14-day time chart (click a bar to see that day's work), and a few gentle reminders |
| **Applications** | Every role you applied to, plus the Gmail review tray |
| **Outreach** | Industry contacts and professors in one list (Industry / Academic) |
| **Activity** | Work sessions: what you did, how long, and what it related to |
| **Interviews** | Each conversation, linked to an application or an outreach person |

## Your data

- `data/tracker.json` holds all your records. You can read it, copy it or back it up like any file.
- `data/backups/` gets a copy of `tracker.json` once a day, the first time Daybook starts that day.
- `data/google-credentials.json` and `data/gmail-token.json` exist only if you connect Gmail.

`data/` is in `.gitignore`, so none of it is committed if you put the project under git.

## Gmail import

See [docs/gmail-setup.md](docs/gmail-setup.md). In short: you create a free Google Cloud "Desktop app" client, drop its JSON into `data/`, then click **Connect Gmail**. Access is read-only.

Once connected, Daybook checks for new confirmation emails every hour while it's running. **Check now** on the Applications tab runs a check whenever you like. Found applications wait in a tray until you **Add** or **Dismiss** them.

### Backfill past emails

With Daybook running (`npm start`) and Gmail connected, run this in a second terminal:

```powershell
npm run import-gmail
```

It searches the last 60 days and puts what it finds in the review tray. Options:

| Option | Effect |
|---|---|
| `-- --add` | Also adds every find that has both a company and a role as an application. Finds missing details, or that look like an application you already track, stay in the tray. |
| `-- --days 30` | Search a different window (1–365 days). |

Running it again is safe: an email is never imported twice.

## Development

```powershell
npm test
```

| Path | Purpose |
|---|---|
| `public/schema.js` | The fields of every table. Server validation and the browser's forms both read it, so a new field is one edit here |
| `src/store.js` | The JSON file store: safe writes, daily backups, clearing links when a record is deleted |
| `src/validate.js` | Checks incoming records against the schema |
| `src/app.js` | HTTP server: API, Gmail routes, static files |
| `src/gmail/` | Read-only Google sign-in, Gmail API client, confirmation-email parser, importer |
| `public/js/` | The browser app: dashboard, tables, form, Gmail tray |
| `public/fonts/` | Newsreader and Instrument Sans, bundled so the app works offline (SIL Open Font License) |
| `scripts/import-gmail.js` | The Gmail backfill command |
| `DECISIONS.md` | Why things are the way they are |
