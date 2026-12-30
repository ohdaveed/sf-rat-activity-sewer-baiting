import assert from 'node:assert/strict';
import { it } from 'node:test';
import { idText } from './structure-ids';

it('names each manhole number, and leaves out a missing one', () => {
  assert.equal(idText({ structureId: '100001', pucId: 'N-10001' }), 'Node ID 100001 · PUC ID N-10001');
  assert.equal(idText({ structureId: '', pucId: ' N-10001 ' }), 'PUC ID N-10001');
  assert.equal(idText({ structureId: '100001' }), 'Node ID 100001');
  assert.equal(idText({ structureId: null, pucId: null }), '');
});
