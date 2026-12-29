/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PESTEC_APP_ID, STAFF_APP_ID } from '@project/components/lib/app-ids';
import { isHalfChanged, STAGING_APP_IDS } from '@project/components/lib/staging-app-ids';
import { APP_ID, APP_URL, PESTEC_APP_URL } from './app-id';

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
/** The one file on GitHub that spells the ids out. */
const IDS_FILE = 'packages/components/lib/staging-app-ids.ts';
/** Old code with no live app. */
const OLD_APP = 'apps/sf-rat-activity-survey';

const sourceFiles = ['apps', 'automations', 'packages'].flatMap(folder => readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.(tsx?|m?js|css|html)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name))
  .map(entry => relative(ROOT, join(entry.parentPath, entry.name)))
  .filter(path => !path.startsWith(OLD_APP) && !/(^|\/)(node_modules|dist|\.zite|\.wrangler)\//.test(path)));

describe('app addresses', () => {
  it('come from the two app ids', () => {
    expect(APP_ID).toBe(STAFF_APP_ID);
    expect(APP_URL).toBe(`https://${STAFF_APP_ID}.zite.so`);
    expect(PESTEC_APP_URL).toBe(`https://${PESTEC_APP_ID}.zite.so`);
    expect(STAFF_APP_ID).not.toBe(PESTEC_APP_ID);
  });

  it('are caught when only one id was changed for a new workspace', () => {
    const { staff, pestec } = STAGING_APP_IDS;
    expect(isHalfChanged(staff, pestec)).toBe(false);
    expect(isHalfChanged('livestaff1', 'livepestec')).toBe(false);
    expect(isHalfChanged('livestaff1', pestec)).toBe(true);
    expect(isHalfChanged(staff, 'livepestec')).toBe(true);
  });

  // An id written anywhere else would point the live apps at staging, or the other way round.
  it('are written in no other file', () => {
    expect(sourceFiles).toContain(IDS_FILE);
    expect(sourceFiles.length).toBeGreaterThan(200);
    const strays = sourceFiles.filter(path => {
      const text = path === IDS_FILE ? '' : readFileSync(join(ROOT, path), 'utf8');
      return text.includes(STAFF_APP_ID) || text.includes(PESTEC_APP_ID);
    });
    expect(strays).toEqual([]);
  });
});
