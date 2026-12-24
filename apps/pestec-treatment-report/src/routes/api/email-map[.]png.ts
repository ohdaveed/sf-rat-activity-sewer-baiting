import { createFileRoute } from '@tanstack/react-router';
import { anyone } from 'zitejs/start';
import { serveEmailMap } from '../../lib/email-map-route.server';

export const Route = createFileRoute('/api/email-map.png')({
  staticData: { description: 'Draws the small map picture in notice emails, for a signed pin in San Francisco' },
  server: {
    middleware: [anyone],
    handlers: {
      GET: ({ request }) => serveEmailMap(request),
    },
  },
});
