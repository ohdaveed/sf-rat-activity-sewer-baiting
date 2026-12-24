import { defineConfig, type Plugin } from 'vite';
import { zite } from 'zitejs/start/plugin/vite';

// For running an app on your own computer. From an app's folder:
//
//   npx vite dev --config ../../vite.local.config.ts
//
// Zite owns each app's vite.config.ts and drops edits to it, so this lives here.
// Zite, `vite build` and CI don't read this file.

// zitejs/start keeps some server code in modules the browser also loads. A build
// drops what the browser never calls. The dev server drops nothing, so the page
// fails on the server-only imports below and never becomes interactive. In the
// browser, and only there, these stand in for them.
// Seen with zitejs 0.10.47; after an upgrade, try plain `npx vite dev` first.
const STAND_INS: Record<string, string> = {
  '@tanstack/react-start/server': `
    export const setResponseStatus = () => {
      throw new Error('setResponseStatus is for the server (see vite.local.config.ts)');
    };`,
  // A browser has no request to read, so the store is always empty.
  'node:async_hooks': `
    export class AsyncLocalStorage {
      getStore() { return undefined; }
      run(_store, callback, ...args) { return callback(...args); }
    }`,
};
const PREFIX = '\0local-stand-in:';

const browserStandIns: Plugin = {
  name: 'local:browser-stand-ins',
  enforce: 'pre',
  applyToEnvironment: environment => environment.config.consumer === 'client',
  resolveId(id, importer) {
    // Only for packages: the same import in an app's own code is a real mistake.
    if (Object.hasOwn(STAND_INS, id) && /[\\/]node_modules[\\/]/.test(importer ?? '')) return PREFIX + id;
  },
  load(id) {
    if (id.startsWith(PREFIX)) return STAND_INS[id.slice(PREFIX.length)];
  },
};

export default defineConfig({ plugins: [browserStandIns, zite()] });
