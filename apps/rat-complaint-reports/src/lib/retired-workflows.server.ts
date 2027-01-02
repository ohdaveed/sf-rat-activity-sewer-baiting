import { ZiteError } from 'zitejs/start';

/** Keeps retired Pestec actions from being invoked through an old client or bookmarked API call. */
export function refuseRetiredPestecAction(): never {
  throw new ZiteError('FORBIDDEN', 'Pestec baiting requests and treatment notices are no longer sent from this staff tracker.');
}
