import { createHash, randomUUID } from 'node:crypto';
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

const buildId = process.env.SIFU_BUILD_ID || randomUUID();
const release = Promise.all([
  readFile(new URL('./package.json', import.meta.url), 'utf8'),
  ...starterSources.map(({ manifest }) => readFile(manifest, 'utf8')),
]).then(([app, ...manifests]) => ({
  version: JSON.parse(app).version,
  buildId,
  modules: manifests.map((source) => {
    const { id, version } = JSON.parse(source);
    return { id, version };
  }),
}));

/** Publishes the same release identity to the shell and the network endpoint. */
function releaseMetadata(): Plugin {
  return {
    name: 'sifu-release-metadata',
    async config() {
      return { define: { __SIFU_RELEASE__: JSON.stringify(await release) } };
    },
    async configureServer(server) {
      const metadata = JSON.stringify(await release);
      server.middlewares.use((request, response, next) => {
        const method = request.method;
        if (request.url?.split('?')[0] !== '/version.json' ||
            (method !== 'GET' && method !== 'HEAD')) {
          next();
          return;
        }

        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Cache-Control', 'no-cache');
        response.end(method === 'HEAD' ? undefined : metadata);
      });
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(await release) });
    },
  };
}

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
        const moduleManifest = JSON.parse(await readFile(manifest, 'utf8'));
        const result = await build({
          define: {
            'import.meta.env.MODE': JSON.stringify('production'),
            'import.meta.env.VITE_SIFU_DEBUG_SPAWN': JSON.stringify(process.env.VITE_SIFU_DEBUG_SPAWN ?? ''),
          },
          banner: { js: '// ' + moduleManifest.id + '@' + moduleManifest.version },
          entryPoints: [entry],
          bundle: true,
          format: 'esm',
          loader: { '.webp': 'dataurl', '.csv': 'text' },
          plugins: [{ name: 'module-raw-csv', setup(plugin) {
            plugin.onResolve({ filter: /\.csv\?raw$/ }, ({ path, resolveDir }) =>
              ({ path: resolve(resolveDir, path.slice(0, -4)) }));
          } }],
          target: 'es2022',
          write: false,
          metafile: true,
        });
        for (const input of Object.keys(result.metafile.inputs)) {
          this.addWatchFile(normalizePath(resolve(input)));
        }
        return {
          manifest: moduleManifest,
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
          ...Object.keys(bundle).filter((name) => !name.endsWith('.map') && name !== 'version.json'),
          'manifest.webmanifest',
          'font-awesome-free-license.txt',
          'sifu-192.png',
          'sifu-512.png',
        ].sort();
        const worker = await readFile(new URL('./src/ui/service-worker.js', import.meta.url), 'utf8');
        const revision = createHash('sha256').update(worker);
        const integrity: Record<string, string> = {};
        for (const name of assets) {
          const digest = createHash('sha256').update(await readFile(join(dir, name))).digest('base64');
          integrity[name] = 'sha256-' + digest;
          revision.update(JSON.stringify([name, digest]));
        }

        const config = { assets, integrity, buildId, revision: revision.digest('hex') };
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
  plugins: [react(), releaseMetadata(), bundleStarterPackages(), offlineShell(), appChunkBudget()],
  server: { port: 5177, strictPort: true },
});
