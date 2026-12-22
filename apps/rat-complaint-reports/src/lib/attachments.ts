import type { AttachmentRef } from './reports.types';

export const cleanAttachments = (files: Array<{ url: string; filename: string; originalName: string; mimeType: string }> = []): AttachmentRef[] => files.map(file => ({ url: file.url, filename: file.filename || file.originalName || 'attachment', mimeType: file.mimeType }));
