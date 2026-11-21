// Backfills applications from Gmail confirmation emails.
//
//   npm run import-gmail                # last 60 days
//   npm run import-gmail -- --days 30
//
// Confident finds are added to Applications; ones that need a human look wait
// in the review tray; rejections and other mail are listed as skipped.
//
// It talks to the running Daybook server rather than the data file directly:
// the server keeps the data in memory, so writing the file behind its back
// would be overwritten on its next save.

const DEFAULT_DAYS = 60;

function readArgs(argv) {
  const args = { days: DEFAULT_DAYS };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--days') {
      args.days = Number(argv[i + 1]);
      i += 1;
    } else {
      throw new Error(`Unknown option: ${argv[i]}`);
    }
  }
  if (!Number.isInteger(args.days) || args.days < 1 || args.days > 365) {
    throw new Error('--days must be a whole number from 1 to 365');
  }
  return args;
}

async function call(base, method, path, body) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const response = await fetch(base + path, init);
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json.error || String(response.status));
  }
  return json;
}

function label(item) {
  return `${item.company || '(company?)'} · ${item.role || '(role?)'}`;
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  const port = process.env.PORT || 4321;
  const base = `http://127.0.0.1:${port}`;

  let status;
  try {
    status = await call(base, 'GET', '/api/gmail/status');
  } catch {
    console.error(`Daybook isn't running on ${base}. Start it with "npm start" in another terminal, then run this again.`);
    process.exit(1);
  }
  if (!status.configured) {
    console.error('Gmail isn\'t set up yet: data/google-credentials.json is missing. Follow docs/gmail-setup.md (steps 1–6).');
    process.exit(1);
  }
  if (!status.connected) {
    console.error(`Gmail isn't connected yet. Open ${base}/#applications, click "Connect Gmail", then run this again.`);
    process.exit(1);
  }

  console.log(`Searching Gmail for application emails from the last ${args.days} days…`);
  const result = await call(base, 'POST', '/api/gmail/sync', { lookbackDays: args.days });
  console.log(`Checked ${result.checked} emails: ${result.added} added, ${result.review} to review, ${result.skipped} skipped.`);

  const data = await call(base, 'GET', '/api/data');
  if (data.imports.length > 0) {
    console.log(`\nWaiting in the review tray (Applications tab): ${data.imports.length}`);
    for (const item of data.imports) {
      console.log(`  ${item.dateApplied}  ${label(item)}  — ${(item.reasons || []).join('; ')}`);
    }
  }
  if (result.skipped > 0) {
    console.log(`\nSkipped emails are listed under "Skipped emails" on the Applications tab.`);
  }
}

main().catch((error) => {
  console.error(`Import failed: ${error.message}`);
  process.exit(1);
});
