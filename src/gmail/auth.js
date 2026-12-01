import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Read-only: Daybook can search and read mail, never send, change or delete it.
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

// Google's "Desktop app" OAuth flow, done by hand so Daybook needs no packages.
// The credentials file is the JSON downloaded from Google Cloud; the token
// file is written here after the user signs in. Both stay in the data folder.
export function createGmailAuth(dataDir, fetchImpl = fetch, onConnected = null) {
  const credentialsPath = path.join(dataDir, 'google-credentials.json');
  const tokenPath = path.join(dataDir, 'gmail-token.json');

  // state -> PKCE verifier for sign-ins that are in progress.
  const pending = new Map();

  function readCredentials() {
    if (!fs.existsSync(credentialsPath)) {
      return null;
    }
    const raw = JSON.parse(fs.readFileSync(credentialsPath, 'utf8'));
    const client = raw.installed || raw.web;
    if (!client || !client.client_id || !client.client_secret) {
      return null;
    }
    return { clientId: client.client_id, clientSecret: client.client_secret };
  }

  function readToken() {
    if (!fs.existsSync(tokenPath)) {
      return null;
    }
    return JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
  }

  function writeToken(token) {
    fs.writeFileSync(tokenPath, JSON.stringify(token, null, 2));
  }

  function isConfigured() {
    return readCredentials() !== null;
  }

  function isConnected() {
    const token = readToken();
    return Boolean(token && token.refreshToken);
  }

  function startConnect(redirectUri) {
    const credentials = readCredentials();
    if (!credentials) {
      throw new Error('Google credentials file not found');
    }
    const state = crypto.randomBytes(16).toString('hex');
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    pending.set(state, verifier);

    const params = new URLSearchParams({
      client_id: credentials.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: GMAIL_SCOPE,
      // offline + consent makes Google return a refresh token every time.
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    return `${AUTH_URL}?${params}`;
  }

  async function requestToken(body) {
    const response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body),
    });
    const json = await response.json();
    if (!response.ok) {
      const error = new Error(`Google sign-in failed: ${json.error_description || json.error || response.status}`);
      // The message carries only the description ("Token has been expired or
      // revoked."), so callers check this code instead.
      error.code = json.error;
      throw error;
    }
    return json;
  }

  async function finishConnect({ code, state, redirectUri }) {
    const verifier = pending.get(state);
    if (!verifier) {
      throw new Error('This sign-in link has expired. Start again from Daybook.');
    }
    pending.delete(state);
    const credentials = readCredentials();
    const json = await requestToken({
      code,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    });
    writeToken({
      refreshToken: json.refresh_token,
      accessToken: json.access_token,
      expiresAt: Date.now() + json.expires_in * 1000,
    });
    if (onConnected) {
      onConnected();
    }
  }

  async function getAccessToken() {
    const token = readToken();
    if (!token || !token.refreshToken) {
      throw new Error('Gmail is not connected');
    }
    // Refresh a minute early so a request never starts with a dying token.
    if (token.accessToken && token.expiresAt > Date.now() + 60_000) {
      return token.accessToken;
    }
    const credentials = readCredentials();
    const json = await requestToken({
      refresh_token: token.refreshToken,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      grant_type: 'refresh_token',
    });
    const refreshed = {
      refreshToken: json.refresh_token || token.refreshToken,
      accessToken: json.access_token,
      expiresAt: Date.now() + json.expires_in * 1000,
    };
    writeToken(refreshed);
    return refreshed.accessToken;
  }

  function disconnect() {
    if (fs.existsSync(tokenPath)) {
      fs.unlinkSync(tokenPath);
    }
  }

  return { isConfigured, isConnected, startConnect, finishConnect, getAccessToken, disconnect };
}
