import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { checkFileSize, readXlsxRows } from './xlsx-reader';

/** An .xlsx compressed the way Excel does it. The first sheet is enough; `parts` adds other files. */
function workbook(sheet: string, parts: Record<string, string> = {}): ArrayBuffer {
  const files = Object.entries({ 'xl/worksheets/sheet1.xml': sheet, ...parts });
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [path, text] of files) {
    const name = Buffer.from(path);
    const data = deflateRawSync(Buffer.from(text));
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
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, ...centrals, end])).buffer;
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

describe('dates and numbers in a spreadsheet', () => {
  const styles = (code: string) => `<styleSheet><numFmts><numFmt numFmtId="164" formatCode="${code}"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>`;
  const cell = (value: number, style: number) => sheet(`<row><c r="A1" s="${style}"><v>${value}</v></c></row>`);
  const read = async (code: string, value: number) => (await readXlsxRows(workbook(cell(value, 1), { 'xl/styles.xml': styles(code) })))[0]?.[0];

  it('reads dates shown the long way', async () => {
    for (const code of ['[$-F800]dddd\\,\\ mmmm\\ dd\\,\\ yyyy', '[$-409]mmmm d, yyyy;@', 'm/d/yy']) assert.equal(await read(code, 46_380), '2026-12-24');
  });
  it('keeps numbers as numbers when only the color or the words have those letters', async () => {
    for (const code of ['#,##0;[Red]-#,##0', '[Red]0', '0 &quot;days&quot;', '0\\d', '[$USD] 0.00', '_($* #,##0_);_(@_)', 'General']) assert.equal(await read(code, 46_380), '46380');
  });
  it('reads files that count days from 1904, as older Macs saved them', async () => {
    const file = (flag: string) => workbook(cell(44_918, 2), { 'xl/styles.xml': styles('0'), 'xl/workbook.xml': `<workbook><workbookPr${flag}/></workbook>` });
    for (const flag of [' date1904="1"', ' date1904="true"']) assert.deepEqual(await readXlsxRows(file(flag)), [['2026-12-24']]);
    assert.deepEqual(await readXlsxRows(workbook(cell(0.5, 2), { 'xl/styles.xml': styles('0'), 'xl/workbook.xml': '<workbook><workbookPr date1904="1"/></workbook>' })), [['0.5']]);
    for (const flag of ['', ' date1904="0"', ' date1904="false"']) assert.deepEqual(await readXlsxRows(file(flag)), [['2022-12-23']]);
  });
});
