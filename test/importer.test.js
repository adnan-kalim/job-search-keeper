import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.js';
import { runImport, buildQuery } from '../src/gmail/importer.js';

function tempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'daybook-import-'));
  return createStore(dir);
}

function fakeGmail(messages) {
  const queries = [];
  return {
    queries,
    async searchMessageIds(query) {
      queries.push(query);
      return messages.map((m) => m.id);
    },
    async getMessage(id) {
      return messages.find((m) => m.id === id);
    },
  };
}

const NOW = new Date(2026, 10, 21, 8, 0);
const day = (d) => new Date(2026, 10, d).getTime();

// match: company and role both clear
const confirmation = {
  id: 'msg-1', receivedAt: day(19),
  subject: 'Thank you for applying to Kestrel Data',
  from: 'Kestrel Data <careers@kestreldata.io>',
  text: 'Thanks for applying for the Analytics Engineer position at Kestrel Data.', html: '',
};
// partial: the role isn't in the email
const noRole = {
  id: 'msg-2', receivedAt: day(18),
  subject: 'Thanks for applying to Gravel!',
  from: 'noreply@gravel.com',
  text: 'We appreciate your interest in joining our team. We’ll review your application carefully.', html: '',
};
// none: a rejection
const rejection = {
  id: 'msg-3', receivedAt: day(17),
  subject: 'Your Application to Mosaic',
  from: 'Mosaic <noreply@mosaic.work>',
  text: 'After reviewing your application, we’ve decided not to move forward at this time.', html: '',
};

test('a match is added to Applications, a partial waits for review, a rejection is skipped', async () => {
  const store = tempStore();
  const result = await runImport({ store, gmail: fakeGmail([confirmation, noRole, rejection]), now: NOW });

  assert.deepEqual(result, { checked: 3, added: 1, review: 1, skipped: 1 });

  const apps = store.list('applications');
  assert.equal(apps.length, 1);
  assert.equal(apps[0].company, 'Kestrel Data');
  assert.equal(apps[0].role, 'Analytics Engineer');
  assert.equal(apps[0].status, 'Applied');
  assert.equal(apps[0].dateApplied, '2026-11-19');
  assert.match(apps[0].notes, /Added from Gmail/);

  const byId = Object.fromEntries(store.list('imports').map((i) => [i.messageId, i]));
  assert.equal(byId['msg-1'].status, 'added');
  assert.equal(byId['msg-1'].applicationId, apps[0].id);
  assert.equal(byId['msg-2'].status, 'pending');
  assert.deepEqual(byId['msg-2'].reasons, ['Role isn’t named in the email']);
  assert.equal(byId['msg-3'].status, 'skipped');
  assert.deepEqual(byId['msg-3'].reasons, ['Rejection email']);
});

test('never imports the same email twice', async () => {
  const store = tempStore();
  const gmail = fakeGmail([confirmation]);
  await runImport({ store, gmail, now: NOW });
  const second = await runImport({ store, gmail, now: NOW });

  assert.deepEqual(second, { checked: 1, added: 0, review: 0, skipped: 0 });
  assert.equal(store.list('applications').length, 1);
});

test('a second email about the same application is skipped as already tracked', async () => {
  const store = tempStore();
  const viaLinkedIn = {
    id: 'msg-4', receivedAt: day(20),
    subject: 'Sam, your application was sent to Kestrel Data',
    from: 'LinkedIn <jobs-noreply@linkedin.com>',
    text: 'Your application was sent to Kestrel Data\nAnalytics Engineer\nKestrel Data · Remote', html: '',
  };
  const result = await runImport({ store, gmail: fakeGmail([viaLinkedIn, confirmation]), now: NOW });

  assert.equal(result.added, 1);
  assert.equal(result.skipped, 1);
  const skipped = store.list('imports').find((i) => i.status === 'skipped');
  assert.equal(skipped.messageId, 'msg-4', 'the later email is the one skipped');
  assert.match(skipped.reasons[0], /^Already tracked as Kestrel Data · Analytics Engineer/);
});

test('a match that might duplicate a role-less application goes to review instead', async () => {
  const store = tempStore();
  store.create('applications', { company: 'Kestrel Data Inc.', role: '', status: 'Applied' });
  const result = await runImport({ store, gmail: fakeGmail([confirmation]), now: NOW });

  assert.equal(result.review, 1);
  const pending = store.list('imports')[0];
  assert.equal(pending.status, 'pending');
  assert.match(pending.reasons.at(-1), /^Maybe already tracked as Kestrel Data Inc\./);
});

test('first sync looks back 60 days, later syncs start just before the last one', async () => {
  const store = tempStore();
  const gmail = fakeGmail([]);
  await runImport({ store, gmail, now: NOW });
  await runImport({ store, gmail, now: new Date(2026, 10, 25) });

  assert.match(gmail.queries[0], /^after:2026\/09\/22 /);
  assert.match(gmail.queries[1], /^after:2026\/11\/19 /);
});

test('a backfill searches a fixed window even after earlier syncs', async () => {
  const store = tempStore();
  const gmail = fakeGmail([]);
  await runImport({ store, gmail, now: NOW });
  await runImport({ store, gmail, now: NOW, lookbackDays: 30 });

  assert.match(gmail.queries[1], /^after:2026\/10\/22 /);
});

test('query asks Gmail for any of the confirmation subjects', () => {
  const query = buildQuery(new Date(2026, 0, 5));
  assert.match(query, /^after:2026\/01\/05 \{subject:"thank you for applying" /);
  assert.match(query, /subject:"your application was sent"/);
});

test('query also catches odd subjects like "Thank you in your interest in ..."', () => {
  const query = buildQuery(new Date(2026, 0, 5));
  assert.match(query, /subject:"your interest in"/);
  // A bare quoted phrase searches the whole email, not just the subject.
  assert.match(query, / "received your application" /);
  assert.match(query, / "received your job application"}$/);
});
