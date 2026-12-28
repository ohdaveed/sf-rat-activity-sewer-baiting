import { zite } from './db.server';
import { ZiteError } from 'zitejs/start';
import { buildMapLinkUrl, MAP_LINK_LABEL, signMapLink } from './pestec-link.server';
import { PESTEC_FORM_URL } from './reports.server';

// The one link Pestec opens the shared activity map with. The Pestec app checks it in activity-map.server.ts.

/** `ready` is false while the signing secret isn't set. `url` is '' while the link is off. */
export type MapLink = { ready: boolean; url: string };

const linkSecret = () => {
  const secret = process.env.ZITE_PESTEC_LINK_SECRET;
  return secret && secret.length >= 32 ? secret : null;
};

/** Normally one row. Two supervisors making the first link at once can leave two, so every change is made to all of them. */
async function savedLinks() {
  const { records } = await zite.pestecOptions.findAll({ filters: { label: MAP_LINK_LABEL }, limit: 50 });
  return records.filter(record => record.list !== 'Bait product');
}

const latest = (rows: Awaited<ReturnType<typeof savedLinks>>) => Math.max(0, ...rows.map(row => Number(row.sortOrder ?? 0)));

const linkFor = async (secret: string, version: number): Promise<MapLink> => ({ ready: true, url: buildMapLinkUrl(PESTEC_FORM_URL, { v: version, sig: await signMapLink(secret, version) }) });

export async function loadMapLink(): Promise<MapLink> {
  const secret = linkSecret();
  if (!secret) return { ready: false, url: '' };
  const rows = await savedLinks();
  const version = latest(rows);
  return rows.some(row => row.active && Number(row.sortOrder) === version) ? linkFor(secret, version) : { ready: true, url: '' };
}

/** Makes the first link, replaces the current one, or turns the map back on. Every older link stays dead. */
export async function renewMapLink(): Promise<MapLink> {
  const secret = linkSecret();
  if (!secret) throw new ZiteError('BAD_REQUEST', 'The secret ZITE_PESTEC_LINK_SECRET isn’t set in Zite, so the link can’t be made.');
  const rows = await savedLinks();
  const record = { active: true, sortOrder: latest(rows) + 1 };
  if (rows.length) await Promise.all(rows.map(row => zite.pestecOptions.update({ id: row.id, record })));
  else await zite.pestecOptions.create({ record: { label: MAP_LINK_LABEL, ...record } });
  return linkFor(secret, record.sortOrder);
}

export async function turnOffMapLink(): Promise<MapLink> {
  await Promise.all((await savedLinks()).map(row => zite.pestecOptions.update({ id: row.id, record: { active: false } })));
  return { ready: linkSecret() !== null, url: '' };
}
