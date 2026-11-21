import { el, icon, SEARCH_ICON } from '../dom.js';
import { SCHEMA, TONES } from '../../schema.js';
import { today, startOfWeek, formatShort, formatWithWeekday, formatMinutes } from '../dates.js';
import { describeLink } from '../records.js';
import { renderGmailSection } from './gmail.js';

const ACTIVE_APPLICATION_STATUSES = ['Applied', 'Screening', 'Interviewing', 'Offer'];

// Search text and filter per tab survive re-renders and tab switches.
const viewState = {};

function chip(value) {
  if (!value) {
    return el('span', { class: 'faint' }, '—');
  }
  return el('span', { class: `chip ${TONES[value] || 'outline'}` }, value);
}

function twoLine(title, sub) {
  return [el('div', { class: 'cell-title' }, title || '—'), sub ? el('div', { class: 'cell-sub' }, sub) : null];
}

function stacked(text, sub) {
  return [el('div', {}, text), sub ? el('div', { class: 'cell-sub' }, sub) : null];
}

function plain(value) {
  return value ? value : el('span', { class: 'faint' }, '—');
}

// Columns and the phone card for each tab. Each cell returns DOM or text.
const LAYOUTS = {
  applications: {
    sort: (a, b) => (b.dateApplied || '').localeCompare(a.dateApplied || ''),
    sortLabel: 'date applied',
    columns: [
      { label: 'Company & role', cell: (r) => twoLine(r.company, r.role) },
      { label: 'Status', cell: (r) => chip(r.status) },
      { label: 'Applied', cell: (r) => plain(formatShort(r.dateApplied)), className: 'nowrap' },
      { label: 'Source', cell: (r) => plain(r.source) },
      { label: 'Location', cell: (r) => plain(r.location) },
      { label: 'Salary', cell: (r) => plain(r.salary), className: 'nowrap' },
      { label: 'Next step', cell: (r) => (r.nextStep ? stacked(r.nextStep, formatWithWeekday(r.nextStepDate)) : plain('')) },
    ],
    card: (r) => ({
      title: r.company, sub: r.role, chip: r.status,
      line: [r.dateApplied && `Applied ${formatShort(r.dateApplied)}`, r.source, r.location].filter(Boolean).join(' · '),
      foot: r.nextStep ? [r.nextStep, formatWithWeekday(r.nextStepDate)] : null,
    }),
    footRight: (records) => `${records.filter((r) => ACTIVE_APPLICATION_STATUSES.includes(r.status)).length} active`,
    empty: ['Log your first application', 'Every role you send a CV to, or want to — track the status, the next step, and when to nudge.'],
  },
  outreach: {
    sort: (a, b) => (b.lastContacted || '').localeCompare(a.lastContacted || ''),
    sortLabel: 'last contact',
    columns: [
      { label: 'Person', cell: (r) => twoLine(r.name, r.organization) },
      { label: 'Type', cell: (r) => el('span', { class: 'chip outline' }, r.type || 'Industry') },
      { label: 'About', cell: (r) => plain(r.about) },
      { label: 'Asking for', cell: (r) => plain(r.askingFor) },
      { label: 'Status', cell: (r) => chip(r.status) },
      { label: 'Last contact', cell: (r) => plain(formatShort(r.lastContacted)) },
      { label: 'Follow up', cell: (r) => plain(formatShort(r.followUpDate)) },
    ],
    card: (r) => ({
      title: r.name, sub: r.organization, chip: r.status,
      line: [r.type, r.about, r.askingFor && `Asking for ${r.askingFor.toLowerCase()}`].filter(Boolean).join(' · '),
      foot: r.followUpDate ? ['Follow up', formatWithWeekday(r.followUpDate)] : null,
    }),
    footRight: (records) => {
      const academic = records.filter((r) => r.type === 'Academic').length;
      return `${records.length - academic} industry · ${academic} academic`;
    },
    empty: ['Add the first person you reach out to', 'Recruiters, referrals, professors — who you contacted, what you asked for, and when to follow up.'],
  },
  activities: {
    sort: (a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''),
    sortLabel: 'date',
    columns: [
      { label: 'Date', cell: (r) => formatWithWeekday(r.date), className: 'nowrap' },
      { label: 'Category', cell: (r) => el('span', { class: 'chip outline' }, r.category || 'Other') },
      { label: 'Description', cell: (r) => r.description },
      { label: 'Related to', cell: (r, data) => { const l = describeLink(data, r.relatedTo); return l.title ? twoLine(l.title, l.sub) : plain(''); } },
      { label: 'Minutes', cell: (r) => String(r.minutes ?? ''), className: 'num' },
    ],
    card: (r, data) => ({
      title: r.description, sub: formatWithWeekday(r.date), chip: null,
      line: [r.category, describeLink(data, r.relatedTo).title].filter(Boolean).join(' · '),
      foot: ['Time', formatMinutes(r.minutes)],
    }),
    footRight: (records) => {
      const weekStart = startOfWeek(today());
      const minutes = records.filter((r) => r.date >= weekStart).reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
      return `This week · ${formatMinutes(minutes)}`;
    },
    empty: ['Log your first work session', 'Applying, prepping, reading papers, writing to people — every session counts toward your week.'],
  },
  interviews: {
    sort: (a, b) => (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || ''),
    sortLabel: 'date',
    columns: [
      { label: 'With', cell: (r, data) => { const l = describeLink(data, r.relatedTo); return twoLine(l.title || 'Unlinked', l.sub); } },
      { label: 'When', cell: (r) => [formatWithWeekday(r.date), r.time].filter(Boolean).join(' · '), className: 'nowrap' },
      { label: 'Round', cell: (r) => plain(r.round) },
      { label: 'Format', cell: (r) => plain(r.format) },
      { label: 'Interviewers', cell: (r) => plain(r.interviewers) },
      { label: 'Outcome', cell: (r) => chip(r.outcome) },
    ],
    card: (r, data) => ({
      title: describeLink(data, r.relatedTo).title || 'Unlinked', sub: r.round, chip: r.outcome,
      line: [r.format, r.interviewers].filter(Boolean).join(' · '),
      foot: ['When', [formatWithWeekday(r.date), r.time].filter(Boolean).join(' · ')],
    }),
    footRight: (records) => {
      const todayIso = today();
      const upcoming = records.filter((r) => r.date >= todayIso).length;
      return `${upcoming} upcoming · ${records.length - upcoming} past`;
    },
    empty: ['Add your first interview', 'Calls with recruiters, panels, chats with professors — keep the prep and how it went in one place.'],
  },
};

function searchableText(record, data) {
  const values = Object.values(record).filter((v) => typeof v === 'string');
  if (record.relatedTo) {
    const link = describeLink(data, record.relatedTo);
    values.push(link.title, link.sub);
  }
  return values.join(' ').toLowerCase();
}

function emptyIllustration() {
  return icon(`<svg width="132" height="104" viewBox="0 0 132 104" aria-hidden="true">
    <rect x="14" y="26" width="104" height="70" rx="10" fill="var(--surface-2)" stroke="var(--border-strong)"/>
    <rect x="10" y="20" width="104" height="70" rx="10" fill="var(--surface)" stroke="var(--border-strong)"/>
    <rect x="26" y="36" width="40" height="6" rx="3" fill="var(--border-strong)"/>
    <rect x="26" y="50" width="62" height="5" rx="2.5" fill="var(--border)"/>
    <rect x="26" y="61" width="50" height="5" rx="2.5" fill="var(--border)"/>
    <rect x="26" y="72" width="28" height="8" rx="4" fill="var(--accent-soft)"/>
    <circle cx="112" cy="20" r="14" fill="var(--accent)"/>
    <path d="M112 13v14M105 20h14" stroke="var(--on-accent)" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`);
}

function noMatchIllustration() {
  return icon(`<svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true">
    <circle cx="44" cy="44" r="42" fill="none" stroke="var(--border-strong)" stroke-dasharray="3 4"/>
    <circle cx="40" cy="40" r="15" fill="none" stroke="var(--text-faint)" stroke-width="3"/>
    <path d="m51 51 12 12" stroke="var(--text-faint)" stroke-width="3" stroke-linecap="round"/>
  </svg>`);
}

export function renderTable(ctx, collection) {
  const schema = SCHEMA[collection];
  const layout = LAYOUTS[collection];
  const data = ctx.data;
  const all = data[collection];
  const state = viewState[collection] || (viewState[collection] = { search: '', filter: '' });
  const dateFilter = collection === 'activities' ? ctx.params.get('date') : null;

  const filterField = schema.fields.find((f) => f.name === schema.filterField);
  const resultsHost = el('div', { class: 'card table-card' });
  const countLabel = el('span', { class: 'record-count' });

  function filtered() {
    const needle = state.search.trim().toLowerCase();
    return all
      .filter((r) => !state.filter || r[schema.filterField] === state.filter)
      .filter((r) => !dateFilter || r.date === dateFilter)
      .filter((r) => !needle || searchableText(r, data).includes(needle))
      .sort(layout.sort);
  }

  function renderResults() {
    const records = filtered();
    const narrowed = state.search || state.filter || dateFilter;
    countLabel.textContent = narrowed ? `${records.length} of ${all.length} shown` : `${all.length} ${all.length === 1 ? 'record' : 'records'}`;
    resultsHost.replaceChildren();

    if (all.length === 0) {
      resultsHost.append(el('div', { class: 'empty' },
        emptyIllustration(),
        el('h2', {}, layout.empty[0]),
        el('p', {}, layout.empty[1]),
        el('button', { class: 'button primary', type: 'button', onclick: () => ctx.openForm(collection) },
          el('span', { class: 'plus' }, '+'), schema.addLabel)));
      return;
    }

    if (records.length === 0) {
      resultsHost.append(el('div', { class: 'empty' },
        noMatchIllustration(),
        el('h2', {}, 'Nothing matches these filters'),
        el('p', {}, 'Try a broader search or clear the filter.'),
        el('button', { class: 'button', type: 'button', onclick: clearFilters }, 'Clear filters')));
      return;
    }

    const table = el('table', { class: 'records' },
      el('thead', {}, el('tr', {}, layout.columns.map((c) => el('th', { class: c.className || '', scope: 'col' }, c.label)))),
      el('tbody', {}, records.map((record) => el('tr', {
        tabindex: '0',
        onclick: () => ctx.openForm(collection, record),
        onkeydown: (event) => { if (event.key === 'Enter') ctx.openForm(collection, record); },
      }, layout.columns.map((c) => el('td', { class: c.className || '' }, c.cell(record, data)))))));

    const cards = el('div', { class: 'record-cards' }, records.map((record) => {
      const card = layout.card(record, data);
      return el('article', { class: 'record-card', tabindex: '0', onclick: () => ctx.openForm(collection, record) },
        el('div', { class: 'top' },
          el('div', {}, el('div', { class: 'cell-title' }, card.title), card.sub ? el('div', { class: 'cell-sub' }, card.sub) : null),
          card.chip ? chip(card.chip) : null),
        card.line ? el('p', { class: 'line' }, card.line) : null,
        card.foot ? el('div', { class: 'foot' }, el('span', {}, card.foot[0]), el('span', { class: 'muted' }, card.foot[1])) : null);
    }));

    resultsHost.append(
      el('div', { class: 'table-scroll' }, table),
      cards,
      el('div', { class: 'table-foot' },
        el('span', {}, `Showing ${records.length} of ${all.length} · sorted by ${layout.sortLabel}`),
        el('span', {}, layout.footRight(all))),
    );
  }

  function clearFilters() {
    state.search = '';
    state.filter = '';
    if (dateFilter) {
      ctx.navigate(`#${collection}`);
      return;
    }
    ctx.rerender();
  }

  const searchInput = el('input', {
    class: 'input', type: 'search', placeholder: schema.searchPlaceholder, value: state.search,
    'aria-label': `Search ${schema.label.toLowerCase()}`,
    oninput: (event) => { state.search = event.target.value; renderResults(); },
  });

  const filterSelect = el('select', {
    'aria-label': filterField.label,
    onchange: (event) => {
      state.filter = event.target.value;
      event.target.parentElement.classList.toggle('active', Boolean(state.filter));
      renderResults();
    },
  },
  el('option', { value: '' }, 'All'),
  filterField.options.map((option) => el('option', { value: option, selected: option === state.filter }, option)));

  const head = el('div', { class: 'page-head' },
    el('h1', {}, schema.pageTitle || schema.label),
    countLabel,
    el('div', { class: 'toolbar' },
      el('div', { class: 'search' }, icon(SEARCH_ICON), searchInput),
      el('label', { class: `filter${state.filter ? ' active' : ''}` }, filterField.label, filterSelect),
      el('button', { class: 'button primary', type: 'button', onclick: () => ctx.openForm(collection) },
        el('span', { class: 'plus' }, '+'), schema.addLabel)));

  const dateNotice = dateFilter
    ? el('div', { class: 'gmail-bar' },
      `Showing work logged on ${formatWithWeekday(dateFilter)}.`,
      el('div', { class: 'actions' }, el('a', { class: 'button small', href: `#${collection}` }, 'Show all days')))
    : null;

  renderResults();
  return el('div', {}, head, collection === 'applications' ? renderGmailSection(ctx) : null, dateNotice, resultsHost);
}
