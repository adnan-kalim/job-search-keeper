import { el, svgEl } from '../dom.js';
import {
  today, formatLong, formatMinutes, formatWithWeekday, formatWeekdayAndDay, timeOfDayGreeting, weekdayLetter, parseISODate,
} from '../dates.js';
import { weekSummary, timeInvested, timeByCategory, nextUp } from '../stats.js';
import { describeLink } from '../records.js';
import { ACTIVITY_CATEGORIES } from '../../schema.js';

const CHART_MAX_MINUTES = 240;

// Donut geometry, in SVG user units. The ring is one circle per slice, drawn
// with a dash of the slice's length; pathLength=100 makes lengths percentages.
const DONUT_SIZE = 160;
const DONUT_RADIUS = 62;
const DONUT_STROKE = 22;
// About 2px of surface between neighbouring slices (circumference is ~390 units).
const SLICE_GAP = 0.6;

function hasAnyRecords(data) {
  return data.applications.length + data.outreach.length + data.activities.length + data.interviews.length > 0;
}

function summaryLine(summary) {
  const parts = [
    [summary.applicationsSent, summary.applicationsSent === 1 ? 'application sent' : 'applications sent'],
    [summary.peopleContacted, summary.peopleContacted === 1 ? 'person contacted' : 'people contacted'],
    [summary.interviewsDone, summary.interviewsDone === 1 ? 'interview done' : 'interviews done'],
    [summary.sessions, summary.sessions === 1 ? 'work session' : 'work sessions'],
  ];
  const nodes = [];
  parts.forEach(([count, label], index) => {
    if (index > 0) {
      nodes.push(el('span', { class: 'sep', 'aria-hidden': 'true' }, '·'));
    }
    nodes.push(el('span', {}, el('b', {}, count), label));
  });
  return el('p', { class: 'summary' }, nodes);
}

function heroActions(ctx) {
  const add = (collection, label) => el(
    'button',
    { class: 'button', type: 'button', onclick: () => ctx.openForm(collection) },
    el('span', { class: 'plus' }, '+'), label,
  );
  return el(
    'div',
    { class: 'hero-actions' },
    el('button', { class: 'button primary', type: 'button', onclick: () => ctx.openForm('activities') },
      el('span', { class: 'plus' }, '+'), 'Log work'),
    add('applications', 'Application'),
    add('outreach', 'Outreach'),
    add('interviews', 'Interview'),
  );
}

function hero(ctx, todayIso) {
  const greeting = timeOfDayGreeting();
  let headline;
  let below;
  if (hasAnyRecords(ctx.data)) {
    const summary = weekSummary(ctx.data, todayIso);
    headline = el('h1', {}, `${greeting} — this week you’ve put in `, el('em', {}, `${formatMinutes(summary.minutes)}.`));
    below = summaryLine(summary);
  } else {
    headline = el('h1', {}, `${greeting} — `, el('em', {}, 'welcome to your Daybook.'));
    below = el('p', { class: 'muted' }, 'Everything you do for the search — sessions, applications, conversations — lands here as a record.');
  }
  return el(
    'section',
    { class: 'hero' },
    el('div', {}, el('p', { class: 'overline' }, formatLong(todayIso)), headline, below),
    heroActions(ctx),
  );
}

function chart(ctx, todayIso) {
  const invested = timeInvested(ctx.data.activities, todayIso);
  const peak = Math.max(CHART_MAX_MINUTES, ...invested.days.map((d) => d.minutes));
  const hourMarks = [];
  for (let hours = 0; hours * 60 <= peak; hours += 1) {
    hourMarks.push(hours);
  }
  const scaleTop = hourMarks[hourMarks.length - 1] * 60;

  const axis = el('div', { class: 'chart-axis', 'aria-hidden': 'true' },
    hourMarks.map((h) => el('span', { style: `bottom:${(h * 60 / scaleTop) * 100}%` }, h === 0 ? '0' : `${h}h`)));

  const plot = el('div', { class: 'chart-plot' },
    hourMarks.map((h) => el('div', { class: 'chart-gridline', style: `bottom:${(h * 60 / scaleTop) * 100}%` })),
    invested.days.map((day) => {
      const isToday = day.date === todayIso;
      const classes = ['bar'];
      if (isToday) {
        classes.push('today');
      }
      if (day.minutes === 0) {
        classes.push('no-time');
      }
      const label = `${formatWithWeekday(day.date)}: ${formatMinutes(day.minutes)}. Open that day in the activity log.`;
      return el('button', {
        type: 'button',
        class: classes.join(' '),
        style: `height:${(day.minutes / scaleTop) * 100}%`,
        'aria-label': label,
        title: label,
        onclick: () => ctx.navigate(`#activities?date=${day.date}`),
      }, isToday && day.minutes > 0 ? el('span', { class: 'bar-label' }, formatMinutes(day.minutes)) : null);
    }));

  const dayLabels = el('div', { class: 'chart-days', 'aria-hidden': 'true' },
    invested.days.map((day) => el('span', { class: day.date === todayIso ? 'today' : '' },
      weekdayLetter(day.date),
      el('b', {}, day.date === todayIso ? 'Today' : String(parseISODate(day.date).getDate())))));

  const hasData = invested.days.some((d) => d.minutes > 0);

  return el(
    'section',
    { class: 'card time-card', 'aria-labelledby': 'time-title' },
    el('div', { class: 'time-head' },
      el('div', {},
        el('h2', { class: 'card-title', id: 'time-title' }, 'Time invested'),
        el('p', { class: 'muted', style: 'font-size:13px' }, hasData ? 'Minutes of job-search work per day · last 14 days' : 'Your first two weeks fill in here'))),
    el('div', { class: 'week-boxes' },
      el('div', { class: 'week-box' }, el('p', { class: 'overline' }, 'Last week'), el('p', { class: 'value' }, formatMinutes(invested.lastWeek))),
      el('div', { class: 'week-box current' }, el('p', { class: 'overline' }, 'This week'), el('p', { class: 'value' }, formatMinutes(invested.thisWeek)))),
    el('div', { class: 'chart' }, axis, plot, dayLabels),
    hasData ? el('p', { class: 'chart-hint' }, 'Click a bar to see that day in the activity log.') : null,
  );
}

function nextUpCard(ctx, todayIso) {
  const items = nextUp(ctx.data, todayIso, (link) => describeLink(ctx.data, link));
  return el(
    'section',
    { class: 'card next-card', 'aria-labelledby': 'next-title' },
    el('div', { class: 'next-head' },
      el('h2', { class: 'overline', id: 'next-title' }, 'Next up'),
      el('span', { class: 'faint', style: 'font-size:13px' }, 'Gentle reminders')),
    items.length === 0
      ? el('p', { class: 'next-empty' }, 'Nothing planned. Next steps and follow-up dates you add show up here.')
      : items.map((item) => el('div', { class: 'next-row' },
        el('span', { class: 'when' }, formatWeekdayAndDay(item.date)),
        el('div', {}, el('p', { class: 'what' }, item.title), item.sub ? el('p', { class: 'sub' }, item.sub) : null))),
  );
}

// The colour follows the category, not its size: each category's slot is its
// position in the schema list, and "Other" (last) is a neutral grey.
function categoryColor(category) {
  if (category === 'Other') {
    return 'var(--cat-other)';
  }
  return `var(--cat-${ACTIVITY_CATEGORIES.indexOf(category) + 1})`;
}

function formatShare(minutes, total) {
  const percent = Math.round((minutes / total) * 100);
  return percent === 0 ? '<1%' : `${percent}%`;
}

function timeSplitCard(ctx, todayIso) {
  const split = timeByCategory(ctx.data.activities, todayIso);
  const center = DONUT_SIZE / 2;

  const centerValue = el('p', { class: 'donut-value' }, formatMinutes(split.total));
  const centerLabel = el('p', { class: 'donut-label' }, 'this week');

  const head = el('div', { class: 'split-head' },
    el('h2', { class: 'overline', id: 'split-title' }, 'Where the time went'),
    el('span', { class: 'faint', style: 'font-size:13px' }, 'This week'));

  if (split.total === 0) {
    const emptyRing = svgEl('svg', { viewBox: `0 0 ${DONUT_SIZE} ${DONUT_SIZE}`, 'aria-hidden': 'true' },
      svgEl('circle', {
        cx: center, cy: center, r: DONUT_RADIUS, fill: 'none', stroke: 'var(--border)', 'stroke-width': DONUT_STROKE,
      }));
    return el('section', { class: 'card split-card', 'aria-labelledby': 'split-title' },
      head,
      el('div', { class: 'donut' }, emptyRing, el('div', { class: 'donut-center' }, centerValue, centerLabel)),
      el('p', { class: 'split-empty' }, 'Log work this week to see how your time splits across categories.'));
  }

  const card = el('section', { class: 'card split-card', 'aria-labelledby': 'split-title' });
  const segments = [];
  const rows = [];

  // Hovering a slice or its legend row spotlights that category and shows its
  // figures in the middle of the ring; leaving restores the week total.
  function spotlight(slice) {
    card.classList.toggle('has-spotlight', Boolean(slice));
    for (const node of [...segments, ...rows]) {
      node.classList.toggle('spotlit', Boolean(slice) && node.dataset.category === slice.category);
    }
    if (slice) {
      centerValue.textContent = formatMinutes(slice.minutes);
      centerLabel.textContent = `${slice.category} · ${formatShare(slice.minutes, split.total)}`;
    } else {
      centerValue.textContent = formatMinutes(split.total);
      centerLabel.textContent = 'this week';
    }
  }

  const gap = split.slices.length > 1 ? SLICE_GAP : 0;
  let offset = 0;
  for (const slice of split.slices) {
    const share = (slice.minutes / split.total) * 100;
    const length = Math.max(share - gap, 0.3);
    const segment = svgEl('circle', {
      class: 'donut-slice',
      cx: center,
      cy: center,
      r: DONUT_RADIUS,
      fill: 'none',
      stroke: categoryColor(slice.category),
      'stroke-width': DONUT_STROKE,
      pathLength: 100,
      'stroke-dasharray': `${length} ${100 - length}`,
      'stroke-dashoffset': -offset,
      onmouseenter: () => spotlight(slice),
      onmouseleave: () => spotlight(null),
    });
    segment.dataset.category = slice.category;
    segments.push(segment);
    offset += share;

    const row = el('li', {
      class: 'split-row',
      dataset: { category: slice.category },
      onmouseenter: () => spotlight(slice),
      onmouseleave: () => spotlight(null),
    },
    el('span', { class: 'swatch', style: `background:${categoryColor(slice.category)}`, 'aria-hidden': 'true' }),
    el('span', { class: 'split-name' }, slice.category),
    el('span', { class: 'split-time' }, formatMinutes(slice.minutes)),
    el('span', { class: 'split-share' }, formatShare(slice.minutes, split.total)));
    rows.push(row);
  }

  // Rotated so the first slice starts at twelve o'clock and runs clockwise.
  const ring = svgEl('svg', { viewBox: `0 0 ${DONUT_SIZE} ${DONUT_SIZE}`, 'aria-hidden': 'true' },
    svgEl('g', { transform: `rotate(-90 ${center} ${center})` }, segments));

  card.append(
    head,
    el('div', { class: 'donut' }, ring, el('div', { class: 'donut-center' }, centerValue, centerLabel)),
    el('ul', { class: 'split-legend', 'aria-label': 'Time this week by category' }, rows),
  );
  return card;
}

export function renderDashboard(ctx) {
  const todayIso = today();
  return el(
    'div',
    {},
    hero(ctx, todayIso),
    el('div', { class: 'dash-grid' },
      chart(ctx, todayIso),
      el('div', { class: 'dash-side' }, nextUpCard(ctx, todayIso), timeSplitCard(ctx, todayIso))),
  );
}
