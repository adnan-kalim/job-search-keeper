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

const confirmation = {
  id: 'msg-1',
  receivedAt: new Date(2026, 10, 19).getTime(),
  subject: 'Thank you for applying to Kestrel Data',
  from: 'Kestrel Data <careers@kestreldata.io>',
  text: 'Thanks for applying for the Analytics Engineer position at Kestrel Data.',
  html: '',
};

const newsletter = {
  id: 'msg-2',
  receivedAt: new Date(2026, 10, 19).getTime(),
  subject: 'Your application to our newsletter',
  from: 'News <news@example.com>',
  text: 'Here are this week’s stories.',
  html: '',
};

test('creates a pending import for each confirmation and skips other mail', async () => {
  const store = tempStore();
  const result = await runImport({ store, gmail: fakeGmail([confirmation, newsletter]), now: NOW });

  assert.deepEqual(result, { checked: 2, found: 1 });
  const imports = store.list('imports');
  assert.equal(imports.length, 1);
  assert.equal(imports[0].status, 'pending');
  assert.equal(imports[0].company, 'Kestrel Data');
  assert.equal(imports[0].role, 'Analytics Engineer');
  assert.equal(imports[0].messageId, 'msg-1');
});

test('never imports the same email twice', async () => {
  const store = tempStore();
  const gmail = fakeGmail([confirmation]);
  await runImport({ store, gmail, now: NOW });
  const second = await runImport({ store, gmail, now: NOW });

  assert.equal(second.found, 0);
  assert.equal(store.list('imports').length, 1);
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

test('flags a likely duplicate of an application already tracked', async () => {
  const store = tempStore();
  const existing = store.create('applications', { company: 'Kestrel Data Inc.', role: 'Analytics Engineer', status: 'Applied' });
  await runImport({ store, gmail: fakeGmail([confirmation]), now: NOW });

  assert.equal(store.list('imports')[0].possibleDuplicateId, existing.id);
});

test('query asks Gmail for any of the confirmation subjects', () => {
  const query = buildQuery(new Date(2026, 0, 5));
  assert.match(query, /^after:2026\/01\/05 \{subject:"thank you for applying" /);
  assert.match(query, /subject:"your application was sent"/);
});
