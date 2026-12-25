import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { checkFileSize, readXlsxRows } from './xlsx-reader';

/** An .xlsx holding only the first sheet, compressed the way Excel does it. */
function workbook(sheet: string): ArrayBuffer {
  const name = Buffer.from('xl/worksheets/sheet1.xml');
  const data = deflateRawSync(Buffer.from(sheet));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(30 + name.length + data.length, 16);
  return new Uint8Array(Buffer.concat([local, name, data, central, name, end])).buffer;
}
const sheet = (rows: string) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;

describe('spreadsheets that would freeze the page', () => {
  it('ignores empty formatted cells far to the right, and keeps gaps between real ones', async () => {
    const rows = await readXlsxRows(workbook(sheet('<row r="1"><c r="A1"><v>1</v></c><c r="C1"><v>3</v></c><c r="XFD1" s="1"/></row><row r="2"><c r="XFD2" s="1"/></row>')));
    assert.deepEqual(rows, [['1', '', '3'], []]);
  });

  it('places cells that have no reference after the one before them, empty or not', async () => {
    assert.deepEqual(await readXlsxRows(workbook(sheet('<row><c s="0"><v>1</v></c><c s="1"/><c s="0"><v>3</v></c></row>'))), [['1', '', '3']]);
  });

  it('refuses real data far to the right instead of dropping it', async () => {
    await assert.rejects(readXlsxRows(workbook(sheet('<row r="1"><c r="XFD1"><v>9</v></c></row>'))), /data past column 500/);
  });

  it('stops unpacking a small file that grows past the limit', async () => {
    const bomb = workbook(' '.repeat(70 * 1024 * 1024));
    assert.ok(bomb.byteLength < 200_000);
    await assert.rejects(readXlsxRows(bomb), /too big to open here/);
  });

  it('refuses too many filled rows, and files over 10 MB', async () => {
    await assert.rejects(readXlsxRows(workbook(sheet('<row><c s="0"><v>1</v></c></row>'.repeat(20_001)))), /too big to open here/);
    assert.throws(() => checkFileSize(11 * 1024 * 1024), /over 10 MB/);
    assert.doesNotThrow(() => checkFileSize(10 * 1024 * 1024));
  });
});
