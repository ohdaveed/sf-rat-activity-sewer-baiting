import type { MouseEvent } from 'react';
import { captureDeviceGps } from './device-gps';

const WAIT_MS = 4000;

/**
 * Click handler for a Google Maps directions link, so the route starts where the person is. Phones follow the plain
 * link: Google Maps starts from the live location by itself. On a computer it can leave the start blank, so it's filled in here.
 */
export function directionsFromHere(event: MouseEvent<HTMLAnchorElement>) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || !navigator.geolocation || window.matchMedia('(pointer: coarse)').matches) return;
  const { href } = event.currentTarget;
  // Opened before asking for the location, or the browser would block it as a pop-up.
  const tab = window.open('', '_blank');
  if (!tab) return;
  event.preventDefault();
  tab.opener = null;
  tab.document.title = 'Getting directions…';
  // An unanswered permission question never times out, so stop waiting after a moment and go without a start.
  const giveUp = new Promise<never>((_, reject) => { setTimeout(reject, WAIT_MS); });
  void Promise.race([captureDeviceGps({ timeout: WAIT_MS, maximumAge: 60_000 }), giveUp])
    .then(({ latitude, longitude }) => `${href}&origin=${latitude},${longitude}`, () => href)
    .then(url => tab.location.replace(url));
}
