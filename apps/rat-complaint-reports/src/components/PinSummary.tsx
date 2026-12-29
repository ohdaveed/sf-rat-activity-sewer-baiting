import { pinParts, type ReviewSpot } from '../lib/activity-groups';
import { BackdatedPill } from './BackdatedPill';

/** One pin on a Review card: what was seen, then what to treat on its own line so it stands out. */
export function PinSummary({ spot }: { spot: ReviewSpot }) {
  const { seen, treat, photos } = pinParts(spot);
  return (
    <>
      <p>{spot.backdated && <><BackdatedPill />{' '}</>}{seen}</p>
      <p className="mt-0.5"><span className="font-semibold">{treat}</span>{photos && ` · ${photos}`}</p>
    </>
  );
}
