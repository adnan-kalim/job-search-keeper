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
      el('span', {}, gmail.lastError || 'Gmail is ready to connect. Daybook only gets read access: it can’t send, change or delete mail.'),
      el('div', { class: 'actions' }, el('a', { class: 'button small primary', href: '/api/gmail/connect' }, 'Connect Gmail')));
  }

  const checkNow = el('button', {
    class: 'button small', type: 'button',
    onclick: async () => {
      checkNow.disabled = true;
      checkNow.textContent = 'Checking…';
      try {
        const result = await api.syncGmail();
        showToast(syncSummary(result));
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

function syncSummary(result) {
  if (result.added === 0 && result.review === 0) {
    return 'No new applications in Gmail';
  }
  const parts = [];
  if (result.added > 0) {
    parts.push(`added ${result.added}`);
  }
  if (result.review > 0) {
    parts.push(`${result.review} to review`);
  }
  return `Gmail: ${parts.join(', ')}`;
}

// A field the parser guessed or couldn't find gets a "check this" mark.
function trayField(value, confidence, label, placeholder) {
  const input = el('input', { class: 'input', value: value || '', placeholder, 'aria-label': label });
  if (confidence === 'sure') {
    return el('div', { class: 'tray-field' }, input);
  }
  const note = confidence === 'guess' ? 'Guessed — check this' : 'Not in the email';
  return el('div', { class: 'tray-field flagged' }, input, el('span', { class: 'flag' }, note));
}

function trayItem(ctx, item) {
  const companyField = trayField(item.company, item.companyConfidence || 'guess', 'Company', 'Company');
  const roleField = trayField(item.role, item.roleConfidence || (item.role ? 'guess' : 'missing'), 'Role', 'Role');
  const company = companyField.querySelector('input');
  const role = roleField.querySelector('input');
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

  const reasons = (item.reasons || []).join(' · ');

  return el('div', { class: 'tray-item' },
    companyField, roleField, date,
    el('div', { class: 'actions' },
      el('button', { class: 'button small primary', type: 'button', onclick: accept }, 'Add'),
      el('button', { class: 'button small', type: 'button', onclick: dismiss }, 'Dismiss')),
    el('p', { class: 'meta' },
      reasons ? el('span', { class: 'why' }, reasons) : null,
      reasons ? ' · ' : '',
      `“${item.subject}”`,
      item.source ? ` · ${item.source}` : ''));
}

function skippedList(ctx) {
  const skipped = ctx.data.skippedImports || [];
  if (skipped.length === 0) {
    return null;
  }
  const rows = skipped.map((item) => el('li', { class: 'skipped-row' },
    el('div', {},
      el('p', { class: 'skipped-subject' }, item.subject || '(no subject)'),
      el('p', { class: 'skipped-meta' }, [item.dateApplied, (item.reasons || []).join(' · ')].filter(Boolean).join(' · '))),
    el('button', {
      class: 'button small', type: 'button',
      onclick: async () => {
        await api.reviewImport(item.id);
        showToast('Moved to the review tray');
        await ctx.refresh();
      },
    }, 'Review anyway')));

  return el('details', { class: 'skipped' },
    el('summary', {}, `Skipped emails (${skipped.length})`,
      el('span', { class: 'faint' }, ' · rejections, codes and anything that wasn’t a new application')),
    el('ul', {}, rows));
}

export function renderGmailSection(ctx) {
  const pending = ctx.data.imports;
  const tray = pending.length === 0
    ? null
    : el('section', { class: 'card tray', 'aria-labelledby': 'tray-title' },
      el('div', { class: 'tray-head' },
        el('h2', { class: 'card-title', id: 'tray-title' }, 'Found in Gmail'),
        el('span', { class: 'muted' }, `${pending.length} to review — confident ones were added for you`)),
      pending.map((item) => trayItem(ctx, item)));

  return el('div', {}, statusBar(ctx), tray, skippedList(ctx));
}
