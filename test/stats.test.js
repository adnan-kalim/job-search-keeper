import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekSummary, timeInvested, timeByCategory, nextUp } from '../public/js/stats.js';
import { startOfWeek, formatMinutes } from '../public/js/dates.js';

// Saturday 21 Nov 2026; the design's week runs Sun 15 – Sat 21.
const TODAY = '2026-11-21';

function data(overrides) {
  return { applications: [], outreach: [], activities: [], interviews: [], ...overrides };
}

test('weeks start on Sunday', () => {
  assert.equal(startOfWeek(TODAY), '2026-11-15');
  assert.equal(startOfWeek('2026-11-15'), '2026-11-15');
});

test('formats minutes as hours and minutes', () => {
  assert.equal(formatMinutes(40), '40m');
  assert.equal(formatMinutes(60), '1h');
  assert.equal(formatMinutes(695), '11h 35m');
});

test('week summary counts only this week, and each person once', () => {
  const summary = weekSummary(data({
    applications: [
      { id: 'a1', status: 'Applied', dateApplied: '2026-11-17' },
      { id: 'a2', status: 'Wishlist', dateApplied: '2026-11-18' },
      { id: 'a3', status: 'Applied', dateApplied: '2026-11-10' },
    ],
    outreach: [
      { id: 'p1', lastContacted: '2026-11-20' },
      { id: 'p2', lastContacted: '2026-11-01' },
    ],
    activities: [
      { date: '2026-11-20', minutes: 35, relatedTo: 'outreach/p1' },
      { date: '2026-11-19', minutes: 25, relatedTo: 'outreach/p2' },
      { date: '2026-11-14', minutes: 90 },
    ],
    interviews: [
      { date: '2026-11-18', outcome: 'Done – waiting' },
      { date: '2026-11-16', outcome: 'Cancelled' },
    ],
  }), TODAY);

  assert.deepEqual(summary, { minutes: 60, applicationsSent: 1, peopleContacted: 2, interviewsDone: 1, sessions: 2 });
});

test('time invested covers 14 days ending today, plus week totals', () => {
  const invested = timeInvested([
    { date: '2026-11-21', minutes: 40 },
    { date: '2026-11-21', minutes: 20 },
    { date: '2026-11-09', minutes: 140 },
    { date: '2026-11-01', minutes: 999 },
  ], TODAY);

  assert.equal(invested.days.length, 14);
  assert.deepEqual(invested.days[0], { date: '2026-11-08', minutes: 0 });
  assert.deepEqual(invested.days[13], { date: '2026-11-21', minutes: 60 });
  assert.equal(invested.thisWeek, 60);
  assert.equal(invested.lastWeek, 140);
});

test('time by category sums this week only, in schema order, folding unknowns into Other', () => {
  const split = timeByCategory([
    { date: '2026-11-21', minutes: 30, category: 'Learning' },
    { date: '2026-11-16', minutes: 45, category: 'Applying' },
    { date: '2026-11-17', minutes: 15, category: 'Applying' },
    { date: '2026-11-18', minutes: 20, category: 'Retired category' },
    { date: '2026-11-19', minutes: 10 },
    { date: '2026-11-14', minutes: 999, category: 'Learning' },
  ], TODAY);

  assert.deepEqual(split.slices, [
    { category: 'Applying', minutes: 60 },
    { category: 'Learning', minutes: 30 },
    { category: 'Other', minutes: 30 },
  ]);
  assert.equal(split.total, 120);
});

test('next up lists the soonest three, keeping last week but not older', () => {
  const items = nextUp(data({
    applications: [
      { company: 'Parallax', nextStep: 'Submit take-home', nextStepDate: '2026-11-26' },
      { company: 'Old Co', nextStep: 'Ancient', nextStepDate: '2026-11-01' },
    ],
    outreach: [{ name: 'Prof. Rao', followUpDate: '2026-11-19' }],
    interviews: [
      { relatedTo: 'applications/x', round: 'Technical', date: '2026-11-23', outcome: 'Scheduled' },
      { relatedTo: 'applications/x', round: 'Done one', date: '2026-11-22', outcome: 'Passed' },
      { relatedTo: 'applications/x', round: 'Later', date: '2026-12-02', outcome: 'Scheduled' },
    ],
  }), TODAY, () => ({ title: 'Northwind' }));

  assert.deepEqual(items.map((i) => i.title), ['Follow up with Prof. Rao', 'Technical · Northwind', 'Submit take-home']);
});
