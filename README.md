# Daybook

A calm, local record of the work you put into a job search: applications, outreach to industry contacts and professors, work sessions and interviews. Applications can be added from Gmail confirmation emails.

Everything runs on your computer. Your data is one readable JSON file, the app only listens on `127.0.0.1`, and it works offline (Gmail import aside).

## Run it

Needs Node.js 22 or newer. There are no packages to install.

```powershell
npm start
```

Then open <http://127.0.0.1:4321>.

Or use `scripts/start-daybook.cmd`: it starts Daybook in a minimized "Daybook server" window (if it isn't already running) and opens it in your browser. A Start menu shortcut can point at it, with `public/daybook.ico` as its icon. Closing the "Daybook server" window stops Daybook.

To use another port: `$env:PORT = 5000; npm start`.

## Share it with someone (Windows)

1. Commit your changes, then run `npm run share`. It makes `dist/Daybook.zip` from the last commit, with your `data/google-credentials.json` but none of your records.
2. In Google Cloud, add their Gmail address under **Google Auth Platform → Audience → Test users**. They can then connect Gmail with your Google app, without their own Google Cloud setup. Their sign-in token stays on their computer.
3. Send them the zip. `Read me first.txt` inside walks them through it: extract the zip, double-click **Set up Daybook**.

Setup installs Node.js with winget if needed, copies Daybook to `%LOCALAPPDATA%\Daybook`, adds Desktop and Start menu shortcuts, and opens it. To update their copy, send a new zip and have them run **Set up Daybook** again. It replaces the app files and never touches `data\`.

## What's where

| Tab | What it holds |
|---|---|
| **Today** | This week's time and output at a glance, the 14-day time chart (click a bar to see that day's work), and a few gentle reminders |
| **Applications** | Every role you applied to, plus the Gmail review tray |
| **Outreach** | Industry contacts and professors in one list (Industry / Academic) |
| **Activity** | Work sessions: what you did, how long, and what it related to |
| **Interviews** | Each conversation, linked to an application or an outreach person |
| **Analytics** | How accurately Gmail import reads your email: emails sorted right, company and role read right, fixes you made, and known misses, overall and by week |

## Your data

- `data/tracker.json` holds all your records. You can read it, copy it or back it up like any file.
- `data/backups/` gets a copy of `tracker.json` once a day, the first time Daybook starts that day.
- `data/google-credentials.json` and `data/gmail-token.json` exist only if you connect Gmail.

`data/` is in `.gitignore`, so none of it is committed if you put the project under git.

## Gmail import

See [docs/gmail-setup.md](docs/gmail-setup.md). In short: you create a free Google Cloud "Desktop app" client, drop its JSON into `data/`, then click **Connect Gmail**. Access is read-only.

Once connected, Daybook checks for new confirmation emails every hour while it's running. **Check now** on the Applications tab runs a check whenever you like.

Each email gets one of three verdicts from the pattern-rule parser (`src/gmail/parse.js`):

| Verdict | When | What happens |
|---|---|---|
| **match** | A confirmation where both company and role were read from a known template or exact phrase | Added to Applications (with a note naming the email) |
| **partial** | A confirmation, but the role isn't in the email, the company was guessed from the sender, or it may duplicate an application you have | Waits in the **Found in Gmail** tray with the shaky fields flagged; you **Add** or **Dismiss** |
| **not matched** | A rejection, interview invite, security code, digest, or a second email about something already tracked | Listed under **Skipped emails**, each with **Review anyway** |

An email is never imported twice, so deleting a wrong row is permanent.

While the Google app is in Testing mode, Google ends Daybook's access every 7 days. The Applications tab then says so, and one click on **Connect Gmail** reconnects.

### Backfill past emails

With Daybook running (`npm start`) and Gmail connected, run this in a second terminal:

```powershell
npm run import-gmail
```

It searches the last 60 days (`-- --days 30` for another window, 1–365), then prints what was added, what's waiting for review, and how many were skipped. Running it again is safe.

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
