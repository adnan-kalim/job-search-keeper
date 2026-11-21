import { IMPORTS } from '../../public/schema.js';
import { parseConfirmation, SUBJECT_PHRASES } from './parse.js';

const FIRST_LOOKBACK_DAYS = 60;
// Re-check a little before the last sync, in case mail arrived late.
const OVERLAP_DAYS = 2;
const MAX_MESSAGES_PER_SYNC = 300;
const DAY_MS = 24 * 60 * 60 * 1000;

function gmailDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}/${month}/${day}`;
}

export function buildQuery(since) {
  const subjects = SUBJECT_PHRASES.map((phrase) => `subject:"${phrase}"`).join(' ');
  // {a b c} is Gmail's syntax for "any of".
  return `after:${gmailDate(since)} {${subjects}}`;
}

function normalizeName(value) {
  return (value || '')
    .toLowerCase()
    .replace(/\b(?:inc|llc|ltd|gmbh|corp|corporation|co|plc)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

// Points at an existing application that looks like the same one, so the
// review tray can say "already tracked?" instead of silently skipping it.
function findPossibleDuplicate(applications, candidate) {
  const company = normalizeName(candidate.company);
  if (!company) {
    return '';
  }
  const role = normalizeName(candidate.role);
  const match = applications.find((app) => {
    if (normalizeName(app.company) !== company) {
      return false;
    }
    const appRole = normalizeName(app.role);
    return !role || !appRole || appRole === role;
  });
  return match ? match.id : '';
}

// `lookbackDays` forces a fixed window (e.g. a 60-day backfill) instead of
// "since the last sync". Emails already seen are skipped either way.
export async function runImport({ store, gmail, now = new Date(), lookbackDays = null }) {
  const state = store.getMeta('gmail') || {};
  let since;
  if (lookbackDays) {
    since = new Date(now.getTime() - lookbackDays * DAY_MS);
  } else if (state.lastSyncAt) {
    since = new Date(new Date(state.lastSyncAt).getTime() - OVERLAP_DAYS * DAY_MS);
  } else {
    since = new Date(now.getTime() - FIRST_LOOKBACK_DAYS * DAY_MS);
  }

  const ids = await gmail.searchMessageIds(buildQuery(since), MAX_MESSAGES_PER_SYNC);
  const seen = new Set(store.list(IMPORTS).map((item) => item.messageId));
  const applications = store.list('applications');

  let found = 0;
  for (const id of ids) {
    if (seen.has(id)) {
      continue;
    }
    const message = await gmail.getMessage(id);
    const parsed = parseConfirmation(message);
    if (!parsed) {
      continue;
    }
    store.create(IMPORTS, {
      ...parsed,
      messageId: id,
      status: 'pending',
      subject: message.subject,
      from: message.from,
      possibleDuplicateId: findPossibleDuplicate(applications, parsed),
    });
    found += 1;
  }

  store.setMeta('gmail', { ...state, lastSyncAt: now.toISOString(), lastError: null });
  return { checked: ids.length, found };
}
