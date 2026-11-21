import { SCHEMA } from '../schema.js';

// Human labels for a "collection/id" link, e.g. for "Related to" columns.
export function describeLink(data, link) {
  if (!link) {
    return { title: '', sub: '' };
  }
  const [collection, id] = link.split('/');
  const record = (data[collection] || []).find((r) => r.id === id);
  if (!record) {
    return { title: '', sub: '' };
  }
  if (collection === 'applications') {
    return { title: record.company, sub: [record.role, 'Application'].filter(Boolean).join(' · ') };
  }
  return { title: record.name, sub: [record.organization, 'Outreach'].filter(Boolean).join(' · ') };
}

export function recordTitle(collection, record) {
  const fields = SCHEMA[collection].titleFields;
  return fields.map((name) => record[name]).filter(Boolean).join(' · ');
}

// Options for a link field's dropdown, grouped by collection.
export function linkOptions(data, targets) {
  return targets.map((collection) => ({
    label: SCHEMA[collection].label,
    options: [...data[collection]]
      .sort((a, b) => recordTitle(collection, a).localeCompare(recordTitle(collection, b)))
      .map((record) => ({ value: `${collection}/${record.id}`, label: recordTitle(collection, record) })),
  }));
}
