export class ApiError extends Error {
  constructor(message, fieldErrors) {
    super(message);
    this.fieldErrors = fieldErrors || null;
  }
}

async function request(method, url, body) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const response = await fetch(url, init);
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(json.error || `Request failed (${response.status})`, json.fieldErrors);
  }
  return json;
}

export const api = {
  loadAll: () => request('GET', '/api/data'),
  create: (collection, fields) => request('POST', `/api/${collection}`, fields),
  update: (collection, id, fields) => request('PUT', `/api/${collection}/${id}`, fields),
  remove: (collection, id) => request('DELETE', `/api/${collection}/${id}`),
  acceptImport: (id, fields) => request('POST', `/api/imports/${id}/accept`, fields),
  dismissImport: (id) => request('POST', `/api/imports/${id}/dismiss`, {}),
  reviewImport: (id) => request('POST', `/api/imports/${id}/review`, {}),
  syncGmail: () => request('POST', '/api/gmail/sync', {}),
  disconnectGmail: () => request('POST', '/api/gmail/disconnect', {}),
};
