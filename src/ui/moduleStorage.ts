import { createNameRegistry } from '../engine/naming';
import { validAchievementCatalog } from '../engine/achievements';
import { isNarration } from '../engine/controls/narration/narration';
import { neighborhoodWatchReleaseHashes } from './legacyBundledModules';
import { defaultModuleId, retiredDemoId } from './moduleDefaults';
import type { GameModule } from '../engine/gameModule';

export type ModuleManifest = {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly entryPoint: string;
};

type ModulePackage = {
  readonly manifest: ModuleManifest;
  readonly source: string;
};

const manifestFile = 'manifest.json';
const seedMarker = '.starters-installed';
const retiredMarker = '.retired-starter';
// Version 1 did not record package provenance. Match its original entry point byte-for-byte.
const legacyDemoHash = '8c2d2bd94250e452b2ad2014c2523001426ee00376b3a97d33e09b6b467cb83f';
const moduleLock = 'sifu:module-installation';

/**
 * Validates a package manifest before using its fields as filenames or labels.
 * @param value - The parsed manifest.
 * @returns The validated manifest.
 * @throws {TypeError} If a required field is invalid.
 */
export function parseManifest(value: unknown): ModuleManifest {
  if (typeof value !== 'object' || value === null) {
    throw new TypeError('Expected a module manifest object.');
  }

  const { id, name, version, entryPoint } = value as Partial<ModuleManifest>;
  if (
    typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 80 ||
    typeof name !== 'string' || !name.trim() || name.length > 120 ||
    typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(version) ||
    typeof entryPoint !== 'string' || !/^[a-zA-Z0-9_-]+\.m?js$/.test(entryPoint)
  ) {
    throw new TypeError('Module manifest needs a valid id, name, version, and JavaScript entryPoint.');
  }

  return { id, name: name.trim(), version, entryPoint };
}

/**
 * Checks the installation envelope without evaluating the entry point.
 * @param value - The parsed package.
 * @returns The validated package.
 */
function parsePackage(value: unknown): ModulePackage {
  if (typeof value !== 'object' || value === null || !('manifest' in value) ||
      !('source' in value) || typeof value.source !== 'string' || !value.source.trim()) {
    throw new TypeError('Expected a package with a manifest and JavaScript source.');
  }
  return { manifest: parseManifest(value.manifest), source: value.source };
}

/** Opens the private directory owned by this app origin. */
async function openModulesDirectory(): Promise<FileSystemDirectoryHandle> {
  if (!navigator.storage?.getDirectory) {
    throw new Error('Module storage requires a browser with OPFS on HTTPS or localhost.');
  }

  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('modules', { create: true });
}

/**
 * Reads a named file's contents.
 * @param directory - The directory that owns the file.
 * @param name - A single filename.
 * @returns The file contents.
 */
async function readText(directory: FileSystemDirectoryHandle, name: string): Promise<string> {
  return (await (await directory.getFileHandle(name)).getFile()).text();
}

/**
 * Writes a complete file using the browser's staged file writer.
 * @param directory - The directory that owns the file.
 * @param name - A single filename.
 * @param text - The contents to write.
 */
async function writeText(directory: FileSystemDirectoryHandle, name: string, text: string) {
  const file = await directory.getFileHandle(name, { create: true });
  const writer = await file.createWritable();
  try {
    await writer.write(text);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

/**
 * Checks for a file, propagating errors other than a missing file.
 * @param directory - The directory to inspect.
 * @param name - A single filename.
 */
async function hasFile(directory: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await directory.getFileHandle(name);
    return true;
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotFoundError') {
      throw error;
    }
    return false;
  }
}

/**
 * Stores an entry point and commits the manifest last. The caller holds the install lock.
 * @param root - The private modules directory.
 * @param modulePackage - The validated package to install.
 * @returns Whether a new installation was created.
 */
async function writePackage(
  root: FileSystemDirectoryHandle,
  { manifest, source }: ModulePackage,
): Promise<boolean> {
  const directory = await root.getDirectoryHandle(manifest.id, { create: true });
  if (await hasFile(directory, manifestFile) && await readText(directory, manifestFile)) {
    return false;
  }

  await writeText(directory, manifest.entryPoint, source);
  await writeText(directory, manifestFile, JSON.stringify(manifest));
  return true;
}

/**
 * Installs a trusted local package without replacing an existing module.
 * @param value - The parsed package envelope.
 * @returns The installed package manifest.
 */
export async function installModule(value: unknown): Promise<ModuleManifest> {
  const modulePackage = parsePackage(value);
  return navigator.locks.request(moduleLock, async () => {
    if (!(await writePackage(await openModulesDirectory(), modulePackage))) {
      throw new Error(`Module "${modulePackage.manifest.id}" is already installed.`);
    }
    return modulePackage.manifest;
  });
}

/**
 * Seeds starter packages once per origin. An interrupted seed can resume on the next launch.
 * @param values - Bundled starter package envelopes.
 */
export async function seedModules(values: readonly unknown[]): Promise<void> {
  const root = await openModulesDirectory();
  await navigator.locks.request(moduleLock, async () => {
    const seedVersion = await hasFile(root, seedMarker) ? await readText(root, seedMarker) : '';
    if (seedVersion === '1') await retireLegacyDemo(root);
    for (const value of values) await syncBundledPackage(root, parsePackage(value));
    if (seedVersion !== '7') {
      await writeText(root, seedMarker, '7');
    }
  });
}

/**
 * Reads a manifest and verifies its identity matches its installation directory.
 * @param directory - The installed package directory.
 * @returns The validated manifest.
 */
async function readManifest(directory: FileSystemDirectoryHandle): Promise<ModuleManifest> {
  const manifest = parseManifest(JSON.parse(await readText(directory, manifestFile)));
  if (manifest.id !== directory.name) {
    throw new Error('The manifest ID does not match its installation directory.');
  }
  return manifest;
}

/**
 * Upgrades only a bundled install or an exact match for an older shipped package.
 * @param root - Modules directory, under the installation lock.
 * @param starter - The package this build ships for this module ID.
 */
async function syncBundledPackage(root: FileSystemDirectoryHandle, starter: ModulePackage): Promise<void> {
  const { manifest, source } = starter;
  const directory = await root.getDirectoryHandle(manifest.id, { create: true });
  const hash = await sourceHash(source);
  const entryPoint = 'bundled-' + hash + '.js';
  if (await hasFile(directory, manifestFile)) {
    const raw = await readText(directory, manifestFile);
    if (raw) {
      let installed: ModuleManifest;
      let bundled: boolean;
      try {
        const value = JSON.parse(raw);
        installed = parseManifest(value);
        bundled = value.bundled === true;
      } catch (error) {
        if (error instanceof SyntaxError || error instanceof TypeError) return;
        throw error;
      }
      if (installed.id !== manifest.id) return;
      if (bundled && installed.entryPoint === entryPoint && installed.version === manifest.version &&
          await hasFile(directory, entryPoint) && await sourceHash(await readText(directory, entryPoint)) === hash) return;
      if (!bundled) {
        const legacyHashes = manifest.id === defaultModuleId && installed.name === manifest.name
          ? neighborhoodWatchReleaseHashes[installed.version] : undefined;
        if (!legacyHashes || !await hasFile(directory, installed.entryPoint)) return;
        const installedHash = await sourceHash(await readText(directory, installed.entryPoint));
        if (![legacyHashes].flat().includes(installedHash)) return;
      }
    }
  }
  // Stage the new code first; the manifest switch leaves the previous copy usable on failure.
  await writeText(directory, entryPoint, source);
  await writeText(directory, manifestFile, JSON.stringify({ ...manifest, entryPoint, bundled: true }));
}

/**
 * Fingerprints the installed entry point without evaluating it.
 * @param source - The entry point contents.
 * @returns The SHA-256 hash as lowercase hexadecimal.
 */
async function sourceHash(source: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Hides the unchanged package shipped by the v1 installer, leaving its files and saves intact.
 * @param root - The private modules directory. The caller holds the installation lock.
 */
async function retireLegacyDemo(root: FileSystemDirectoryHandle): Promise<void> {
  let directory: FileSystemDirectoryHandle;
  let source: string;
  try {
    directory = await root.getDirectoryHandle(retiredDemoId);
    const manifest = parseManifest(JSON.parse(await readText(directory, manifestFile)));
    if (manifest.id !== retiredDemoId || manifest.name !== 'Storeroom Demo' || manifest.version !== '1.0.0' ||
        manifest.entryPoint !== 'module.js') {
      return;
    }
    source = await readText(directory, manifest.entryPoint);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError ||
        (error instanceof DOMException &&
          (error.name === 'NotFoundError' || error.name === 'TypeMismatchError'))) {
      return;
    }
    throw error;
  }

  if (await sourceHash(source) === legacyDemoHash) {
    await writeText(directory, retiredMarker, '1');
  }
}

/**
 * Reads a manifest for a package that remains available to play.
 * @param directory - The installed package directory.
 * @returns The manifest if the package is still active.
 */
async function readInstalledManifest(directory: FileSystemDirectoryHandle): Promise<ModuleManifest> {
  if (directory.name === retiredDemoId && await hasFile(directory, retiredMarker) &&
      await readText(directory, retiredMarker) === '1') {
    throw new Error('This bundled starter module has been retired.');
  }
  return readManifest(directory);
}

/** Discovers valid installed manifests in OPFS and sorts them by display name. */
export async function discoverModules(): Promise<readonly ModuleManifest[]> {
  const root = await openModulesDirectory();
  const manifests: ModuleManifest[] = [];
  for await (const directory of root.values()) {
    if (directory.kind === 'directory') {
      try {
        manifests.push(await readInstalledManifest(await root.getDirectoryHandle(directory.name)));
      } catch {
        // An incomplete or invalid package must not hide other installations.
      }
    }
  }
  return manifests.sort((left, right) => left.name.localeCompare(right.name));
}

/**
 * Loads a trusted, self-contained ES module from its installed entry point.
 * @param id - The requested module's stable ID.
 * @returns The manifest and the validated default export.
 */
export async function loadModule(id: string): Promise<{
  readonly manifest: ModuleManifest;
  readonly gameModule: GameModule;
}> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 80) {
    throw new TypeError('Expected a valid installed module ID.');
  }
  const root = await openModulesDirectory();
  const directory = await root.getDirectoryHandle(id);
  const manifest = await readInstalledManifest(directory);
  const source = await readText(directory, manifest.entryPoint);
  const entryUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    const entry: { readonly default?: unknown } = await import(/* @vite-ignore */ entryUrl);
    const gameModule = entry.default as Partial<GameModule> | null | undefined;
    if (!gameModule || typeof gameModule !== 'object' ||
        !Array.isArray(gameModule.roomIds) ||
        !gameModule.roomIds.every((room: unknown) => typeof room === 'string' && room.trim()) ||
        new Set(gameModule.roomIds).size !== gameModule.roomIds.length ||
        typeof gameModule.handleRequest !== 'function') {
      throw new TypeError('The entry must export a game module with roomIds and handleRequest.');
    }
    if (gameModule.achievements !== undefined && !validAchievementCatalog(gameModule.achievements)) {
      throw new TypeError('The module supplied an invalid achievement catalog.');
    }
    if (gameModule.registerNames !== undefined) {
      if (typeof gameModule.registerNames !== 'function') throw new TypeError('Invalid module name registration.');
      const registry = createNameRegistry();
      gameModule.registerNames((profile) => registry.registerNameProfile(manifest.id, profile), registry);
    }
    const views = gameModule.gameViews;
    if (views && (typeof views.validate !== 'function' || typeof views.character !== 'function' ||
        typeof views.map !== 'function' || typeof views.renameCharacter !== 'function')) {
      throw new TypeError('The module game view API is incomplete.');
    }
    if (gameModule.introduction !== undefined && !isNarration(gameModule.introduction)) {
      throw new TypeError('The module supplied an invalid introduction.');
    }
    return {
      manifest,
      gameModule: {
        gameViews: views,
        introduction: gameModule.introduction,
        registerNames: gameModule.registerNames?.bind(gameModule),
        achievements: gameModule.achievements && { ...gameModule.achievements, scope: manifest.id },
        missions: typeof gameModule.missions === 'function' ? gameModule.missions.bind(gameModule) : undefined,
        gameLog: typeof gameModule.gameLog === 'function' ? gameModule.gameLog.bind(gameModule) : undefined,
        setupStatus: typeof gameModule.setupStatus === 'function'
          ? gameModule.setupStatus.bind(gameModule) : undefined,
        formControls: typeof gameModule.formControls === 'function'
          ? gameModule.formControls.bind(gameModule) : undefined,
        pendingRollOwner: typeof gameModule.pendingRollOwner === 'function'
          ? gameModule.pendingRollOwner.bind(gameModule) : undefined,
        scenePrompt: typeof gameModule.scenePrompt === 'function'
          ? gameModule.scenePrompt.bind(gameModule) : undefined,
        gameOver: typeof gameModule.gameOver === 'function'
          ? gameModule.gameOver.bind(gameModule) : undefined,
        roomIds: gameModule.roomIds,
        handleRequest: gameModule.handleRequest.bind(gameModule),
        canActDuringRoll: typeof gameModule.canActDuringRoll === 'function'
          ? gameModule.canActDuringRoll.bind(gameModule) : undefined,
      },
    };
  } finally {
    URL.revokeObjectURL(entryUrl);
  }
}
