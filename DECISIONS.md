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

## 2026-11-28 15:00: "Where the time went" donut uses fixed, colour-blind-checked category colours
The home page shows this week's minutes per activity category as a donut with a legend that lists each category's time and share. Each category's colour comes from its position in `ACTIVITY_CATEGORIES` (`--cat-1` to `--cat-8` in `styles.css`, with "Other" in grey), not from its size, and slices run in that same order.
**Why:** the user asked for a pie chart. Fixed colours mean a category looks the same every week. The eight-colour order was checked for colour-blind separation against Daybook's light and dark card surfaces, so the order should stay as it is; a ninth category (besides "Other") would need a new colour, checked the same way. The legend carries the exact figures, because three of the light-mode colours are faint against the card and pie slices are hard to compare by eye.

## 2026-11-30 12:00: The Gmail search also matches "your interest in" subjects and "received your application" anywhere
`buildQuery` now adds `subject:"your interest in"` and a whole-email phrase `"received your application"` to the subject phrases.
**Why:** a Workday confirmation titled "Thank you in your interest in Software Engineer Intern - Summer 2027" was never fetched, though the parser read it fine. Subjects vary too much to list, so the body phrase is a safety net. This fetches more rejections and other mail, which the parser already lists as skipped; the per-sync cap still bounds the work.

## 2026-11-30 12:30: Record tables are split into one table per day, 50 records per page
Every tab (Applications, Outreach, Activity, Interviews) sorts newest first, takes 50 records per page, and shows each day's records as its own table under a "Today" / "Yesterday" / "Fri 27 Nov" heading. A day can continue onto the next page. Records without a date go in a "No date" table at the end.
**Why:** the user asked for it; one long table got hard to scan. Columns have fixed percentage widths (`table-layout: fixed`, set per layout in `table.js`), so the separate tables line up with each other. Below 1000px wide the tables scroll sideways instead of squeezing.

## 2026-12-03 00:15: Sharing Daybook: a zip with a one-click Windows setup that also updates
`npm run share` builds `dist/Daybook.zip` from the last commit (`git archive`, so `data/` and the git-ignored test emails can't leak) and adds `data/google-credentials.json`. In the zip, `Set up Daybook.cmd` runs `scripts/setup-daybook.ps1`, which installs Node.js LTS through winget if Node 22+ is missing, mirrors the app into `%LOCALAPPDATA%\Daybook` (robocopy `/MIR` with `data` excluded), copies the credentials only when none are installed yet, unblocks the downloaded files and creates Desktop and Start menu shortcuts. Running it again is the update path. It refuses while Daybook is open, so old server code never serves new page files.
**Why:** the user's sister wants to use Daybook on her own Windows PC without any developer steps. A fixed install folder separate from the download means updates can't strand her data in an old folder. The person receiving it shares the user's Google Cloud app as a test user: Google treats Desktop-app client secrets as non-confidential, and each person's token stays on their own machine, so this skips the 10-minute Google Cloud setup without giving the user access to their mail. A single .exe (Node SEA) was set aside: it needs an npm package to build and a rework of static file serving, and an unsigned exe still triggers SmartScreen.

## 2026-12-05 20:55: Parser accuracy is judged from what the user did, not from new logging
The Analytics tab (`src/gmail/accuracy.js`) scores the Gmail parser from the import records Daybook already keeps. Each record holds the parser's verdict and fields, and is compared with what happened next. Added and kept counts as right. Dismissed after review, or added then deleted, counts as wrong. Skipped and later rescued with "Review anyway" counts as a miss. Company and role are compared with the application as it is now, ignoring spaces and punctuation. Applications added by hand since the first Gmail check are listed as "possibly missed", not counted, because many never had a confirmation email (referrals, unfinished applications). Weeks group by when the email was checked, so a parser change shows up in the week it shipped.
**Why:** the user wanted to track accuracy. Every signal was already in `tracker.json`, so the tab also covers emails from before it existed, and there is no second log to keep in step. The figures are computed on the server and sent with `/api/data`, because the page only receives pending imports. The tradeoff: an edit made later for unrelated reasons (shortening a role to "SDE Intern") counts as a parser fix.
