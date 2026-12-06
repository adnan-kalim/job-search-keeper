// How accurate the Gmail parser has been, judged by what the user did with
// each email afterwards. Nothing extra is logged: every email Daybook checks
// already leaves an import record with the parser's verdict and fields, and
// the user's Add / Dismiss / Review anyway / edit / delete leave the rest.
//
// Two questions per email:
//   1. Sorting: did the parser call "application" vs "not one" correctly?
//   2. Fields: for an email that became an application, do the company and
//      role it read still match the application?
//
// Edits are compared with the application as it is now, so a role shortened
// later for other reasons ("SDE Intern") also counts as a fix.
import { toISODate, startOfWeek } from '../../public/js/dates.js';

const WEEKS_SHOWN = 8;

// "Internship- Platform" and "Internship - Platform" are the same read.
function sameText(a, b) {
  const squash = (value) => (value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return squash(a) === squash(b);
}

function judgeField(parsed, kept) {
  if (!parsed) {
    return 'missing';
  }
  return sameText(parsed, kept) ? 'right' : 'fixed';
}

// The parser's own call. A skipped email moved to the tray with "Review
// anyway" keeps its original kind, so this still shows what the parser said.
function parserSaidApplication(item) {
  return item.kind === 'confirmation';
}

function isDuplicate(item) {
  return item.status === 'skipped' && Boolean(item.possibleDuplicateId);
}

// A match goes to the tray only when it might duplicate a tracked application,
// and that adds a reason. Every other verdict goes to the tray or is skipped.
function wentToTray(item) {
  return item.verdict !== 'match' || (item.reasons || []).length > 0;
}

// One email -> what happened to it, and whether the parser got it right.
// `right` is null while the user hasn't decided yet.
function judge(item, applicationsById) {
  const said = parserSaidApplication(item);
  const application = item.applicationId ? applicationsById.get(item.applicationId) : null;

  if (item.status === 'pending') {
    return { outcome: 'waiting', right: null };
  }
  if (isDuplicate(item)) {
    return { outcome: 'duplicate', right: said };
  }
  if (item.status === 'skipped') {
    // Nobody objected, so the skip is taken as right.
    return { outcome: 'skipped', right: !said };
  }
  if (item.status === 'dismissed') {
    return { outcome: said ? 'dismissed' : 'skipped', right: !said };
  }
  if (item.status !== 'added') {
    return { outcome: 'other', right: null };
  }
  if (!said) {
    return { outcome: 'missed', right: false, application };
  }
  if (!application) {
    return { outcome: 'deleted', right: false };
  }
  return {
    outcome: wentToTray(item) ? 'reviewed' : 'auto',
    right: true,
    application,
    company: judgeField(item.company, application.company),
    role: judgeField(item.role, application.role),
  };
}

function emptyCounts() {
  return {
    emails: 0,
    decided: 0,
    sortedRight: 0,
    auto: 0,
    autoUntouched: 0,
    reviewed: 0,
    dismissed: 0,
    deleted: 0,
    skipped: 0,
    duplicate: 0,
    missed: 0,
    waiting: 0,
  };
}

function tally(counts, verdict) {
  counts.emails += 1;
  if (verdict.right !== null) {
    counts.decided += 1;
    if (verdict.right) {
      counts.sortedRight += 1;
    }
  }
  if (verdict.outcome in counts) {
    counts[verdict.outcome] += 1;
  }
  if (verdict.outcome === 'auto' && verdict.company === 'right' && verdict.role === 'right') {
    counts.autoUntouched += 1;
  }
}

function weekOf(isoTimestamp) {
  return startOfWeek(toISODate(new Date(isoTimestamp)));
}

export function importAccuracy({ imports, applications }) {
  const applicationsById = new Map(applications.map((app) => [app.id, app]));
  const totals = emptyCounts();
  const fields = {
    company: { right: 0, fixed: 0, missing: 0 },
    role: { right: 0, fixed: 0, missing: 0 },
  };
  const fixes = [];
  const missed = [];
  const skipReasons = new Map();
  const weeks = new Map();

  for (const item of imports) {
    const verdict = judge(item, applicationsById);
    tally(totals, verdict);

    const week = weekOf(item.createdAt);
    if (!weeks.has(week)) {
      weeks.set(week, emptyCounts());
    }
    tally(weeks.get(week), verdict);

    if (verdict.outcome === 'skipped' && item.status === 'skipped') {
      const reason = (item.reasons || [])[0] || 'No reason given';
      skipReasons.set(reason, (skipReasons.get(reason) || 0) + 1);
    }

    if (verdict.outcome === 'missed') {
      missed.push({ date: item.dateApplied, subject: item.subject, reason: (item.reasons || [])[0] || '' });
    }

    if (verdict.company) {
      fields.company[verdict.company] += 1;
      fields.role[verdict.role] += 1;
      for (const field of ['company', 'role']) {
        if (verdict[field] === 'fixed') {
          fixes.push({
            date: item.dateApplied,
            subject: item.subject,
            field,
            parsed: item[field],
            kept: verdict.application[field],
          });
        }
      }
    }
  }

  // Applications typed in by hand since Daybook started reading Gmail. Some
  // are emails the search never found; others never had a confirmation email
  // (referrals, unfinished applications), so these are only "possibly missed".
  const fromGmail = new Set(imports.map((item) => item.applicationId).filter(Boolean));
  const firstCheck = imports.map((item) => item.createdAt).sort()[0];
  const addedByHand = applications
    .filter((app) => !fromGmail.has(app.id) && firstCheck && app.createdAt >= firstCheck)
    .map((app) => ({ date: app.dateApplied, company: app.company, role: app.role }));

  const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '');
  const weekRows = [...weeks.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, WEEKS_SHOWN)
    .map(([weekStart, counts]) => ({ weekStart, ...counts }));

  return {
    totals,
    fields,
    skipReasons: [...skipReasons.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
    fixes: fixes.sort(byDateDesc),
    missed: missed.sort(byDateDesc),
    addedByHand: addedByHand.sort(byDateDesc),
    weeks: weekRows,
  };
}
