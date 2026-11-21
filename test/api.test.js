import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

const port = 40000 + Math.floor(Math.random() * 10000);
const base = `http://127.0.0.1:${port}`;
let app;
let dataDir;

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'daybook-api-'));
  app = createApp({ dataDir, port });
  await new Promise((resolve) => app.server.listen(port, '127.0.0.1', resolve));
});

after(() => {
  app.server.close();
});

function send(method, url, body, headers = {}) {
  const init = { method, headers: { ...headers } };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  return fetch(base + url, init);
}

test('creates, updates, lists and deletes an application', async () => {
  const created = await send('POST', '/api/applications', {
    company: ' Northwind Robotics ', role: 'ML Engineer', status: 'Applied', dateApplied: '2026-11-02', extra: 'ignored',
  });
  assert.equal(created.status, 201);
  const record = await created.json();
  assert.equal(record.company, 'Northwind Robotics');
  assert.equal(record.extra, undefined);

  const updated = await send('PUT', `/api/applications/${record.id}`, { status: 'Interviewing' });
  assert.equal((await updated.json()).status, 'Interviewing');

  const data = await (await fetch(`${base}/api/data`)).json();
  assert.equal(data.applications.length, 1);
  assert.equal(data.gmail.configured, false);

  const removed = await send('DELETE', `/api/applications/${record.id}`);
  assert.equal(removed.status, 200);
});

test('rejects missing required fields with per-field messages', async () => {
  const response = await send('POST', '/api/activities', { date: '2026-11-21', minutes: 0 });
  assert.equal(response.status, 422);
  const body = await response.json();
  assert.equal(body.fieldErrors.minutes, 'Enter between 1 and 600');
  assert.equal(body.fieldErrors.description, 'Required');
});

test('deleting an application clears links to it but keeps the interview', async () => {
  const app1 = await (await send('POST', '/api/applications', { company: 'Lumen Health', role: 'Data Scientist' })).json();
  const interview = await (await send('POST', '/api/interviews', {
    relatedTo: `applications/${app1.id}`, date: '2026-11-18', round: 'Onsite panel',
  })).json();

  await send('DELETE', `/api/applications/${app1.id}`);
  const data = await (await fetch(`${base}/api/data`)).json();
  const kept = data.interviews.find((i) => i.id === interview.id);
  assert.equal(kept.round, 'Onsite panel');
  assert.equal(kept.relatedTo, '');
});

test('refuses links to records that do not exist', async () => {
  const response = await send('POST', '/api/activities', {
    date: '2026-11-21', minutes: 30, description: 'Read papers', relatedTo: 'outreach/00000000-0000-0000-0000-000000000000',
  });
  assert.equal(response.status, 422);
});

test('accepting an import creates an application; dismissing hides it', async () => {
  const pending = app.store.create('imports', {
    messageId: 'm-9', status: 'pending', company: 'Orbital Maps', role: '', dateApplied: '2026-11-18', source: 'Wellfound', link: '',
  });
  const other = app.store.create('imports', { messageId: 'm-10', status: 'pending', company: 'Spam Co', role: 'x', dateApplied: '2026-11-18' });

  const accepted = await send('POST', `/api/imports/${pending.id}/accept`, { company: 'Orbital Maps', role: 'Data Engineer' });
  assert.equal(accepted.status, 201);
  const application = await accepted.json();
  assert.equal(application.status, 'Applied');
  assert.equal(application.source, 'Wellfound');
  assert.equal(application.dateApplied, '2026-11-18');

  await send('POST', `/api/imports/${other.id}/dismiss`, {});
  const data = await (await fetch(`${base}/api/data`)).json();
  assert.equal(data.imports.length, 0);
});

test('a skipped email can be pulled into the review tray', async () => {
  const skipped = app.store.create('imports', {
    messageId: 'm-11', status: 'skipped', subject: 'Thank you for applying', dateApplied: '2026-11-10', reasons: ['Rejection email'],
  });
  let data = await (await fetch(`${base}/api/data`)).json();
  assert.equal(data.skippedImports.some((s) => s.id === skipped.id), true);

  const response = await send('POST', `/api/imports/${skipped.id}/review`, {});
  assert.equal(response.status, 200);
  data = await (await fetch(`${base}/api/data`)).json();
  const pending = data.imports.find((i) => i.id === skipped.id);
  assert.deepEqual(pending.reasons, ['Rejection email', 'You asked to review this']);
});

test('a Gmail sync before connecting says so plainly', async () => {
  const response = await send('POST', '/api/gmail/sync', { lookbackDays: 60 });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, 'Gmail is not connected');
});

test('blocks writes from other origins and plain form posts', async () => {
  const wrongOrigin = await send('POST', '/api/applications', { company: 'X', role: 'Y' }, { Origin: 'https://evil.example' });
  assert.equal(wrongOrigin.status, 403);

  const formPost = await fetch(`${base}/api/applications`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'company=X&role=Y',
  });
  assert.equal(formPost.status, 415);
});

test('serves the app shell and refuses paths outside public/', async () => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  const sneaky = await fetch(`${base}/..%2Fpackage.json`);
  assert.equal(sneaky.status, 404);
});
