import exifr from 'exifr';

export type ExifValue = string | number | boolean | null | ExifValue[] | { [key: string]: ExifValue };
export type PhotoExif = Record<string, ExifValue>;
export type PhotoExifRecord = { photoUrl: string; filename: string; metadata: Record<string, unknown> };
export type PhotoExifPoint = { latitude: number; longitude: number };

const finiteNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;

/** GPS coordinates normalized by exifr. Invalid or incomplete locations are ignored. */
export function photoExifPoint(metadata: PhotoExif): PhotoExifPoint | null {
  const latitude = finiteNumber(metadata.latitude ?? metadata.GPSLatitude);
  const longitude = finiteNumber(metadata.longitude ?? metadata.GPSLongitude);
  return latitude !== null && longitude !== null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
    ? { latitude, longitude }
    : null;
}

/** EXIF dates are local camera times; return the local form values used by Log Activity. */
export function photoExifDateTime(metadata: PhotoExif): string | null {
  const raw = metadata.DateTimeOriginal ?? metadata.CreateDate ?? metadata.DateTimeDigitized ?? metadata.ModifyDate;
  if (typeof raw !== 'string' && !(raw instanceof Date)) return null;
  let date: Date;
  const match = typeof raw === 'string' && /^(\d{4})[:/-](\d{2})[:/-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(raw.trim());
  if (match) {
    const [year, month, day, hour, minute, second] = match.slice(1).map(part => Number(part ?? 0));
    date = new Date(year, month - 1, day, hour, minute, second);
    // Date turns February 30 into March 2. A day that isn't on the calendar is no date.
    if (date.getMonth() !== month - 1 || date.getDate() !== day || hour > 23 || minute > 59) return null;
  } else {
    date = raw instanceof Date ? raw : new Date(raw);
  }
  // A camera whose clock was never set writes 0000:00:00, which exifr reads as a day in 1899.
  if (Number.isNaN(date.getTime()) || date.getFullYear() < 2000) return null;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const asBase64 = (bytes: Uint8Array) => {
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
};

function jsonValue(value: unknown, seen: WeakSet<object>): ExifValue | undefined {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') return String(value);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  if (value instanceof Uint8Array) return { encoding: 'base64', value: asBase64(value) };
  if (value instanceof ArrayBuffer) return { encoding: 'base64', value: asBase64(new Uint8Array(value)) };
  if (Array.isArray(value)) return value.flatMap(item => {
    const next = jsonValue(item, seen);
    return next === undefined ? [] : [next];
  });
  if (typeof value !== 'object') return undefined;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  const entries = Object.entries(value).flatMap(([key, item]) => {
    const next = jsonValue(item, seen);
    return next === undefined ? [] : [[key, next] as const];
  });
  seen.delete(value);
  return Object.fromEntries(entries);
}

/** Converts parsed EXIF values into safe JSON data while preserving binary MakerNote/comment values. */
export function normalizeExif(value: unknown): PhotoExif {
  const safe = jsonValue(value, new WeakSet());
  return safe && typeof safe === 'object' && !Array.isArray(safe) ? safe as PhotoExif : {};
}

/** Reads embedded image metadata locally in the browser; it does not send the image to a third party. */
export async function readPhotoExif(file: Blob): Promise<PhotoExif> {
  const tags = await exifr.parse(file, {
    tiff: true,
    ifd1: {},
    exif: true,
    gps: true,
    interop: true,
    makerNote: true,
    userComment: true,
    xmp: true,
    icc: true,
    iptc: true,
    jfif: true,
    ihdr: true,
    mergeOutput: true,
    sanitize: true,
  });
  return normalizeExif(tags);
}
