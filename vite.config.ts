import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/**
 * Generates a production service worker from the emitted shell files.
 * @returns A Vite plugin that writes the worker after the bundle.
 */
function offlineShell(): Plugin {
  return {
    name: 'sifu-offline-shell',
    apply: 'build',
    writeBundle: {
      order: 'post',
      async handler({ dir }, bundle) {
        if (!dir) {
          throw new Error('The offline shell requires a build output directory.');
        }

        const assets = [
          ...Object.keys(bundle).filter((name) => !name.endsWith('.map')),
          'manifest.webmanifest',
          'font-awesome-free-license.txt',
          'sifu-192.png',
          'sifu-512.png',
        ].sort();
        const worker = await readFile(new URL('./src/ui/service-worker.js', import.meta.url), 'utf8');
        const revision = createHash('sha256').update(worker);
        for (const name of assets) {
          revision.update(JSON.stringify(name));
          revision.update(await readFile(join(dir, name)));
        }

        const config = { assets, revision: revision.digest('hex') };
        await writeFile(join(dir, 'sw.js'), `const shell = ${JSON.stringify(config)};\n${worker}`);
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineShell()],
  server: { port: 5177, strictPort: true },
});
