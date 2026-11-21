# Decisions

## 2026-11-21 10:40: Local web app, no dependencies
Daybook is a small Node.js server plus a plain HTML/CSS/JS page. It uses only Node built-ins: no npm packages and no UI framework.
**Why:** it's a personal tool. Zero install steps, nothing to keep updated, and the code stays readable. Node 22 was already installed.

## 2026-11-21 10:45: One JSON file for storage
All records live in `data/tracker.json`, held in memory and rewritten on every change through a temp file plus rename. A dated copy is made once a day in `data/backups/`.
**Why:** the data is small (hundreds of records), and a file the owner can open, copy and back up beats a database here. The rename means a crash can't leave a half-written file.

## 2026-11-21 10:50: One shared schema
`public/schema.js` describes every table and field. The server uses it to drop unknown fields and validate input, and the browser builds its forms from it.
**Why:** adding or changing a field is one edit instead of three.

## 2026-11-21 11:05: Industry contacts and professors share one Outreach table
A single lean table with an Industry / Academic `type`, rather than separate Contacts and Professor tables.
**Why:** the user asked for one table with fewer columns. Anything specific to a person goes in notes.

## 2026-11-21 12:30: The dashboard records completed work, not a to-do list
The Today page shows this week's time and output, a 14-day time chart and a small, non-alarming "Next up". There are no status breakdowns, overdue alarms or day-by-day journal.
**Why:** the user framed Daybook as a record of what they've done. They rejected status metrics as to-do framing and the journal as fluff.

## 2026-11-21 12:40: Weeks run Sunday to Saturday
`WEEK_STARTS_ON = 0` in `public/js/dates.js`.
**Why:** this matches the Claude Design mockups ("15–21 Nov"). It's a single constant to flip to Monday.

## 2026-11-21 13:00: Gmail import uses read-only OAuth, pattern rules and a review tray
Sign-in is Google's Desktop-app OAuth flow with PKCE, implemented by hand, with the `gmail.readonly` scope. Confirmation emails are recognised by regex rules (`src/gmail/parse.js`) and land in a review tray. Nothing is added without a click.
**Why:** the user chose read-only access over an IMAP app password (narrower access, no package needed) and rules over the Claude API (free, offline). Rules miss unusual wording, so a human check prevents junk rows and duplicates.

## 2026-11-21 13:10: The local server defends itself against web pages
The server binds to 127.0.0.1, rejects requests whose Host header isn't 127.0.0.1 or localhost (DNS rebinding), rejects writes from other origins, and accepts only JSON bodies.
**Why:** the server holds personal data and a Gmail token. Without these checks, any website open in the same browser could read or change it.

## 2026-11-21 13:20: Fonts load from Google Fonts for now
Newsreader and Instrument Sans come from fonts.googleapis.com. Without internet the page falls back to Georgia and the system sans.
**Why:** this gets the designed look without downloading files yet. Bundling the fonts into `public/fonts/` would make the app fully offline, and that needs the user's OK to download.

## 2026-11-21 13:30: Fonts are bundled in public/fonts (supersedes the entry above)
The Latin and Latin Extended variable woff2 files for Newsreader and Instrument Sans (about 500 KB in total) are served from `public/fonts/`, with their OFL licenses alongside. Daybook makes no requests to Google Fonts.
**Why:** the user asked for it. The app now looks the same offline and doesn't contact a third party on every page load. Other scripts, such as Cyrillic or Vietnamese, fall back to Georgia or the system sans.

## 2026-11-21 15:10: The Google sign-in stays in Testing mode
Daybook's Google Cloud app isn't published, so Google ends its Gmail access every 7 days. When that happens, Daybook drops the dead token and shows a "reconnect" message.
**Why:** publishing needs a public home page, a privacy policy and a verified domain. That's too much for a one-person tool, and the user chose not to publish. One click a week is the cost.

## 2026-11-21 15:40: The email parser gives three verdicts and stays rule-based
`parseEmail` normalizes the email, classifies it (confirmation, rejection, interview or other), extracts company and role with rules tagged strong or weak, then returns `match`, `partial` or `none`. Matches are added automatically, partials wait in the review tray with the shaky fields flagged, and everything else is listed as skipped with a reason.
**Why:** the first, single-pass parser turned real emails into junk rows ("the", "following", whole sentences). The user wants the project to stay free, so no LLM. Most confirmations come from a handful of hiring-system templates, and asking the user only when unsure keeps junk out without losing anything.

## 2026-11-21 15:45: Real emails test the parser locally, made-up ones in git
`test/fixtures/local/` (git-ignored) holds the user's real confirmation emails and their hand-reviewed expected results. `test/parse.test.js` carries one made-up email per template, with fictional companies.
**Why:** the parser has to be checked against real mail, but the pushed repo shouldn't reveal where the user applied.
