import { expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, zipFiles } from './zip';

it('matches the standard CRC-32 check value', () => {
  expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
});

it('writes a ZIP that another program can open', () => {
  const folder = mkdtempSync(join(tmpdir(), 'zip-'));
  try {
    const files = [{ name: '01-a.webp', bytes: Uint8Array.from({ length: 70000 }, (_, i) => i % 251) }, { name: '02-b.webp', bytes: new Uint8Array() }];
    writeFileSync(join(folder, 'a.zip'), zipFiles(files));
    const script = 'import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nz.extractall(sys.argv[2])\nprint(",".join(z.namelist()))';
    const run = spawnSync('python3', ['-c', script, join(folder, 'a.zip'), folder]);
    expect(run.stderr.toString()).toBe('');
    expect(run.stdout.toString().trim()).toBe('01-a.webp,02-b.webp');
    for (const { name, bytes } of files) expect(new Uint8Array(readFileSync(join(folder, name)))).toEqual(bytes);
  } finally { rmSync(folder, { recursive: true }); }
});
