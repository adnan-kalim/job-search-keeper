import { el, icon, CLOSE_ICON, showToast } from '../dom.js';
import { SCHEMA } from '../../schema.js';
import { api, ApiError } from '../api.js';
import { today, formatRelativeTime } from '../dates.js';
import { describeLink, linkOptions, recordTitle } from '../records.js';

const MINUTES_STEP = 5;
// Selects with this many options or fewer show as a segmented control.
const SEGMENTED_MAX_OPTIONS = 3;
const WIDE_FIELDS = ['description', 'relatedTo'];

function initialValue(field, record, presets) {
  if (record) {
    return record[field.name] ?? '';
  }
  if (presets && presets[field.name] !== undefined) {
    return presets[field.name];
  }
  if (field.default === 'today') {
    return today();
  }
  return field.default ?? '';
}

function inputFor(field, value, data) {
  const id = `field-${field.name}`;

  if (field.type === 'longtext') {
    return el('textarea', { class: 'textarea', id, name: field.name }, value);
  }

  if (field.type === 'number') {
    const input = el('input', { class: 'input', id, name: field.name, type: 'number', inputmode: 'numeric', min: field.min, max: field.max, value });
    const step = (delta) => {
      const current = Number(input.value) || 0;
      input.value = Math.min(field.max, Math.max(field.min, current + delta));
    };
    return el('div', { class: 'stepper' }, input,
      el('button', { type: 'button', 'aria-label': `${MINUTES_STEP} less`, onclick: () => step(-MINUTES_STEP) }, '−'),
      el('button', { type: 'button', 'aria-label': `${MINUTES_STEP} more`, onclick: () => step(MINUTES_STEP) }, '+'));
  }

  if (field.type === 'select' && field.options.length <= SEGMENTED_MAX_OPTIONS) {
    return el('div', { class: 'segmented', role: 'radiogroup', 'aria-labelledby': `${id}-label` },
      field.options.map((option) => el('label', {},
        el('input', { type: 'radio', name: field.name, value: option, checked: option === value }),
        option)));
  }

  if (field.type === 'select') {
    return el('select', { class: 'select', id, name: field.name },
      field.required || field.default ? null : el('option', { value: '' }, '—'),
      field.options.map((option) => el('option', { value: option, selected: option === value }, option)));
  }

  if (field.type === 'link') {
    return el('select', { class: 'select', id, name: field.name },
      el('option', { value: '' }, field.required ? 'Choose…' : 'Not linked'),
      linkOptions(data, field.targets).map((group) => el('optgroup', { label: group.label },
        group.options.map((option) => el('option', { value: option.value, selected: option.value === value }, option.label)))));
  }

  const types = { date: 'date', time: 'time', url: 'url', text: 'text' };
  const attrs = { class: 'input', id, name: field.name, type: types[field.type], value };
  if (field.suggestions) {
    attrs.list = `${id}-suggestions`;
    return el('div', {}, el('input', attrs),
      el('datalist', { id: `${id}-suggestions` }, field.suggestions.map((s) => el('option', { value: s }))));
  }
  return el('input', attrs);
}

function readValues(form, fields) {
  const formData = new FormData(form);
  const values = {};
  for (const field of fields) {
    values[field.name] = formData.get(field.name) ?? '';
  }
  return values;
}

function localRequiredErrors(fields, values) {
  const errors = {};
  for (const field of fields) {
    if (field.required && String(values[field.name]).trim() === '') {
      errors[field.name] = 'Required';
    }
  }
  return errors;
}

export function openForm({ dialog, data, collection, record = null, presets = null, onDone }) {
  const schema = SCHEMA[collection];
  const isNew = !record;

  let overline = isNew ? `New ${schema.singular}` : schema.singular;
  if (!isNew && record.relatedTo) {
    overline += ` · ${describeLink(data, record.relatedTo).title}`;
  }
  const title = isNew ? schema.addLabel : recordTitle(collection, record) || schema.singular;

  const fieldNodes = {};
  const alert = el('div', { class: 'form-alert', role: 'alert', hidden: true });
  const body = el('div', { class: 'sheet-body' }, alert);

  for (const field of schema.fields) {
    if (field.section) {
      body.append(el('div', { class: 'section-rule' }, el('span', { class: 'overline' }, field.section)));
    }
    const value = initialValue(field, record, presets);
    const wide = field.type === 'longtext' || WIDE_FIELDS.includes(field.name);
    const labelNode = field.type === 'select' && field.options.length <= SEGMENTED_MAX_OPTIONS
      ? el('span', { class: 'label', id: `field-${field.name}-label` }, field.label)
      : el('label', { for: `field-${field.name}` }, field.label);
    if (field.required) {
      labelNode.append(el('span', { class: 'req', 'aria-hidden': 'true' }, '*'));
    }
    const errorText = el('span', { class: 'error-text', hidden: true });
    const wrapper = el('div', { class: `field${wide ? ' wide' : ''}` }, labelNode, inputFor(field, value, data), errorText);
    fieldNodes[field.name] = { wrapper, errorText };
    body.append(wrapper);
  }

  function showErrors(errors) {
    const names = Object.keys(errors);
    for (const [name, node] of Object.entries(fieldNodes)) {
      const message = errors[name];
      node.wrapper.classList.toggle('has-error', Boolean(message));
      node.errorText.hidden = !message;
      node.errorText.textContent = message || '';
    }
    alert.hidden = names.length === 0;
    alert.textContent = names.length === 1
      ? 'One field needs a little more before saving.'
      : `${names.length} fields need a little more before saving.`;
    if (names.length > 0) {
      const first = fieldNodes[names[0]].wrapper.querySelector('input, select, textarea');
      if (first) {
        first.focus();
      }
    }
  }

  async function save(event) {
    event.preventDefault();
    const values = readValues(form, schema.fields);
    const errors = localRequiredErrors(schema.fields, values);
    if (Object.keys(errors).length > 0) {
      showErrors(errors);
      return;
    }
    try {
      if (isNew) {
        await api.create(collection, values);
        showToast(`Saved ${schema.singular}`);
      } else {
        await api.update(collection, record.id, values);
        showToast('Changes saved');
      }
      dialog.close();
      await onDone();
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        showErrors(error.fieldErrors);
      } else {
        alert.hidden = false;
        alert.textContent = error.message;
      }
    }
  }

  // Delete asks twice: the first click arms it, the second one deletes.
  let deleteArmed = false;
  const deleteButton = isNew ? null : el('button', {
    class: 'button danger-text', type: 'button',
    onclick: async () => {
      if (!deleteArmed) {
        deleteArmed = true;
        deleteButton.className = 'button danger small';
        deleteButton.textContent = `Delete this ${schema.singular} for good`;
        return;
      }
      await api.remove(collection, record.id);
      showToast('Deleted');
      dialog.close();
      await onDone();
    },
  }, 'Delete');

  const form = el('form', { method: 'dialog', novalidate: true, onsubmit: save },
    el('div', { class: 'sheet-head' },
      el('p', { class: 'overline' }, overline),
      el('h2', { id: 'sheet-title' }, title),
      el('button', { class: 'icon-button', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, icon(CLOSE_ICON))),
    body,
    el('div', { class: 'sheet-foot' },
      deleteButton,
      isNew ? null : el('span', { class: 'edited' }, `Last edited ${formatRelativeTime(record.updatedAt)}`),
      el('span', { class: 'spacer' }),
      el('button', { class: 'button', type: 'button', onclick: () => dialog.close() }, 'Cancel'),
      el('button', { class: 'button primary', type: 'submit' }, isNew ? 'Save' : 'Save changes')));

  dialog.replaceChildren(form);
  dialog.setAttribute('aria-labelledby', 'sheet-title');
  dialog.showModal();
  const firstInput = form.querySelector('.sheet-body input:not([type=radio]), .sheet-body select, .sheet-body textarea');
  if (firstInput && isNew) {
    firstInput.focus();
  }
}
