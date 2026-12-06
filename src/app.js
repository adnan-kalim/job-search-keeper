import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA, COLLECTIONS, IMPORTS } from '../public/schema.js';
import { createStore } from './store.js';
import { validateRecord, ValidationError } from './validate.js';
import { createGmailAuth } from './gmail/auth.js';
import { createGmailClient } from './gmail/client.js';
import { runImport } from './gmail/importer.js';
import { importAccuracy } from './gmail/accuracy.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
const MAX_BODY_BYTES = 1_000_000;
const AUTO_SYNC_MS = 60 * 60 * 1000;
const MAX_SKIPPED_SHOWN = 100;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const type = req.headers['content-type'] || '';
  // Requiring JSON means a random web page can't post here with a plain form:
  // browsers make cross-site JSON requests ask permission first, and we never grant it.
  if (!type.startsWith('application/json')) {
    throw new HttpError(415, 'Send JSON');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request too large');
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

export function createApp({ dataDir, port, fetchImpl = fetch }) {
  const store = createStore(dataDir);
  // A fresh sign-in clears the "access ended, reconnect" message.
  const gmailAuth = createGmailAuth(dataDir, fetchImpl, () => {
    const meta = store.getMeta('gmail') || {};
    store.setMeta('gmail', { ...meta, lastError: null });
  });
  const gmail = createGmailClient(() => gmailAuth.getAccessToken(), fetchImpl);

  const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const allowedOrigins = allowedHosts.map((host) => `http://${host}`);
  // Google only allows loopback IPs for desktop sign-in redirects.
  const redirectUri = `http://127.0.0.1:${port}/api/gmail/callback`;

  let syncInProgress = null;

  function gmailStatus() {
    const meta = store.getMeta('gmail') || {};
    return {
      configured: gmailAuth.isConfigured(),
      connected: gmailAuth.isConnected(),
      syncing: syncInProgress !== null,
      lastSyncAt: meta.lastSyncAt || null,
      lastError: meta.lastError || null,
    };
  }

  // One sync at a time. A plain second request shares the running sync; a
  // backfill (lookbackDays) waits for it and then runs its own wider search.
  function syncGmail(lookbackDays = null) {
    if (syncInProgress && lookbackDays) {
      return syncInProgress.catch(() => {}).then(() => syncGmail(lookbackDays));
    }
    if (syncInProgress) {
      return syncInProgress;
    }
    syncInProgress = runImport({ store, gmail, lookbackDays })
      .catch((error) => {
        const meta = store.getMeta('gmail') || {};
        let message = error.message;
        // In Google's "Testing" mode, sign-ins expire after 7 days. Drop the
        // dead token so the app offers "Connect Gmail" again.
        if (error.code === 'invalid_grant') {
          gmailAuth.disconnect();
          message = 'Google ended Daybook’s Gmail access (it does this every 7 days while the Google app is in Testing). Click Connect Gmail to reconnect.';
        }
        store.setMeta('gmail', { ...meta, lastError: message });
        throw new Error(message);
      })
      .finally(() => {
        syncInProgress = null;
      });
    return syncInProgress;
  }

  function checkLinks(collection, record) {
    for (const field of SCHEMA[collection].fields) {
      if (field.type !== 'link' || !record[field.name]) {
        continue;
      }
      const [target, id] = record[field.name].split('/');
      if (!store.get(target, id)) {
        throw new ValidationError({ [field.name]: 'That record no longer exists' });
      }
    }
  }

  function dataPayload() {
    const snapshot = store.snapshot();
    const payload = {};
    for (const name of COLLECTIONS) {
      payload[name] = snapshot[name];
    }
    payload.imports = snapshot[IMPORTS].filter((item) => item.status === 'pending');
    // Newest first, and only what the "Skipped emails" list shows.
    payload.skippedImports = snapshot[IMPORTS]
      .filter((item) => item.status === 'skipped')
      .sort((a, b) => (b.dateApplied || '').localeCompare(a.dateApplied || ''))
      .slice(0, MAX_SKIPPED_SHOWN)
      .map((item) => ({ id: item.id, subject: item.subject, from: item.from, dateApplied: item.dateApplied, reasons: item.reasons }));
    payload.importAccuracy = importAccuracy({ imports: snapshot[IMPORTS], applications: snapshot.applications });
    payload.gmail = gmailStatus();
    return payload;
  }

  async function handleApi(req, res, url) {
    const parts = url.pathname.split('/').filter(Boolean).slice(1);
    const method = req.method;

    if (method === 'GET' && parts[0] === 'data' && parts.length === 1) {
      return sendJson(res, 200, dataPayload());
    }

    if (parts[0] === 'gmail') {
      return handleGmail(req, res, parts[1], url);
    }

    if (parts[0] === 'imports' && parts.length === 3 && method === 'POST') {
      return handleImportDecision(req, res, parts[1], parts[2]);
    }

    const collection = parts[0];
    if (!COLLECTIONS.includes(collection) || parts.length > 2) {
      throw new HttpError(404, 'Not found');
    }
    const id = parts[1];

    if (method === 'POST' && !id) {
      const input = await readJson(req);
      const record = validateRecord(collection, input);
      checkLinks(collection, record);
      return sendJson(res, 201, store.create(collection, record));
    }
    if (method === 'PUT' && id) {
      const existing = store.get(collection, id);
      if (!existing) {
        throw new HttpError(404, 'Not found');
      }
      const input = await readJson(req);
      const changes = validateRecord(collection, input, existing);
      checkLinks(collection, changes);
      return sendJson(res, 200, store.update(collection, id, changes));
    }
    if (method === 'DELETE' && id) {
      if (!store.remove(collection, id)) {
        throw new HttpError(404, 'Not found');
      }
      return sendJson(res, 200, { ok: true });
    }
    throw new HttpError(405, 'Method not allowed');
  }

  async function handleImportDecision(req, res, importId, decision) {
    const item = store.get(IMPORTS, importId);
    // "Review anyway" moves a skipped email into the tray as a partial.
    if (item && item.status === 'skipped' && decision === 'review') {
      await readJson(req);
      const reasons = [...(item.reasons || []), 'You asked to review this'];
      store.update(IMPORTS, importId, { status: 'pending', verdict: 'partial', reasons });
      return sendJson(res, 200, { ok: true });
    }
    if (!item || item.status !== 'pending') {
      throw new HttpError(404, 'This import is no longer waiting for review');
    }
    if (decision === 'dismiss') {
      store.update(IMPORTS, importId, { status: 'dismissed' });
      return sendJson(res, 200, { ok: true });
    }
    if (decision === 'accept') {
      const input = await readJson(req);
      const record = validateRecord('applications', {
        company: input.company,
        role: input.role,
        status: 'Applied',
        dateApplied: input.dateApplied || item.dateApplied,
        source: input.source ?? item.source,
        link: input.link ?? item.link,
        notes: item.subject ? `Added from Gmail: “${item.subject}”` : '',
      });
      const application = store.create('applications', record);
      store.update(IMPORTS, importId, { status: 'added', applicationId: application.id });
      return sendJson(res, 201, application);
    }
    throw new HttpError(404, 'Not found');
  }

  async function handleGmail(req, res, action, url) {
    if (req.method === 'GET' && action === 'status') {
      return sendJson(res, 200, gmailStatus());
    }
    if (req.method === 'GET' && action === 'connect') {
      const authUrl = gmailAuth.startConnect(redirectUri);
      res.writeHead(302, { Location: authUrl });
      return res.end();
    }
    if (req.method === 'GET' && action === 'callback') {
      const error = url.searchParams.get('error');
      if (error) {
        res.writeHead(302, { Location: `/#applications?gmail=${encodeURIComponent(error)}` });
        return res.end();
      }
      try {
        await gmailAuth.finishConnect({
          code: url.searchParams.get('code'),
          state: url.searchParams.get('state'),
          redirectUri,
        });
      } catch (signInError) {
        console.error(signInError);
        res.writeHead(302, { Location: `/#applications?gmail=${encodeURIComponent(signInError.message)}` });
        return res.end();
      }
      syncGmail().catch(() => {});
      res.writeHead(302, { Location: '/#applications?gmail=connected' });
      return res.end();
    }
    if (req.method === 'POST' && action === 'sync') {
      const body = await readJson(req);
      if (!gmailAuth.isConnected()) {
        throw new HttpError(409, 'Gmail is not connected');
      }
      let lookbackDays = null;
      if (body.lookbackDays !== undefined) {
        lookbackDays = Number(body.lookbackDays);
        if (!Number.isInteger(lookbackDays) || lookbackDays < 1 || lookbackDays > 365) {
          throw new HttpError(400, 'lookbackDays must be a whole number from 1 to 365');
        }
      }
      const result = await syncGmail(lookbackDays);
      return sendJson(res, 200, result);
    }
    if (req.method === 'POST' && action === 'disconnect') {
      await readJson(req);
      gmailAuth.disconnect();
      return sendJson(res, 200, gmailStatus());
    }
    throw new HttpError(404, 'Not found');
  }

  function serveStatic(req, res, url) {
    const relative = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const filePath = path.resolve(PUBLIC_DIR, relative);
    if (!filePath.startsWith(path.resolve(PUBLIC_DIR)) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    const type = CONTENT_TYPES[path.extname(filePath)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    fs.createReadStream(filePath).pipe(res);
  }

  async function handle(req, res) {
    // Only answer requests addressed to this machine by name. This blocks
    // "DNS rebinding", where a website points its own domain at 127.0.0.1.
    if (!allowedHosts.includes(req.headers.host)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      return res.end('Forbidden host');
    }
    const origin = req.headers.origin;
    if (req.method !== 'GET' && origin && !allowedOrigins.includes(origin)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      return res.end('Forbidden origin');
    }

    const url = new URL(req.url, `http://${req.headers.host}`);
    try {
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        serveStatic(req, res, url);
      }
    } catch (error) {
      if (error instanceof ValidationError) {
        return sendJson(res, 422, { error: error.message, fieldErrors: error.fieldErrors });
      }
      if (error instanceof HttpError) {
        return sendJson(res, error.status, { error: error.message });
      }
      console.error(error);
      return sendJson(res, 500, { error: error.message || 'Something went wrong' });
    }
  }

  const server = http.createServer(handle);

  function startAutoSync() {
    const tick = () => {
      if (gmailAuth.isConnected()) {
        syncGmail().catch((error) => console.error('Gmail sync failed:', error.message));
      }
    };
    tick();
    const timer = setInterval(tick, AUTO_SYNC_MS);
    timer.unref();
  }

  return { server, store, syncGmail, startAutoSync };
}
