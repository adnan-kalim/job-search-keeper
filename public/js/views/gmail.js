import { el, showToast } from '../dom.js';
import { api, ApiError } from '../api.js';
import { formatRelativeTime } from '../dates.js';

const HIDE_SETUP_KEY = 'daybook-hide-gmail-setup';

function setupHidden() {
  try {
    return localStorage.getItem(HIDE_SETUP_KEY) === 'yes';
  } catch {
    return false;
  }
}

function hideSetup() {
  try {
    localStorage.setItem(HIDE_SETUP_KEY, 'yes');
  } catch {
    // Private windows can refuse storage; the bar just shows again next time.
  }
}

function statusBar(ctx) {
  const gmail = ctx.data.gmail;

  if (!gmail.configured) {
    if (setupHidden()) {
      return null;
    }
    return el('div', { class: 'gmail-bar' },
      el('span', {}, 'Add applications from Gmail automatically. One-time setup takes about 10 minutes — follow docs/gmail-setup.md in the Daybook folder, then reload.'),
      el('div', { class: 'actions' },
        el('button', { class: 'button small quiet', type: 'button', onclick: () => { hideSetup(); ctx.rerender(); } }, 'Not now')));
  }

  if (!gmail.connected) {
    return el('div', { class: 'gmail-bar' },
      el('span', {}, 'Gmail is ready to connect. Daybook only gets read access: it can’t send, change or delete mail.'),
      el('div', { class: 'actions' }, el('a', { class: 'button small primary', href: '/api/gmail/connect' }, 'Connect Gmail')));
  }

  const checkNow = el('button', {
    class: 'button small', type: 'button',
    onclick: async () => {
      checkNow.disabled = true;
      checkNow.textContent = 'Checking…';
      try {
        const result = await api.syncGmail();
        showToast(result.found === 0 ? 'No new applications in Gmail' : `Found ${result.found} new in Gmail`);
      } catch (error) {
        showToast(error.message);
      }
      await ctx.refresh();
    },
  }, gmail.syncing ? 'Checking…' : 'Check now');

  const disconnect = el('button', {
    class: 'button small quiet', type: 'button',
    onclick: async () => {
      await api.disconnectGmail();
      showToast('Gmail disconnected');
      await ctx.refresh();
    },
  }, 'Disconnect');

  const hasError = Boolean(gmail.lastError);
  return el('div', { class: `gmail-bar${hasError ? ' error' : ''}` },
    el('span', {}, hasError
      ? `Gmail check failed: ${gmail.lastError}`
      : `Gmail connected · checked ${formatRelativeTime(gmail.lastSyncAt)}`),
    el('div', { class: 'actions' }, checkNow, disconnect));
}

function trayItem(ctx, item) {
  const company = el('input', { class: 'input', value: item.company || '', placeholder: 'Company', 'aria-label': 'Company' });
  const role = el('input', { class: 'input', value: item.role || '', placeholder: 'Role (not in the email)', 'aria-label': 'Role' });
  const date = el('input', { class: 'input', type: 'date', value: item.dateApplied || '', 'aria-label': 'Date applied' });

  async function accept() {
    try {
      await api.acceptImport(item.id, { company: company.value, role: role.value, dateApplied: date.value });
      showToast(`Added ${company.value}`);
      await ctx.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const missing = Object.keys(error.fieldErrors).join(' and ');
        showToast(`Fill in ${missing} first`);
        (error.fieldErrors.company ? company : role).focus();
      } else {
        showToast(error.message);
      }
    }
  }

  async function dismiss() {
    await api.dismissImport(item.id);
    await ctx.refresh();
  }

  let dupeNote = null;
  if (item.possibleDuplicateId) {
    const existing = ctx.data.applications.find((a) => a.id === item.possibleDuplicateId);
    if (existing) {
      dupeNote = el('span', { class: 'dupe' }, ` · Already tracked as ${[existing.company, existing.role].filter(Boolean).join(' · ')}?`);
    }
  }

  return el('div', { class: 'tray-item' },
    company, role, date,
    el('div', { class: 'actions' },
      el('button', { class: 'button small primary', type: 'button', onclick: accept }, 'Add'),
      el('button', { class: 'button small', type: 'button', onclick: dismiss }, 'Dismiss')),
    el('p', { class: 'meta' }, `“${item.subject}”`, item.source ? ` · ${item.source}` : '', dupeNote));
}

export function renderGmailSection(ctx) {
  const pending = ctx.data.imports;
  const tray = pending.length === 0
    ? null
    : el('section', { class: 'card tray', 'aria-labelledby': 'tray-title' },
      el('div', { class: 'tray-head' },
        el('h2', { class: 'card-title', id: 'tray-title' }, 'Found in Gmail'),
        el('span', { class: 'muted' }, `${pending.length} to review`)),
      pending.map((item) => trayItem(ctx, item)));

  return el('div', {}, statusBar(ctx), tray);
}
