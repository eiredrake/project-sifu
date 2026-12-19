/** Public identity of a Sifu deployment and its bundled modules. */
export type Release = {
  readonly version: string;
  readonly buildId: string;
  readonly modules: readonly { readonly id: string; readonly version: string }[];
};

declare const __SIFU_RELEASE__: Release;
export const runningRelease = __SIFU_RELEASE__;

/** Validates the version document fetched from the current deployment. */
export function parseRelease(value: unknown): Release {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid release metadata.');
  const { version, buildId, modules } = value as Partial<Release>;
  const valid = (field: unknown): field is string =>
    typeof field === 'string' && /^[\w.+-]{1,120}$/.test(field);
  if (!valid(version) || !valid(buildId) || !Array.isArray(modules) ||
      !modules.every((item) => item && valid(item.id) && valid(item.version)) ||
      new Set(modules.map(({ id }) => id)).size !== modules.length) {
    throw new TypeError('Invalid release metadata.');
  }
  return { version, buildId, modules };
}

/** Looks up the deployment without permitting a cached answer. */
export async function fetchRelease(): Promise<Release> {
  const response = await fetch('/version.json', {
    cache: 'no-store', signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error('Version check failed (HTTP ' + response.status + ').');
  const contentType = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new Error('This server did not return JSON for /version.json.');
  }
  return parseRelease(await response.json());
}

/** Queries an installed worker for its build identity over a private reply channel. */
function workerBuild(worker: ServiceWorker): Promise<unknown> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timeout = window.setTimeout(() => {
      channel.port1.close();
      resolve(undefined);
    }, 1_000);
    channel.port1.onmessage = ({ data }) => {
      window.clearTimeout(timeout);
      channel.port1.close();
      resolve(data);
    };
    worker.postMessage({ type: 'SIFU_BUILD_ID' }, [channel.port2]);
  });
}

/** Waits for a fully precached worker matching the version the player selected. */
export async function prepareUpdate(buildId: string): Promise<ServiceWorker> {
  const workers = navigator.serviceWorker;
  const registration = await workers?.getRegistration();
  if (!registration) throw new Error('The offline shell is unavailable. Try again shortly.');
  const deadline = Date.now() + 45_000;
  const check = registration.update();
  let installing = registration.installing;
  const checked = AbortSignal.timeout(20_000);
  await Promise.race([check, new Promise<never>((_, reject) => {
    checked.addEventListener('abort', () => reject(new Error('The service worker check timed out.')), { once: true });
  })]);

  const inspected = new Set<ServiceWorker>();
  while (Date.now() < deadline) {
    installing = registration.installing ?? installing;
    const candidate = registration.waiting ?? workers.controller;
    if (candidate && !inspected.has(candidate)) {
      inspected.add(candidate);
      if (await workerBuild(candidate) === buildId) return candidate;
    }
    if (installing?.state === 'redundant') {
      throw new Error('The new offline shell failed to install. A required asset may be missing.');
    }
    await new Promise((resolve) => window.setTimeout(resolve, 250));
  }
  throw new Error('The new offline shell did not finish downloading.');
}

/** Activates the prepared build and reloads when that worker takes control. */
export async function applyUpdate(worker: ServiceWorker, buildId: string): Promise<void> {
  const workers = navigator.serviceWorker;
  if (workers.controller !== worker) {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        workers.removeEventListener('controllerchange', onChange);
        reject(new Error('The new build did not take control.'));
      }, 12_000);

      /** Completes activation only for the selected worker. */
      function onChange(): void {
        if (workers.controller !== worker) return;
        window.clearTimeout(timeout);
        workers.removeEventListener('controllerchange', onChange);
        resolve();
      }

      workers.addEventListener('controllerchange', onChange);
      worker.postMessage({ type: 'SIFU_ACTIVATE', buildId });
      onChange();
    });
  }
  window.location.reload();
}
