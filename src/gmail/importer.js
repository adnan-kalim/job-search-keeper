import { IMPORTS } from '../../public/schema.js';
import { validateRecord } from '../validate.js';
import { parseEmail, SUBJECT_PHRASES, BODY_PHRASES } from './parse.js';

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
  const subjects = SUBJECT_PHRASES.map((phrase) => `subject:"${phrase}"`);
  const bodies = BODY_PHRASES.map((phrase) => `"${phrase}"`);
  // {a b c} is Gmail's syntax for "any of".
  return `after:${gmailDate(since)} {${subjects.concat(bodies).join(' ')}}`;
}

function normalizeName(value) {
  return (value || '')
    .toLowerCase()
    .replace(/\b(?:inc|llc|ltd|gmbh|corp|corporation|co|plc)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

// Compares a parsed email with applications already tracked:
//   "same"  - same company and same role: nothing new to add
//   "maybe" - same company, and one side has no role: the user decides
//   null    - nothing similar
function findOverlap(applications, parsed) {
  const company = normalizeName(parsed.company);
  if (!company) {
    return null;
  }
  const role = normalizeName(parsed.role);
  let maybe = null;
  for (const app of applications) {
    if (normalizeName(app.company) !== company) {
      continue;
    }
    const appRole = normalizeName(app.role);
    if (role && appRole === role) {
      return { kind: 'same', application: app };
    }
    if (!role || !appRole) {
      maybe = maybe || { kind: 'maybe', application: app };
    }
  }
  return maybe;
}

function describe(app) {
  return [app.company, app.role].filter(Boolean).join(' · ');
}

// `lookbackDays` forces a fixed window (e.g. a 60-day backfill) instead of
// "since the last sync". Emails already seen are skipped either way.
//
// Each new email ends up as one import record:
//   match   -> added to Applications straight away (status "added")
//   partial -> waits in the review tray (status "pending")
//   none    -> listed under "Skipped emails" (status "skipped")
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
  const counts = { checked: ids.length, added: 0, review: 0, skipped: 0 };

  // Oldest first, so when two emails describe the same application the
  // earlier one is the one that gets added.
  const messages = [];
  for (const id of ids) {
    if (!seen.has(id)) {
      messages.push(await gmail.getMessage(id));
    }
  }
  messages.sort((a, b) => a.receivedAt - b.receivedAt);

  for (const message of messages) {
    const parsed = parseEmail(message);
    const record = {
      messageId: message.id,
      subject: message.subject,
      from: message.from,
      verdict: parsed.verdict,
      kind: parsed.kind,
      reasons: parsed.reasons,
      company: parsed.company,
      role: parsed.role,
      companyConfidence: parsed.companyConfidence,
      roleConfidence: parsed.roleConfidence,
      dateApplied: parsed.dateApplied,
      source: parsed.source,
      link: parsed.link,
      possibleDuplicateId: '',
    };

    if (parsed.verdict === 'none') {
      store.create(IMPORTS, { ...record, status: 'skipped' });
      counts.skipped += 1;
      continue;
    }

    // Re-read each time: an earlier email in this batch may have just been added.
    const overlap = findOverlap(store.list('applications'), parsed);
    if (overlap && overlap.kind === 'same') {
      store.create(IMPORTS, {
        ...record,
        status: 'skipped',
        reasons: [`Already tracked as ${describe(overlap.application)}`],
        possibleDuplicateId: overlap.application.id,
      });
      counts.skipped += 1;
      continue;
    }

    let status = parsed.verdict === 'match' ? 'add' : 'pending';
    if (overlap && overlap.kind === 'maybe') {
      status = 'pending';
      record.reasons = [...record.reasons, `Maybe already tracked as ${describe(overlap.application)}`];
      record.possibleDuplicateId = overlap.application.id;
    }

    if (status === 'pending') {
      store.create(IMPORTS, { ...record, status: 'pending' });
      counts.review += 1;
      continue;
    }

    const application = store.create('applications', validateRecord('applications', {
      company: parsed.company,
      role: parsed.role,
      status: 'Applied',
      dateApplied: parsed.dateApplied,
      source: parsed.source,
      link: parsed.link,
      notes: `Added from Gmail: “${message.subject}”`,
    }));
    store.create(IMPORTS, { ...record, status: 'added', applicationId: application.id });
    counts.added += 1;
  }

  store.setMeta('gmail', { ...state, lastSyncAt: now.toISOString(), lastError: null });
  return counts;
}
