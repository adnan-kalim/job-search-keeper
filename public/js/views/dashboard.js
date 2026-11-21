import { el } from '../dom.js';
import {
  today, formatLong, formatMinutes, formatWithWeekday, formatWeekdayAndDay, timeOfDayGreeting, weekdayLetter, parseISODate,
} from '../dates.js';
import { weekSummary, timeInvested, nextUp } from '../stats.js';
import { describeLink } from '../records.js';

const CHART_MAX_MINUTES = 240;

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

export function renderDashboard(ctx) {
  const todayIso = today();
  return el(
    'div',
    {},
    hero(ctx, todayIso),
    el('div', { class: 'dash-grid' }, chart(ctx, todayIso), nextUpCard(ctx, todayIso)),
  );
}
