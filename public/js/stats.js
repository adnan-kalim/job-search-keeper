// Everything the dashboard shows, computed from the raw records. No DOM here,
// so these run under the Node test runner too.
import { addDays, startOfWeek, daysBetween } from './dates.js';
import { ACTIVITY_CATEGORIES } from '../schema.js';

const CHART_DAYS = 14;
// "Next up" also shows reminders from the last week, so a slipped one doesn't
// silently vanish, but without any "late" alarm.
const NEXT_UP_LOOKBACK_DAYS = 7;
const NEXT_UP_LIMIT = 3;

function inRange(isoDate, from, to) {
  return Boolean(isoDate) && isoDate >= from && isoDate <= to;
}

function sumMinutes(activities, from, to) {
  let total = 0;
  for (const activity of activities) {
    if (inRange(activity.date, from, to)) {
      total += Number(activity.minutes) || 0;
    }
  }
  return total;
}

export function weekSummary(data, todayIso) {
  const weekStart = startOfWeek(todayIso);
  const weekActivities = data.activities.filter((a) => inRange(a.date, weekStart, todayIso));

  const applicationsSent = data.applications.filter(
    (app) => app.status !== 'Wishlist' && inRange(app.dateApplied, weekStart, todayIso),
  ).length;

  // A person counts once, whether they were contacted via an outreach record's
  // date or via a logged work session linked to them.
  const contacted = new Set();
  for (const person of data.outreach) {
    if (inRange(person.lastContacted, weekStart, todayIso)) {
      contacted.add(person.id);
    }
  }
  for (const activity of weekActivities) {
    if (activity.relatedTo && activity.relatedTo.startsWith('outreach/')) {
      contacted.add(activity.relatedTo.split('/')[1]);
    }
  }

  const interviewsDone = data.interviews.filter(
    (interview) => interview.outcome !== 'Cancelled' && inRange(interview.date, weekStart, todayIso),
  ).length;

  return {
    minutes: sumMinutes(data.activities, weekStart, todayIso),
    applicationsSent,
    peopleContacted: contacted.size,
    interviewsDone,
    sessions: weekActivities.length,
  };
}

export function timeInvested(activities, todayIso) {
  const thisWeekStart = startOfWeek(todayIso);
  const lastWeekStart = addDays(thisWeekStart, -7);
  const lastWeekEnd = addDays(thisWeekStart, -1);

  const days = [];
  for (let offset = CHART_DAYS - 1; offset >= 0; offset -= 1) {
    const date = addDays(todayIso, -offset);
    days.push({ date, minutes: sumMinutes(activities, date, date) });
  }

  return {
    days,
    thisWeek: sumMinutes(activities, thisWeekStart, todayIso),
    lastWeek: sumMinutes(activities, lastWeekStart, lastWeekEnd),
  };
}

// This week's minutes per activity category, in the schema's category order so
// each category keeps the same place (and colour) in the chart week to week.
// Missing or retired categories count as "Other".
export function timeByCategory(activities, todayIso) {
  const weekStart = startOfWeek(todayIso);
  const totals = new Map(ACTIVITY_CATEGORIES.map((category) => [category, 0]));
  for (const activity of activities) {
    if (!inRange(activity.date, weekStart, todayIso)) {
      continue;
    }
    const category = totals.has(activity.category) ? activity.category : 'Other';
    totals.set(category, totals.get(category) + (Number(activity.minutes) || 0));
  }

  const slices = [];
  let total = 0;
  for (const [category, minutes] of totals) {
    if (minutes > 0) {
      slices.push({ category, minutes });
      total += minutes;
    }
  }
  return { slices, total };
}

export function nextUp(data, todayIso, describeLink) {
  const items = [];
  for (const app of data.applications) {
    if (app.nextStep && app.nextStepDate) {
      items.push({ date: app.nextStepDate, title: app.nextStep, sub: [app.company, app.role].filter(Boolean).join(' · ') });
    }
  }
  for (const person of data.outreach) {
    if (person.followUpDate) {
      items.push({ date: person.followUpDate, title: `Follow up with ${person.name}`, sub: person.organization || '' });
    }
  }
  for (const interview of data.interviews) {
    if (interview.outcome === 'Scheduled' && interview.date) {
      const linked = describeLink(interview.relatedTo);
      items.push({
        date: interview.date,
        title: [interview.round || 'Interview', linked.title].filter(Boolean).join(' · '),
        sub: [interview.time, interview.format].filter(Boolean).join(' · '),
      });
    }
  }

  return items
    .filter((item) => daysBetween(todayIso, item.date) >= -NEXT_UP_LOOKBACK_DAYS)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, NEXT_UP_LIMIT);
}
