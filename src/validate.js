import { SCHEMA } from '../public/schema.js';

export class ValidationError extends Error {
  constructor(fieldErrors) {
    super('Some fields need attention');
    this.fieldErrors = fieldErrors;
  }
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;
const LINK_PATTERN = /^([a-z]+)\/([0-9a-f-]+)$/;

function cleanValue(field, raw) {
  if (raw === undefined || raw === null) {
    return '';
  }
  if (field.type === 'number') {
    if (raw === '') {
      return null;
    }
    return Number(raw);
  }
  return String(raw).trim();
}

function checkValue(field, value) {
  const empty = value === '' || value === null;
  if (empty) {
    return field.required ? 'Required' : null;
  }
  if (field.type === 'number') {
    if (!Number.isFinite(value)) {
      return 'Enter a number';
    }
    if (field.min !== undefined && value < field.min) {
      return `Enter between ${field.min} and ${field.max}`;
    }
    if (field.max !== undefined && value > field.max) {
      return `Enter between ${field.min} and ${field.max}`;
    }
  }
  if (field.type === 'date' && !DATE_PATTERN.test(value)) {
    return 'Use a valid date';
  }
  if (field.type === 'time' && !TIME_PATTERN.test(value)) {
    return 'Use a valid time';
  }
  if (field.type === 'select' && !field.options.includes(value)) {
    return 'Pick one of the options';
  }
  if (field.type === 'link') {
    const match = LINK_PATTERN.exec(value);
    if (!match || !field.targets.includes(match[1])) {
      return 'Pick a record to link';
    }
  }
  return null;
}

// Keeps only the fields the schema knows about, trims them, and checks them.
// `existing` is the stored record on update, so required fields already set
// there don't have to be sent again.
export function validateRecord(collection, input, existing = null) {
  const schema = SCHEMA[collection];
  if (!schema) {
    throw new Error(`Unknown collection: ${collection}`);
  }
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new ValidationError({ _form: 'Expected an object' });
  }

  const cleaned = {};
  const errors = {};
  for (const field of schema.fields) {
    const provided = Object.hasOwn(input, field.name);
    if (!provided && existing) {
      continue;
    }
    const value = cleanValue(field, input[field.name]);
    const problem = checkValue(field, value);
    if (problem) {
      errors[field.name] = problem;
    }
    cleaned[field.name] = value;
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError(errors);
  }
  return cleaned;
}
