import type { AttachmentRef } from './reports.types';

export const cleanAttachments = (files: Array<{ url: string; filename: string; originalName: string; mimeType: string }> = []): AttachmentRef[] => files.map(file => ({ url: file.url, filename: file.filename || file.originalName || 'attachment', mimeType: file.mimeType }));

/** Where Zite keeps files. The app uploads to the first two. Files added in Zite itself are on the third, and a request can reuse one. */
const UPLOAD_HOSTS = ['https://uploads.zite.com/', 'https://eu-uploads.zite.com/', 'https://files.zite.com/'];
export const isOurUpload = (url: string) => UPLOAD_HOSTS.some(host => url.startsWith(host));
export const NOT_OUR_UPLOAD = 'Files must be uploaded through this app.';
