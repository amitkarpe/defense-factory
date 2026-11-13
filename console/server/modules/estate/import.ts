import { splitCsv } from '../../../../app/src/core/advisory.ts';
import type { Resource, Mapping } from '../../../contract/estate.ts';
import { TYPES } from './seed.ts';

export function parseImport(csv: unknown) {
  if (typeof csv !== 'string' || Buffer.byteLength(csv) > 1024 * 1024)
    throw new Error('Use a CSV under 1 MB');
  let state: 'start' | 'quoted' | 'end' | 'plain' = 'start';
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (state === 'quoted') {
      if (c === '"') {
        if (csv[i + 1] === '"') i++;
        else state = 'end';
      }
      continue;
    }
    if (c === ',' || c === '\r' || c === '\n') {
      state = 'start';
      continue;
    }
    if (c === '"') {
      if (state !== 'start') throw new Error('Malformed CSV quote');
      state = 'quoted';
      continue;
    }
    if (state === 'end' && !/\s/.test(c)) throw new Error('Malformed CSV cell');
    if (state === 'start' && c !== '\uFEFF') state = 'plain';
  }
  if (state === 'quoted') throw new Error('Unclosed CSV quote');
  const rows = splitCsv(csv.replace(/^\uFEFF/, ''));
  if (
    rows.length < 2 ||
    rows.length > 10001 ||
    rows.some((r) => r.length > 40 || r.some((c) => c.length > 1000))
  )
    throw new Error('Use 1–10,000 rows and at most 40 columns');
  const columns = rows.shift()!.map((c) => c.trim());
  if (columns.some((c) => !c || c.length > 80) || new Set(columns).size !== columns.length)
    throw new Error('Use unique column headings');
  const names = columns.map((c) => c.toLowerCase().replace(/[ _-]/g, ''));
  const guess = (aliases: string[]) => names.findIndex((c) => aliases.includes(c));
  return {
    columns,
    rows,
    mapping: {
      account: guess(['account', 'accountname']),
      type: guess(['type', 'resourcetype', 'service']),
      name: guess(['name', 'resourcename', 'bucketname']),
    },
  };
}
export function compareImport(estate: readonly Resource[], csv: unknown, mapping: unknown) {
  const parsed = parseImport(csv);
  if (!mapping || typeof mapping !== 'object') throw new Error('Confirm the column mapping');
  const m = mapping as Mapping;
  const indexes = [m.account, m.type, m.name];
  if (
    indexes.some((i) => !Number.isInteger(i) || i < 0 || i >= parsed.columns.length) ||
    new Set(indexes).size !== 3
  )
    throw new Error('Map three separate columns');
  const imported = new Map<string, { account: string; type: string; name: string }>();
  const key = (r: { account: string; type: string; name: string }) =>
    JSON.stringify([r.account, r.type, r.name]);
  for (const row of parsed.rows) {
    if (row.length !== parsed.columns.length) throw new Error('A CSV row has a different column count');
    const r = {
      account: row[m.account].trim(),
      type: row[m.type].trim().toUpperCase(),
      name: row[m.name].trim(),
    };
    if (
      !Object.hasOwn(TYPES, r.type) ||
      !r.account ||
      !r.name ||
      [r.account, r.name].some((v) => v.length > 160 || /\b\d{12}\b|arn:|[\x00-\x1f]/i.test(v))
    )
      throw new Error('Use account aliases, resource names and a supported resource type');
    imported.set(key(r), r);
  }

  const existing = new Map(estate.map((r) => [key(r), r]));
  const scopes = new Set([...imported.values()].map((r) => JSON.stringify([r.account, r.type])));
  let known = 0,
    fresh = 0;
  const proposals: Resource[] = [];
  for (const [k, r] of imported) {
    const found = existing.get(k);
    if (found) {
      known++;
      if (found.finding === 'Needs fix') proposals.push(found);
    } else fresh++;
  }
  const gone = estate.filter(
    (r) => scopes.has(JSON.stringify([r.account, r.type])) && !imported.has(key(r)),
  ).length;
  return {
    mode: 'MOCK',
    known,
    new: fresh,
    gone,
    duplicates: parsed.rows.length - imported.size,
    proposals,
    scope: 'Gone means absent from this CSV within its account/type groups. Nothing is deleted.',
  };
}
