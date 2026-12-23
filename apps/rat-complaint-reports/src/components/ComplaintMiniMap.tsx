import { useEffect, useRef, useState } from 'react';
import { Loader } from '@googlemaps/js-api-loader';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { directionsFromHere } from '../lib/directions-from-here';
import { MAP_COLORS, PIN_SVG_PATHS, activityLevelColor, complaintDirectionsUrl, googleMapsUrl } from '../lib/map-pins';
import { complaintNeedsPin } from '../lib/case-file-logic';
import type { ActivityView, ComplaintSummary } from '../lib/reports.types';

const SF_CENTER = { lat: 37.7749, lng: -122.4194 };

function isFiniteCoord(lat: number | null, lng: number | null): lat is number {
  return lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
}

export function ComplaintMiniMap({
  complaint,
  activityAreas,
  canEdit,
  onPlacePin,
}: {
  complaint: ComplaintSummary;
  activityAreas: ActivityView[];
  canEdit: boolean;
  onPlacePin: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;

  const hasComplaintPin = isFiniteCoord(complaint.latitude, complaint.longitude);
  const pinnedAreas = activityAreas.filter(area => isFiniteCoord(area.latitude, area.longitude));
  const totalPins = (hasComplaintPin ? 1 : 0) + pinnedAreas.length;
  const needsPin = complaintNeedsPin(complaint);

  const mapsUrl = hasComplaintPin
    ? `https://www.google.com/maps/search/?api=1&query=${complaint.latitude},${complaint.longitude}`
    : complaint.address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${complaint.address}, San Francisco, CA ${complaint.zipCode}`.trim())}`
      : '';

  useEffect(() => {
    if (!totalPins || !apiKey || !containerRef.current) return;
    let mounted = true;
    setError('');
    const loader = new Loader({ apiKey, version: 'weekly' });
    const markers: google.maps.Marker[] = [];
    const openInGoogleMaps = (url: string) => window.open(url, '_blank', 'noopener');

    loader
      .importLibrary('maps')
      .then(({ Map }) => {
        if (!mounted || !containerRef.current) return;
        const firstPoint = hasComplaintPin
          ? { lat: complaint.latitude!, lng: complaint.longitude! }
          : { lat: pinnedAreas[0]!.latitude!, lng: pinnedAreas[0]!.longitude! };

        const map = new Map(containerRef.current, {
          center: firstPoint ?? SF_CENTER,
          zoom: 16,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          clickableIcons: false,
          gestureHandling: 'cooperative',
        });

        // A tap opens Google Maps: on a pin, that pin; anywhere else, the complaint.
        map.addListener('click', () => openInGoogleMaps(mapsUrl || googleMapsUrl(firstPoint.lat, firstPoint.lng)));
        const bounds = new google.maps.LatLngBounds();

        if (hasComplaintPin) {
          const pos = { lat: complaint.latitude!, lng: complaint.longitude! };
          bounds.extend(pos);
          const shape = PIN_SVG_PATHS.complaints;
          markers.push(
            new google.maps.Marker({
              map,
              position: pos,
              title: `Complaint ${complaint.complaintId}: ${complaint.address}`,
              zIndex: 30,
              icon: {
                path: shape.mapPath,
                fillColor: MAP_COLORS.complaint,
                fillOpacity: 0.96,
                strokeColor: MAP_COLORS.stroke,
                strokeWeight: 2,
                scale: 1.15,
                anchor: new google.maps.Point(shape.anchor[0], shape.anchor[1]),
              },
            }),
          );
        }

        for (const area of pinnedAreas) {
          const pos = { lat: area.latitude!, lng: area.longitude! };
          bounds.extend(pos);
          const shape = PIN_SVG_PATHS.areas;
          markers.push(
            new google.maps.Marker({
              map,
              position: pos,
              title: `Activity (${area.activityLevel || 'Unrated'}): ${area.location}`,
              zIndex: 20,
              icon: {
                path: shape.mapPath,
                fillColor: activityLevelColor(area.activityLevel),
                fillOpacity: 0.95,
                strokeColor: MAP_COLORS.stroke,
                strokeWeight: 2,
                scale: 1,
                anchor: new google.maps.Point(shape.anchor[0], shape.anchor[1]),
              },
            }),
          );
        }

        for (const marker of markers) {
          marker.addListener('click', () => {
            const at = marker.getPosition();
            if (at) openInGoogleMaps(googleMapsUrl(at.lat(), at.lng()));
          });
        }

        if (totalPins > 1) {
          map.fitBounds(bounds, 36);
          google.maps.event.addListenerOnce(map, 'bounds_changed', () => {
            if ((map.getZoom() ?? 16) > 17) map.setZoom(17);
          });
        }
      })
      .catch(() => {
        if (mounted) setError('Map preview unavailable right now.');
      });

    return () => {
      mounted = false;
      markers.forEach(m => m.setMap(null));
    };
  }, [apiKey, hasComplaintPin, complaint.latitude, complaint.longitude, complaint.complaintId, complaint.address, pinnedAreas, totalPins, mapsUrl]);

  return (
    <div className="rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
          Location map
        </h2>
        <span className="text-xs text-muted-foreground">
          {hasComplaintPin ? '1 complaint' : 'No complaint pin'}
          {pinnedAreas.length > 0 ? ` · ${pinnedAreas.length} area${pinnedAreas.length === 1 ? '' : 's'}` : ''}
        </span>
      </div>

      {totalPins > 0 && apiKey && !error ? (
        <div
          ref={containerRef}
          className="mt-3 h-52 w-full overflow-hidden rounded-xl border bg-muted/40"
          aria-label="Complaint and activity map. Tap to open in Google Maps."
        />
      ) : (
        <div className="mt-3 rounded-xl border border-dashed bg-muted/30 p-4 text-center text-xs text-muted-foreground">
          {error || (needsPin ? 'This complaint does not have a saved map pin yet.' : 'Google Maps preview is not configured.')}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true">
            <path d={PIN_SVG_PATHS.complaints.legendPath} fill={MAP_COLORS.complaint} />
          </svg>
          Complaint
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true">
            <path d={PIN_SVG_PATHS.areas.legendPath} fill={MAP_COLORS.moderate} />
          </svg>
          Activity
        </span>
      </div>

      <div className="mt-3 grid gap-2">
        {mapsUrl && (
          <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-9">
            <a href={mapsUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Open in Google Maps
            </a>
          </Button>
        )}
        {mapsUrl && (
          <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-9">
            <a href={complaintDirectionsUrl(complaint)} onClick={directionsFromHere} target="_blank" rel="noreferrer">
              <Navigation className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Get directions
            </a>
          </Button>
        )}
        {needsPin && canEdit && (
          <Button type="button" size="sm" className="min-h-11 sm:min-h-9" onClick={onPlacePin}>
            <MapPin className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Place pin
          </Button>
        )}
      </div>
    </div>
  );
}
