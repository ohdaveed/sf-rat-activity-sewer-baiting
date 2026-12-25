import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { zite } from 'zitejs/start/plugin/vite';

/** Writes /sw.js with this build's own file list, so the app can open at /log with no signal. */
const offlineWorker = (): Plugin => ({
  name: 'offline-worker',
  applyToEnvironment: environment => environment.name === 'client',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const files = Object.keys(bundle).filter(file => !file.split('/').some(part => part.startsWith('.'))).map(file => `/${file}`).sort();
      const entry = Object.values(bundle).find(file => file.type === 'chunk' && file.isEntry);
      if (!entry) this.error('No client entry to cache for offline use.');
      const worker = readFileSync(new URL('./src/offline-worker.js', import.meta.url), 'utf8');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const VERSION = ${JSON.stringify(createHash('sha256').update(files.join()).digest('hex').slice(0, 12))};\nconst FILES = ${JSON.stringify(files)};\nconst ENTRY = ${JSON.stringify(`/${entry.fileName}`)};\n${worker}` });
    },
  },
});

export default defineConfig({ plugins: [zite(), offlineWorker()] });
