import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { zite } from 'zitejs/start/plugin/vite';

/**
 * Lets the app open at /log with no signal. To turn it off, set this to false and publish: phones then remove
 * what they stored. Don't delete the plugin instead, because a missing /sw.js leaves the old worker running.
 */
const OPEN_OFFLINE = true;

/** Writes /sw.js with this build's own file list. */
const offlineWorker = (): Plugin => ({
  name: 'offline-worker',
  applyToEnvironment: environment => environment.name === 'client',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const read = (file: string) => readFileSync(new URL(`./src/${file}`, import.meta.url), 'utf8');
      if (!OPEN_OFFLINE) return void this.emitFile({ type: 'asset', fileName: 'sw.js', source: read('offline-worker-off.js') });
      const files = Object.keys(bundle).filter(file => !file.split('/').some(part => part.startsWith('.'))).map(file => `/${file}`).sort();
      const entry = Object.values(bundle).find(file => file.type === 'chunk' && file.isEntry);
      if (!entry) this.error('No client entry to store for offline use.');
      const worker = read('offline-worker.js');
      const version = createHash('sha256').update(files.join() + worker).digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const VERSION = ${JSON.stringify(version)};\nconst FILES = ${JSON.stringify(files)};\nconst ENTRY = ${JSON.stringify(`/${entry.fileName}`)};\n${worker}` });
    },
  },
});

export default defineConfig({ define: { __OPEN_OFFLINE__: OPEN_OFFLINE }, plugins: [zite(), offlineWorker()] });
