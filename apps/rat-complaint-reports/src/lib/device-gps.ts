import { useCallback, useState } from 'react';

export type DeviceGpsCoords = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
};

export type DeviceGpsOptions = {
  enableHighAccuracy?: boolean;
  timeout?: number;
  maximumAge?: number;
};

const DEFAULT_GPS_OPTIONS: Required<DeviceGpsOptions> = {
  enableHighAccuracy: true,
  timeout: 15_000,
  maximumAge: 30_000,
};

/** Formats latitude and longitude for compact field display. */
export function formatGpsCoords(latitude?: number | null, longitude?: number | null): string {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return '';
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';
  return `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
}

/** Captures the device's current GPS position, working even without cell or map-tile connectivity. */
export function captureDeviceGps(options?: DeviceGpsOptions): Promise<DeviceGpsCoords> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator) || !navigator.geolocation) {
      reject(new Error('This device cannot share its GPS location. Enter the address or drop the pin on the map.'));
      return;
    }

    const merged = { ...DEFAULT_GPS_OPTIONS, ...options };
    navigator.geolocation.getCurrentPosition(
      position => {
        resolve({
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6)),
          accuracy: Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : null,
        });
      },
      error => {
        if (error.code === error.PERMISSION_DENIED) {
          reject(new Error('Location permission is blocked. Allow location access in browser settings, or enter the location manually.'));
          return;
        }
        if (error.code === error.TIMEOUT) {
          reject(new Error('GPS timed out. Move to an open area and try again, or enter the location manually.'));
          return;
        }
        reject(new Error('Could not read GPS location. Try again or enter the location manually.'));
      },
      merged,
    );
  });
}

/** React hook for grabbing phone GPS coordinates in field forms. */
export function useCurrentGps(options?: DeviceGpsOptions) {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coords, setCoords] = useState<DeviceGpsCoords | null>(null);

  const capture = useCallback(async (): Promise<DeviceGpsCoords> => {
    setLocating(true);
    setError(null);
    try {
      const next = await captureDeviceGps(options);
      setCoords(next);
      return next;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not read GPS location.';
      setError(message);
      throw caught;
    } finally {
      setLocating(false);
    }
  }, [options?.enableHighAccuracy, options?.maximumAge, options?.timeout]);

  return { locating, error, coords, capture };
}
