const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

function header(headers, name) {
  const found = headers.find((h) => h.name.toLowerCase() === name.toLowerCase());
  return found ? found.value : '';
}

function decodeBody(data) {
  return Buffer.from(data, 'base64url').toString('utf8');
}

// Walks the MIME tree and keeps the first plain-text and first HTML body.
function collectBodies(part, bodies) {
  if (part.body && part.body.data) {
    if (part.mimeType === 'text/plain' && !bodies.text) {
      bodies.text = decodeBody(part.body.data);
    }
    if (part.mimeType === 'text/html' && !bodies.html) {
      bodies.html = decodeBody(part.body.data);
    }
  }
  for (const child of part.parts || []) {
    collectBodies(child, bodies);
  }
}

// Turns a Gmail API message into the flat shape the parser works with.
export function normalizeMessage(raw) {
  const headers = raw.payload.headers || [];
  const bodies = { text: '', html: '' };
  collectBodies(raw.payload, bodies);
  return {
    id: raw.id,
    receivedAt: Number(raw.internalDate),
    subject: header(headers, 'Subject'),
    from: header(headers, 'From'),
    text: bodies.text,
    html: bodies.html,
  };
}

export function createGmailClient(getAccessToken, fetchImpl = fetch) {
  async function call(url) {
    const token = await getAccessToken();
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Gmail request failed (${response.status}): ${text.slice(0, 200)}`);
    }
    return response.json();
  }

  async function searchMessageIds(query, max) {
    const ids = [];
    let pageToken = '';
    while (ids.length < max) {
      const params = new URLSearchParams({ q: query, maxResults: '100' });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }
      const page = await call(`${API}/messages?${params}`);
      for (const message of page.messages || []) {
        ids.push(message.id);
      }
      if (!page.nextPageToken) {
        break;
      }
      pageToken = page.nextPageToken;
    }
    return ids.slice(0, max);
  }

  async function getMessage(id) {
    const raw = await call(`${API}/messages/${id}?format=full`);
    return normalizeMessage(raw);
  }

  return { searchMessageIds, getMessage };
}
