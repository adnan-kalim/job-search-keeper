// The Analytics tab: how accurately Gmail import has read your email.
// The figures are computed on the server (src/gmail/accuracy.js) from every
// import record; this file only lays them out.
import { el } from '../dom.js';
import { formatShort } from '../dates.js';

const FIXES_SHOWN = 20;

function percent(part, whole) {
  if (!whole) {
    return '—';
  }
  return `${Math.round((part / whole) * 100)}%`;
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

function tile(label, value, detail) {
  return el('div', { class: 'stat-tile' },
    el('p', { class: 'overline' }, label),
    el('p', { class: 'value' }, value),
    el('p', { class: 'detail' }, detail));
}

function tiles(accuracy) {
  const { totals, fields } = accuracy;
  const companyRead = fields.company.right + fields.company.fixed;
  const roleRead = fields.role.right + fields.role.fixed;
  const applicationsFound = totals.auto + totals.reviewed + totals.missed;

  return el('div', { class: 'stat-tiles' },
    tile('Sorted right', percent(totals.sortedRight, totals.decided),
      `${totals.sortedRight} of ${totals.decided} emails called “application” or “not one” correctly`),
    tile('Company read right', percent(fields.company.right, companyRead),
      `${fields.company.right} of ${companyRead}` + (fields.company.missing ? ` · ${fields.company.missing} not found` : '')),
    tile('Role read right', percent(fields.role.right, roleRead),
      `${fields.role.right} of ${roleRead}` + (fields.role.missing ? ` · ${plural(fields.role.missing, 'email', 'emails')} didn’t name it` : '')),
    tile('Added with no help', percent(totals.autoUntouched, applicationsFound),
      `${totals.autoUntouched} of ${applicationsFound} applications needed nothing from you`));
}

function card(title, note, ...body) {
  return el('section', { class: 'card analytics-card' },
    el('div', { class: 'analytics-card-head' },
      el('h2', { class: 'overline' }, title),
      note ? el('span', { class: 'faint' }, note) : null),
    ...body);
}

function table(headers, rows, numericFrom = Infinity) {
  return el('div', { class: 'table-scroll' },
    el('table', { class: 'simple' },
      el('thead', {}, el('tr', {}, headers.map((h, i) => el('th', { class: i >= numericFrom ? 'num' : null }, h)))),
      el('tbody', {}, rows.map((cells) => el('tr', {}, cells.map((cell, i) => el('td', { class: i >= numericFrom ? 'num' : null }, cell)))))));
}

// Status words always come with a symbol, never colour alone.
function callMark(right) {
  if (right === true) {
    return el('span', { class: 'call right' }, '✓ Right');
  }
  if (right === false) {
    return el('span', { class: 'call wrong' }, '✗ Wrong');
  }
  return el('span', { class: 'call open' }, '… Not decided');
}

function outcomesCard(accuracy) {
  const t = accuracy.totals;
  const fixedAfterAuto = t.auto - t.autoUntouched;
  const rows = [
    ['Added automatically', fixedAfterAuto ? `${fixedAfterAuto} needed a fix` : '', true, t.auto],
    ['Added after you reviewed it', 'Role or company was missing or unsure', true, t.reviewed],
    ['Skipped: not an application', 'Rejections, codes, digests…', true, t.skipped],
    ['Skipped: already tracked', '', true, t.duplicate],
    ['Missed: you added it with “Review anyway”', '', false, t.missed],
    ['Dismissed after review', 'Wasn’t an application after all', false, t.dismissed],
    ['Added, then deleted', '', false, t.deleted],
    ['Waiting in the tray', '', null, t.waiting],
  ].filter((row) => row[3] > 0);

  return card('What happened to each email', plural(t.emails, 'email checked', 'emails checked'),
    table(['Outcome', 'Parser’s call', 'Emails'],
      rows.map(([label, sub, right, count]) => [
        el('div', {}, el('p', { class: 'cell-title' }, label), sub ? el('p', { class: 'cell-sub' }, sub) : null),
        callMark(right),
        String(count),
      ]), 2));
}

function skipReasonsCard(accuracy) {
  if (accuracy.skipReasons.length === 0) {
    return null;
  }
  return card('Why emails were skipped', 'Use “Review anyway” on the Applications tab if one was wrong',
    table(['Reason', 'Emails'], accuracy.skipReasons.map((r) => [r.reason, String(r.count)]), 1));
}

function fixesCard(accuracy) {
  const { fixes } = accuracy;
  if (fixes.length === 0) {
    return card('Fixes you made', null, el('p', { class: 'analytics-empty' }, 'No company or role has needed fixing.'));
  }
  const shown = fixes.slice(0, FIXES_SHOWN);
  const rows = shown.map((fix) => [
    fix.date ? formatShort(fix.date) : '',
    fix.field === 'company' ? 'Company' : 'Role',
    el('span', { class: 'parsed' }, fix.parsed),
    fix.kept || el('span', { class: 'faint' }, '(cleared)'),
    el('span', { class: 'cell-sub' }, fix.subject),
  ]);
  const more = fixes.length - shown.length;
  return card('Fixes you made', 'What the parser read, and what the application says now',
    table(['Email date', 'Field', 'Parser read', 'You kept', 'Email'], rows),
    more > 0 ? el('p', { class: 'analytics-foot' }, `And ${more} older.`) : null);
}

function missesCard(accuracy) {
  const { missed, addedByHand } = accuracy;
  const parts = [];
  if (missed.length > 0) {
    parts.push(el('h3', { class: 'analytics-sub' }, 'Skipped by mistake'),
      table(['Email date', 'Email', 'Skipped because'],
        missed.map((m) => [m.date ? formatShort(m.date) : '', m.subject, m.reason])));
  }
  if (addedByHand.length > 0) {
    parts.push(el('h3', { class: 'analytics-sub' }, 'Added by hand since Gmail import started'),
      el('p', { class: 'analytics-note' },
        'Some of these may be confirmation emails the search never found. Others never had one (referrals, unfinished applications).'),
      table(['Applied', 'Company', 'Role'],
        addedByHand.map((a) => [a.date ? formatShort(a.date) : '', a.company || '', a.role || ''])));
  }
  if (parts.length === 0) {
    parts.push(el('p', { class: 'analytics-empty' }, 'No known misses.'));
  }
  return card('Missed emails', null, ...parts);
}

function weeksCard(accuracy) {
  const rows = accuracy.weeks.map((w) => [
    `Week of ${formatShort(w.weekStart)}`,
    String(w.emails),
    percent(w.sortedRight, w.decided),
    String(w.auto),
    String(w.auto - w.autoUntouched),
    String(w.missed),
  ]);
  return card('By week', 'Grouped by when Daybook checked the email, so parser changes show up here',
    table(['Week', 'Emails', 'Sorted right', 'Added automatically', 'Needed a fix', 'Missed'], rows, 1));
}

export function renderAnalytics(ctx) {
  const accuracy = ctx.data.importAccuracy;
  const head = el('div', { class: 'page-head' },
    el('h1', {}, 'Analytics'),
    el('span', { class: 'record-count' }, 'How accurately Gmail import reads your email'));

  if (!accuracy || accuracy.totals.emails === 0) {
    return el('div', {}, head,
      el('div', { class: 'empty' },
        el('h2', {}, 'Nothing to measure yet'),
        el('p', {}, 'Once Gmail import has checked some emails, this shows how often it got them right.')));
  }

  return el('div', {}, head,
    tiles(accuracy),
    el('div', { class: 'analytics-grid' }, outcomesCard(accuracy), skipReasonsCard(accuracy)),
    fixesCard(accuracy),
    missesCard(accuracy),
    weeksCard(accuracy));
}
