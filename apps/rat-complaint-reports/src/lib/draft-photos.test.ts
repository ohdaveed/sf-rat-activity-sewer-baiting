import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sortDraftPhotos, type DraftPhoto } from './draft-photos';
import { createQueuedPhotoFile } from './offline-queue';

const photo = (name: string, pinId: string, addedAt: number, draftKey = 'activity-draft:a'): DraftPhoto => {
  const file = createQueuedPhotoFile(new Blob([name]), `${name}.jpg`);
  return { id: file.id, draftKey, pinId, addedAt, file };
};

describe('sortDraftPhotos', () => {
  it('puts each photo back on its pin, in the order it was added', () => {
    const second = photo('second', 'pin-1', 2);
    const first = photo('first', 'pin-1', 1);
    const other = photo('other', 'pin-2', 3);
    const { files, orphanIds } = sortDraftPhotos([second, other, first], 'activity-draft:a', ['pin-1', 'pin-2']);
    assert.deepEqual(files, { 'pin-1': [first.file, second.file], 'pin-2': [other.file] });
    assert.deepEqual(orphanIds, []);
  });

  it('marks photos whose pin was sent or removed for deletion', () => {
    const gone = photo('gone', 'pin-9', 1);
    assert.deepEqual(sortDraftPhotos([gone], 'activity-draft:a', ['pin-1']), { files: {}, orphanIds: [gone.id] });
  });

  it('leaves photos from another complaint’s draft alone', () => {
    const elsewhere = photo('elsewhere', 'pin-9', 1, 'activity-draft:b');
    assert.deepEqual(sortDraftPhotos([elsewhere], 'activity-draft:a', []), { files: {}, orphanIds: [] });
  });
});
