import { signedInFn } from 'zitejs/start';
import { loadActivityMapData } from './activity-map.server';

export const getActivityMapData = signedInFn({
  method: 'GET',
  description: 'San Francisco Activity Map: non-archived complaints, activity areas, baiting requests, and staff list (no complainant PII)',
}).handler(async () => loadActivityMapData());
