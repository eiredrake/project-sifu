import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import react from '@vitejs/plugin-react';
import { defineConfig, normalizePath } from 'vite';
import type { Plugin } from 'vite';

const starterPackageId = '\0virtual:sifu-starter-packages';

const starterSources = [
  {
    manifest: 'src/modules/neighborhoodWatch/package.manifest.json',
    entry: 'src/modules/neighborhoodWatch/module.ts',
  },
];

/** Bundles starter ES modules into installable packages shipped with the offline shell. */
function bundleStarterPackages(): Plugin {
  const id = 'virtual:sifu-starter-packages';
  const resolvedId = starterPackageId;
  return {
    name: 'sifu-starter-packages',
    resolveId(source) {
      return source === id ? resolvedId : undefined;
    },
    async load(source) {
      if (source !== resolvedId) {
        return;
      }
      const packages = await Promise.all(starterSources.map(async ({ manifest, entry }) => {
        // Vite resolves virtual-module watch files during dev import analysis.
        this.addWatchFile(normalizePath(resolve(manifest)));
        const result = await build({
          entryPoints: [entry],
          bundle: true,
          format: 'esm',
          loader: { '.webp': 'dataurl' },
          target: 'es2022',
          write: false,
          metafile: true,
        });
        for (const input of Object.keys(result.metafile.inputs)) {
          this.addWatchFile(normalizePath(resolve(input)));
        }
        return {
          manifest: JSON.parse(await readFile(manifest, 'utf8')),
          source: result.outputFiles[0].text,
        };
      }));
      return 'export const starterPackages = ' + JSON.stringify(packages) + ';';
    },
  };
}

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

/**
 * Retains the regular chunk budget while allowing Dice Box's prebuilt lazy chunks.
 * The size limit is raised in Vite's reporter, so enforce the normal budget here.
 */
function appChunkBudget(): Plugin {
  const vendorFiles = ['Dice.js', 'world.offscreen.js'];
  return {
    name: 'sifu-app-chunk-budget',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        for (const output of Object.values(bundle)) {
          if (output.type === 'chunk' && Buffer.byteLength(output.code) > 500_000 &&
              !(output.moduleIds.length === 1 && vendorFiles.some((file) => output.moduleIds[0].endsWith('/node_modules/@3d-dice/dice-box/dist/' + file)))) {
            this.warn(output.fileName + ' exceeds the 500 kB app chunk budget.');
          }
        }
      },
    },
  };
}

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id === starterPackageId) return 'starter-packages';
        },
      },
    },
  },
  plugins: [react(), bundleStarterPackages(), offlineShell(), appChunkBudget()],
  server: { port: 5177, strictPort: true },
});
