import type { EmailPhoto } from './email-layout';

/** Where the apps keep uploaded files. A picture from anywhere else is never put in an email. */
const OUR_UPLOAD = /^https:\/\/(uploads|eu-uploads|files)\.zite\.com\//;
/** The kinds of picture every mail app can draw. An iPhone HEIC photo is not one, so it is attached only. */
const DRAWABLE_TYPE = /^image\/(jpeg|png|gif|webp)$/i;
const DRAWABLE_NAME = /\.(jpe?g|png|gif|webp)$/i;
/** The most small pictures in one email. Every file is attached as well, so none is lost. */
export const MAX_EMAIL_PHOTOS = 6;

export type UploadedFile = { url?: string | null; filename?: string | null; originalName?: string | null; mimeType?: string | null };

/** The uploaded files an email can show as small pictures: kept by us, and a kind of picture mail apps draw. */
export function emailPhotos(files: ReadonlyArray<UploadedFile>): EmailPhoto[] {
  const drawable = (file: UploadedFile) => (file.mimeType
    ? DRAWABLE_TYPE.test(file.mimeType)
    : [file.filename, file.originalName, (file.url ?? '').split(/[?#]/)[0]].some(name => DRAWABLE_NAME.test(name ?? '')));
  return files.filter(file => OUR_UPLOAD.test(file.url ?? '') && drawable(file)).slice(0, MAX_EMAIL_PHOTOS).map(file => ({ url: file.url! }));
}
