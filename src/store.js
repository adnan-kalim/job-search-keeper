import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { COLLECTIONS, IMPORTS } from '../public/schema.js';

const ALL_COLLECTIONS = [...COLLECTIONS, IMPORTS];

function emptyData() {
  const data = { meta: {} };
  for (const name of ALL_COLLECTIONS) {
    data[name] = [];
  }
  return data;
}

function todayStamp() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

// Everything Daybook knows lives in one readable JSON file. Data is small
// (hundreds of records), so it is held in memory and rewritten on each change.
export function createStore(dataDir) {
  const filePath = path.join(dataDir, 'tracker.json');
  fs.mkdirSync(dataDir, { recursive: true });

  let data = load();
  backupOncePerDay();

  function load() {
    if (!fs.existsSync(filePath)) {
      return emptyData();
    }
    const loaded = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    // Fill in collections added in later versions of the app.
    const filled = { ...emptyData(), ...loaded };
    filled.meta = loaded.meta || {};
    return filled;
  }

  function save() {
    // Write a temp file then rename it over the real one, so a crash mid-write
    // can never leave a half-written tracker.json behind.
    const tempPath = filePath + '.tmp';
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2));
    fs.renameSync(tempPath, filePath);
  }

  function backupOncePerDay() {
    if (!fs.existsSync(filePath)) {
      return;
    }
    const backupDir = path.join(dataDir, 'backups');
    const backupPath = path.join(backupDir, `tracker-${todayStamp()}.json`);
    if (!fs.existsSync(backupPath)) {
      fs.mkdirSync(backupDir, { recursive: true });
      fs.copyFileSync(filePath, backupPath);
    }
  }

  function requireCollection(collection) {
    if (!ALL_COLLECTIONS.includes(collection)) {
      throw new Error(`Unknown collection: ${collection}`);
    }
    return data[collection];
  }

  function snapshot() {
    return structuredClone(data);
  }

  function list(collection) {
    return structuredClone(requireCollection(collection));
  }

  function get(collection, id) {
    const record = requireCollection(collection).find((r) => r.id === id);
    return record ? structuredClone(record) : null;
  }

  function create(collection, fields) {
    const now = new Date().toISOString();
    const record = { ...fields, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    requireCollection(collection).push(record);
    save();
    return structuredClone(record);
  }

  function update(collection, id, fields) {
    const records = requireCollection(collection);
    const index = records.findIndex((r) => r.id === id);
    if (index === -1) {
      return null;
    }
    const existing = records[index];
    records[index] = {
      ...existing,
      ...fields,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    save();
    return structuredClone(records[index]);
  }

  // Removes a record and clears any "collection/id" links that pointed at it,
  // so interviews and activities keep their notes but lose the dead link.
  function remove(collection, id) {
    const records = requireCollection(collection);
    const index = records.findIndex((r) => r.id === id);
    if (index === -1) {
      return false;
    }
    records.splice(index, 1);

    const deadLink = `${collection}/${id}`;
    for (const name of COLLECTIONS) {
      for (const record of data[name]) {
        if (record.relatedTo === deadLink) {
          record.relatedTo = '';
        }
      }
    }
    save();
    return true;
  }

  function getMeta(key) {
    return structuredClone(data.meta[key] ?? null);
  }

  function setMeta(key, value) {
    data.meta[key] = value;
    save();
  }

  return { filePath, snapshot, list, get, create, update, remove, getMeta, setMeta };
}
