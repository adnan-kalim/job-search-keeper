import { el, showToast } from './dom.js';
import { api } from './api.js';
import { SCHEMA, COLLECTIONS } from '../schema.js';
import { today, formatWithWeekday } from './dates.js';
import { renderDashboard } from './views/dashboard.js';
import { renderTable } from './views/table.js';
import { openForm } from './views/form.js';
import { renderAnalytics } from './views/analytics.js';

const ROUTES = ['today', ...COLLECTIONS, 'analytics'];
const SHORT_LABELS = { today: 'Today', applications: 'Apps', outreach: 'Outreach', activities: 'Activity', interviews: 'Interviews', analytics: 'Stats' };
const PAGE_LABELS = { today: 'Today', analytics: 'Analytics' };

const view = document.getElementById('view');
const dialog = document.getElementById('sheet');

const state = { data: null };

// "#activities?date=2026-11-20" -> { name: 'activities', params }
function currentRoute() {
  const hash = location.hash.slice(1);
  const [name, query] = hash.split('?');
  return {
    name: ROUTES.includes(name) ? name : 'today',
    params: new URLSearchParams(query || ''),
  };
}

function navigate(hash) {
  location.hash = hash;
}

function tabLabel(route) {
  return PAGE_LABELS[route] || SCHEMA[route].label;
}

function renderTabs(active) {
  const tabs = ROUTES.map((route) => {
    const count = COLLECTIONS.includes(route) ? state.data[route].length : null;
    const hasImports = route === 'applications' && state.data.imports.length > 0;
    return el('a', { class: 'tab', href: `#${route}`, 'aria-current': route === active ? 'page' : null },
      tabLabel(route),
      count ? el('span', { class: 'count' }, count) : null,
      hasImports ? el('span', { class: 'dot', title: 'Applications found in Gmail' }) : null);
  });
  document.getElementById('tabs').replaceChildren(...tabs);

  const bottom = ROUTES.map((route) => el('a', { href: `#${route}`, 'aria-current': route === active ? 'page' : null }, SHORT_LABELS[route]));
  document.getElementById('bottom-tabs').replaceChildren(...bottom);
}

function render() {
  if (!state.data) {
    return;
  }
  const route = currentRoute();
  const ctx = {
    data: state.data,
    params: route.params,
    navigate,
    refresh,
    rerender: render,
    openForm: (collection, record = null, presets = null) => openForm({
      dialog, data: state.data, collection, record, presets, onDone: refresh,
    }),
  };

  renderTabs(route.name);
  document.getElementById('today-label').textContent = formatWithWeekday(today());
  let content;
  if (route.name === 'today') {
    content = renderDashboard(ctx);
  } else if (route.name === 'analytics') {
    content = renderAnalytics(ctx);
  } else {
    content = renderTable(ctx, route.name);
  }
  view.replaceChildren(content);
  document.title = route.name === 'today' ? 'Daybook' : `${tabLabel(route.name)} · Daybook`;
}

async function refresh() {
  try {
    state.data = await api.loadAll();
    render();
  } catch (error) {
    view.replaceChildren(el('div', { class: 'empty' },
      el('h2', {}, 'Daybook can’t reach its server'),
      el('p', {}, `Make sure it’s running (npm start), then reload. ${error.message}`)));
  }
}

// After Google sign-in the server sends us back to "#applications?gmail=…".
function announceGmailResult() {
  const result = currentRoute().params.get('gmail');
  if (!result) {
    return;
  }
  showToast(result === 'connected' ? 'Gmail connected. Checking for applications…' : `Gmail didn’t connect: ${result}`);
  history.replaceState(null, '', '#applications');
  // The first check runs in the background; pick up what it finds.
  setTimeout(refresh, 4000);
}

document.getElementById('theme-toggle').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('daybook-theme', next);
  } catch {
    // Theme just won't be remembered in this browser.
  }
});

window.addEventListener('hashchange', () => {
  render();
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

announceGmailResult();
refresh();
