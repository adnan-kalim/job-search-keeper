// Backfills applications from Gmail confirmation emails.
//
//   npm run import-gmail                 # last 60 days, found emails wait in the review tray
//   npm run import-gmail -- --add        # ...and add every complete one as an application
//   npm run import-gmail -- --days 30
//
// It talks to the running Daybook server rather than the data file directly:
// the server keeps the data in memory, so writing the file behind its back
// would be overwritten on its next save.

const DEFAULT_DAYS = 60;

function readArgs(argv) {
  const args = { days: DEFAULT_DAYS, add: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--add') {
      args.add = true;
    } else if (argv[i] === '--days') {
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
    const details = json.fieldErrors ? ` (${Object.keys(json.fieldErrors).join(', ')})` : '';
    throw new Error(`${json.error || response.status}${details}`);
  }
  return json;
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

  console.log(`Searching Gmail for application confirmations from the last ${args.days} days…`);
  const result = await call(base, 'POST', '/api/gmail/sync', { lookbackDays: args.days });
  console.log(`Checked ${result.checked} emails, ${result.found} new confirmation${result.found === 1 ? '' : 's'} found.`);

  const data = await call(base, 'GET', '/api/data');
  const pending = data.imports;
  if (pending.length === 0) {
    console.log('Nothing waiting for review.');
    return;
  }

  if (!args.add) {
    console.log(`\n${pending.length} waiting in the review tray (Applications tab):`);
    for (const item of pending) {
      console.log(`  ${item.dateApplied}  ${item.company || '(company?)'} · ${item.role || '(role?)'}`);
    }
    console.log('\nAdd them in the app, or run again with --add to add every complete one.');
    return;
  }

  let added = 0;
  const leftForReview = [];
  for (const item of pending) {
    // Incomplete or possibly-duplicate finds stay in the tray for a human look.
    if (!item.company || !item.role || item.possibleDuplicateId) {
      leftForReview.push(item);
      continue;
    }
    await call(base, 'POST', `/api/imports/${item.id}/accept`, { company: item.company, role: item.role });
    console.log(`  added  ${item.dateApplied}  ${item.company} · ${item.role}`);
    added += 1;
  }
  console.log(`\nAdded ${added} application${added === 1 ? '' : 's'}.`);

  if (leftForReview.length > 0) {
    console.log(`${leftForReview.length} left in the review tray (missing company or role, or maybe already tracked):`);
    for (const item of leftForReview) {
      const reason = item.possibleDuplicateId ? 'maybe already tracked' : 'missing details';
      console.log(`  ${item.dateApplied}  ${item.company || '(company?)'} · ${item.role || '(role?)'}  — ${reason}`);
    }
  }
}

main().catch((error) => {
  console.error(`Import failed: ${error.message}`);
  process.exit(1);
});
