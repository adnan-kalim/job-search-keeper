import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importAccuracy } from '../src/gmail/accuracy.js';

// Thursday 26 Nov 2026, local time; its week starts Sunday 22 Nov.
const CHECKED = new Date(2026, 10, 26, 10, 0).toISOString();

function imported(fields) {
  return {
    id: fields.id || 'i',
    createdAt: CHECKED,
    kind: 'confirmation',
    verdict: 'match',
    reasons: [],
    company: '',
    role: '',
    subject: 'Thanks for applying',
    dateApplied: '2026-11-26',
    possibleDuplicateId: '',
    ...fields,
  };
}

test('auto-added emails count as right, and edits show up as field fixes', () => {
  const result = importAccuracy({
    applications: [
      { id: 'a1', company: 'Gravel', role: 'Software Engineer Intern' },
      { id: 'a2', company: 'Fennel', role: 'SDE Intern' },
    ],
    imports: [
      imported({ id: 'i1', status: 'added', applicationId: 'a1', company: 'Gravel', role: 'Software Engineer  Intern' }),
      imported({ id: 'i2', status: 'added', applicationId: 'a2', company: 'Fennel', role: 'R123 2027 Intern - Software Engineer' }),
    ],
  });

  assert.equal(result.totals.auto, 2);
  assert.equal(result.totals.autoUntouched, 1, 'whitespace-only differences are not fixes');
  assert.equal(result.totals.sortedRight, 2);
  assert.deepEqual(result.fields.company, { right: 2, fixed: 0, missing: 0 });
  assert.deepEqual(result.fields.role, { right: 1, fixed: 1, missing: 0 });
  assert.deepEqual(result.fixes.map((f) => [f.field, f.parsed, f.kept]), [['role', 'R123 2027 Intern - Software Engineer', 'SDE Intern']]);
});

test('tray emails: added is right with the missing role noted, dismissed is wrong', () => {
  const result = importAccuracy({
    applications: [{ id: 'a1', company: 'Semgrep', role: 'SDE Intern' }],
    imports: [
      imported({ id: 'i1', verdict: 'partial', reasons: ['Role isn’t named in the email'], status: 'added', applicationId: 'a1', company: 'Semgrep' }),
      imported({ id: 'i2', verdict: 'partial', reasons: ['Company guessed from the sender'], status: 'dismissed' }),
      imported({ id: 'i3', verdict: 'partial', status: 'pending' }),
    ],
  });

  assert.equal(result.totals.reviewed, 1);
  assert.equal(result.totals.dismissed, 1);
  assert.equal(result.totals.waiting, 1);
  assert.equal(result.totals.decided, 2);
  assert.equal(result.totals.sortedRight, 1);
  assert.deepEqual(result.fields.role, { right: 0, fixed: 0, missing: 1 });
});

test('a skipped email added through "Review anyway" is a miss', () => {
  const result = importAccuracy({
    applications: [{ id: 'a1', company: 'Semgrep', role: 'SDE Intern' }],
    imports: [
      imported({ id: 'i1', kind: 'other', verdict: 'partial', reasons: ['No "application received" wording', 'You asked to review this'], status: 'added', applicationId: 'a1' }),
      imported({ id: 'i2', kind: 'rejection', verdict: 'partial', reasons: ['Rejection email', 'You asked to review this'], status: 'dismissed' }),
      imported({ id: 'i3', kind: 'rejection', verdict: 'none', reasons: ['Rejection email'], status: 'skipped' }),
    ],
  });

  assert.equal(result.totals.missed, 1);
  assert.equal(result.totals.skipped, 2, 'a rescued email you dismissed was rightly skipped');
  assert.equal(result.totals.sortedRight, 2);
  assert.deepEqual(result.missed.map((m) => m.reason), ['No "application received" wording']);
  assert.deepEqual(result.skipReasons, [{ reason: 'Rejection email', count: 1 }]);
  assert.deepEqual(result.fields.company, { right: 0, fixed: 0, missing: 0 }, 'a miss has no parsed fields to judge');
});

test('deleted applications count as wrong; duplicates as right but separate', () => {
  const result = importAccuracy({
    applications: [],
    imports: [
      imported({ id: 'i1', status: 'added', applicationId: 'gone', company: 'Quarry', role: 'Intern' }),
      imported({ id: 'i2', status: 'skipped', possibleDuplicateId: 'a9', reasons: ['Already tracked as Quarry · Intern'] }),
    ],
  });

  assert.equal(result.totals.deleted, 1);
  assert.equal(result.totals.duplicate, 1);
  assert.equal(result.totals.sortedRight, 1);
  assert.deepEqual(result.skipReasons, []);
});

test('applications added by hand after the first check are listed, and weeks group by check date', () => {
  const result = importAccuracy({
    applications: [
      { id: 'old', company: 'Before', createdAt: '2026-01-01T00:00:00.000Z', dateApplied: '2026-01-01' },
      { id: 'hand', company: 'Sandisk', role: 'Intern', createdAt: '2026-12-01T00:00:00.000Z', dateApplied: '2026-11-25' },
    ],
    imports: [imported({ id: 'i1', status: 'skipped', kind: 'other', verdict: 'none', reasons: ['Job alert'] })],
  });

  assert.deepEqual(result.addedByHand, [{ date: '2026-11-25', company: 'Sandisk', role: 'Intern' }]);
  assert.equal(result.weeks.length, 1);
  assert.equal(result.weeks[0].weekStart, '2026-11-22');
  assert.equal(result.weeks[0].emails, 1);
});
