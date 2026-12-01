import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

// Google's real answer when a Testing-mode refresh token reaches its 7 days.
async function expiredTokenFetch(url) {
  if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
    return new Response(
      JSON.stringify({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    );
  }
  throw new Error(`Unexpected request to ${url}`);
}

test('an expired Gmail sign-in drops the token and asks to reconnect', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'daybook-expiry-'));
  const credentials = { installed: { client_id: 'test-client', client_secret: 'test-secret' } };
  fs.writeFileSync(path.join(dataDir, 'google-credentials.json'), JSON.stringify(credentials));
  fs.writeFileSync(path.join(dataDir, 'gmail-token.json'), JSON.stringify({ refreshToken: 'old', accessToken: 'old', expiresAt: 0 }));

  const port = 40000 + Math.floor(Math.random() * 10000);
  const app = createApp({ dataDir, port, fetchImpl: expiredTokenFetch });
  await new Promise((resolve) => app.server.listen(port, '127.0.0.1', resolve));

  try {
    const sync = await fetch(`http://127.0.0.1:${port}/api/gmail/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.notEqual(sync.status, 200);

    const status = await (await fetch(`http://127.0.0.1:${port}/api/gmail/status`)).json();
    assert.equal(status.connected, false);
    assert.match(status.lastError, /Connect Gmail to reconnect/);
    assert.equal(fs.existsSync(path.join(dataDir, 'gmail-token.json')), false);
  } finally {
    app.server.close();
  }
});
