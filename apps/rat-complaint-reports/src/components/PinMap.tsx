import { useEffect, useRef, useState } from 'react';
import { Loader } from '@googlemaps/js-api-loader';
import { cn } from '@project/components/lib/utils';

/** Coordinates that can be shown on a map. A blank pair and 0, 0 are not a pin. */
export const hasMapPin = (latitude: number | null | undefined, longitude: number | null | undefined): boolean =>
  typeof latitude === 'number' && typeof longitude === 'number' && Number.isFinite(latitude) && Number.isFinite(longitude) && !(latitude === 0 && longitude === 0);

/**
 * A small map of the area around one pin. Used on a baiting request and on a location's page.
 * Pass `label` to name the map for a screen reader; the pin then carries the same name.
 */
export function PinMap({ latitude, longitude, label, className }: { latitude: number; longitude: number; label?: string; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;

  useEffect(() => {
    if (!apiKey || !containerRef.current) {
      setError('Map preview unavailable.');
      return;
    }
    let mounted = true;
    setError('');
    const loader = new Loader({ apiKey, version: 'weekly' });
    loader
      .importLibrary('maps')
      .then(({ Map }) => {
        if (!mounted || !containerRef.current) return;
        const pos = { lat: latitude, lng: longitude };
        const instance = new Map(containerRef.current, {
          center: pos,
          zoom: 16,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        new google.maps.Marker({ map: instance, position: pos, title: label });
      })
      .catch(() => {
        if (mounted) setError('Could not load map preview.');
      });
    return () => {
      mounted = false;
    };
  }, [apiKey, latitude, longitude, label]);

  return (
    <div className={cn('relative h-48 overflow-hidden rounded-lg border bg-muted', className)} {...(label ? { role: 'group', 'aria-label': label } : {})}>
      <div ref={containerRef} className="h-full w-full" />
      {error && <p className="absolute inset-0 grid place-items-center p-3 text-center text-xs text-muted-foreground">{error}</p>}
    </div>
  );
}
