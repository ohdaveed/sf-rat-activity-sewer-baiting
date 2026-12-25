import { createZiteRouter } from 'zitejs/start';
import { NeedsSignal } from './components/NeedsSignal';
import { isOfflineOrNetworkError } from './lib/offline-queue';
import { keepPageTrail } from './lib/page-trail';
import { routeTree } from './routeTree.gen';

export function getRouter() {
  const router = createZiteRouter({ routeTree, defaultPreload: 'intent' });
  const OtherError = router.options.defaultErrorComponent;
  // A page that couldn't load without signal says so, instead of "Something went wrong".
  router.options.defaultErrorComponent = props =>
    isOfflineOrNetworkError(props.error) ? <NeedsSignal /> : OtherError ? <OtherError {...props} /> : null;
  if (typeof window !== 'undefined') keepPageTrail(router.history);
  return router;
}
