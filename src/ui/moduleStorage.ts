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
    if (seedVersion === '1') {
      await retireLegacyDemo(root);
    } else if (!['2', '3', '4', '5', '6', '7'].includes(seedVersion)) {
      for (const value of values) {
        await writePackage(root, parsePackage(value));
      }
    }
    const starter = values.map(parsePackage).find(({ manifest }) => manifest.id === defaultModuleId);
    // The install marker does not prove the bundled package on disk is current.
    if (starter) {
      await upgradeNeighborhoodWatch(root, starter);
    }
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
 * Updates the original bundled Neighborhood Watch installation in place.
 * @param root - The module directory, under the installation lock.
 * @param starter - The current bundled package.
 */
async function upgradeNeighborhoodWatch(
  root: FileSystemDirectoryHandle,
  starter: ModulePackage,
): Promise<void> {
  let directory: FileSystemDirectoryHandle;
  let source: string;
  let expectedHash: string;
  try {
    directory = await root.getDirectoryHandle(defaultModuleId);
    const manifest = parseManifest(JSON.parse(await readText(directory, manifestFile)));
    if (manifest.id !== defaultModuleId || manifest.name !== 'Neighborhood Watch' ||
        !['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0', '1.7.0', '1.8.0', '1.9.0', '1.10.0', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.22.0', '1.23.0', '1.24.0', '1.25.0', '1.26.0', '1.27.0', '1.28.0', '1.29.0', '1.30.0', '1.31.0', '1.32.0', '1.33.0', '1.34.0', '1.35.0', '1.36.0', '1.37.0', '1.38.0', '1.39.0', '1.40.0', '1.41.0', '1.42.0', '1.43.0', '1.44.0', '1.45.0', '1.46.0', '1.47.0', '1.48.0', '1.49.0', '1.50.0', '1.51.0', '1.52.0', '1.53.0', '1.54.0', '1.55.0', '1.56.0', '1.57.0', '1.58.0', '1.59.0', '1.60.0', '1.61.0', '1.62.0', '1.63.0', '1.64.0', '1.65.0', '1.66.0', '1.67.0', '1.68.0', '1.69.0', '1.70.0', '1.71.0', '1.72.0', '1.73.0', '1.74.0', '1.75.0', '1.76.0', '1.77.0', '1.78.0', '1.79.0']
          .includes(manifest.version) ||
        starter.manifest.version.localeCompare(manifest.version, 'en', { numeric: true }) <= 0) {
      return;
    }
    expectedHash = manifest.version === '1.0.0'
      ? 'bc8792de4fea8b857aba894ed9b3804b62c234661ab2b6acb84cfc6561e9f52d'
      : manifest.version === '1.1.0'
        ? '378475f90e37e3c7bd8359489790ace9c299d66e119078ae9c6ab91936f6062b'
        : manifest.version === '1.2.0'
          ? '16cf18c5e124357b490e401be7038e5dd3a373a83ec6792ddaeb1faa08451378'
          : manifest.version === '1.3.0'
            ? '3c46c40424ff1ea068ee99ea4222c703f788ee80a21f5d2188f3262406cd0b2f'
            : manifest.version === '1.4.0'
              ? '7bed8cf5ba7417fa83b9cfa18a3709409cae26706cecc7fced6659db50dc7f36'
              : manifest.version === '1.5.0'
                ? '8ec2c13bf916ca9cf9c724d1d580d1051dd8fc8764aee2fbf48ce73779efd1d6'
                : manifest.version === '1.6.0'
                  ? '7e576a4a8cb9675f1726bc19a6c9611114e04006ce96214fa0346873096e4099'
                  : manifest.version === '1.7.0'
                    ? '7b6ccd1e5a753cc2abbf15c368fa9151e460bf4ba7e744a9393eb6a07f427a28'
                    : manifest.version === '1.8.0'
                      ? 'e3406bb3887507ae0a9edbf0a8a5bbe6ccca472a95c870386c07d08736bb2b67'
                      : manifest.version === '1.9.0'
                        ? '9151193819cc379afe87fa0dc771f33c65602d40ec5c62652bb29ee2dd944bf6'
                        : manifest.version === '1.10.0'
                          ? '565b7e2682cb66d97ae4607237e892cfefa1c00509ed35f3aba4ceb878f4b78f'
                          : manifest.version === '1.11.0'
                            ? '2ffdd6bc805563f0e66629f4ffbfd4041c4c611e71477e7a1b220424ba56a8a8'
                            : manifest.version === '1.12.0'
                              ? '941e1165a1e6970346015b0811beec106a876708783b573ccc07531fddc4a29d'
                              : manifest.version === '1.13.0'
                                ? '95c4eb5f4fd5565456efd942d209840770e7a827c0dfcfe8dc47994b53cce44b'
                                : manifest.version === '1.14.0'
                                  ? 'e0cb0e2c7e897103c1c58d4c69923da834548d46f7600edf4653020aeef21e15'
                                  : manifest.version === '1.15.0'
                                    ? 'c670f900b4b151e4736ccca35ca296152cf4bff7b94d03bd202ac420a0cfeb8b'
                                    : manifest.version === '1.16.0'
                                      ? 'e76d4126a0f30dfff741bcb579d4ebe21ffb943741bfd3bbe2d6af038d3fb256'
                                      : manifest.version === '1.17.0'
                                        ? '5070f010433748ea66f9a8743b43dc814b1e175843298a565429c63bcfcd93bf'
                                        : manifest.version === '1.18.0'
                                          ? '180549d6f344d3e39ac299cc64ff527461a3fa0a105b9e7ee16fcf901e20d55f'
                                          : manifest.version === '1.19.0'
                                            ? 'ddb45958bc615faf6d3868dbe7c8373de79651f940dc75578374cf5b6112c0b5'
                                            : manifest.version === '1.20.0'
                                              ? 'c73a0672421c858c6b0768f5724735f65de3656b73b262e10626461e2af9038b'
                                              : manifest.version === '1.21.0'
                                                ? '778791a84738741c51776b0d2db6b0df77bc0a1ceb88b9df9103dd406c7a4b53'
                                                : manifest.version === '1.22.0'
                                                  ? '29ef2ca00fea9acb8839dc876960a3ae6730065c1fca8373e8dd176f28d1ca4b'
                                                  : manifest.version === '1.23.0'
                                                    ? '8dbaf2a9fa71e7f2c77dbdb4155a21a116d3d4092312f4f86c82da1576d65292'
                                                    : manifest.version === '1.24.0'
                                                      ? '7517ebaf8eef0540760e7a8d20c10c398a0e9d5f2dde2b997034c473eae460cb'
                                                      : manifest.version === '1.25.0'
                                                        ? '9617d942dd7d6c35d7f76c5514133a8bd268dfcd947546726ac48bb3d0115a54'
                                                        : manifest.version === '1.26.0'
                                                          ? '7ff2afb41d3627fbd2b870a1842475632e9d82d3ae8700678d4f4926d78f96b9'
                                                          : manifest.version === '1.27.0'
                                                            ? '1af8031156d286bbf4daa1b66b6e53a095f6ff7b4d91856c1b82e25bd67ebc8f'
                                                            : manifest.version === '1.28.0'
                                                              ? 'b95ff083d88e262092de8f99c8dcb0fcd89290dfae27ee9a7092fe549c258c9a'
                                                              : manifest.version === '1.29.0'
                                                                ? '9ebca81e58b44e83cc5f1284e8825f2cc5de3476694e38a0d437edce20afefa2'
                                                                : manifest.version === '1.30.0'
                                                                  ? 'e9265a841b4d3eaa8b7f49d546e0786669b6e5fbf15fa60f3177aa07bb9baa5e'
                                                                  : manifest.version === '1.31.0'
                                                                    ? '93dc61fb0a7d4160a310c03bd7a0b99d2235568c7da0b1d5cee726ccf6d715fc'
                                                                    : manifest.version === '1.32.0'
                                                                      ? 'a80ce19240cc56652f9dd8477c3cb0f7a1b6723470e03cea95d83c55f655f44d'
                                                                      : manifest.version === '1.33.0'
                                                                        ? '4eb4d23023485a79c6c838397f1601d831142ac49ba0141e7f1e004fb72fbc3a'
                                                                        : manifest.version === '1.34.0'
                                                                          ? '09c05008ac904e81e478014903b5b56821f0ab7a886dd6d17b98d9062fc26fd3'
                                                                          : manifest.version === '1.35.0'
                                                                            ? '2a62faf2ceed42683ececaccd64fcbfbf9535a3ff2f85adf78f969dfcc6fd4fd'
                                                                            : manifest.version === '1.36.0'
                                                                              ? '70c3a9679f3d3fc623fe5ab3ffe5c8f7aa12efcea4836c7f5d6f4245bf52807e'
                                                                              : manifest.version === '1.37.0'
                                                                                ? '74bbf2616c806a8d143c6b5c19972cb8270fed40173c11c2d3b8d9da1a1af4b5'
                                                                                : manifest.version === '1.38.0'
                                                                                  ? 'd895109c367e3d8107d86ea7a5ec33a77dbf96ccaba80dcbb211a7e623548e79'
                                                                                  : manifest.version === '1.39.0'
                                                                                    ? '6dabd5e108b7665fd62dab36cca94cf12fb532a5ceb0f3174cacd75988b09b45'
                                                                                    : manifest.version === '1.40.0'
                                                                                      ? 'fae0b71e89b42fa467fdead2765e1dd147f56e98805c46fec92a44834f140fb9'
                                                                                      : manifest.version === '1.41.0'
                                                                                        ? 'bec7401ddb09da96f4f8703c5a8e19fffb740fe394945d923dbd7ab541badc9e'
                                                                                        : manifest.version === '1.42.0'
                                                                                          ? '49fbbe6b9187000d9f060bed3a83a7a4d572a8c2d735643634724ef0ca58f98b'
                                                                                          : manifest.version === '1.43.0'
                                                                                            ? '198c6dc72ea513322541c2eed8ddc9cf999bb1ea18b5d1c6be2580458a219fcf'
                                                                                            : manifest.version === '1.44.0'
                                                                                              ? 'd09ec030ad8ef874d8526d020c3192b27cbdcab6beb6fbca252fa06e34aa2413'
                                                                                              : manifest.version === '1.45.0'
                                                                                                ? 'db1962eea32477578aaed6d4e96d5a52ea99f885ebe79ef5aa0e4f091a2d9569'
                                                                                                : manifest.version === '1.46.0'
                                                                                                  ? '328521bfc2200b16665790169f4d156b3ab67879dd00cae8c238fc6111380300'
                                                                                                  : manifest.version === '1.47.0'
                                                                                                    ? '55a4dcee5ffc05a05750cde1d0392a1150db72f79c3aca58ae0a6f8bd8385b08'
                                                                                                    : manifest.version === '1.48.0'
                                                                                                      ? '079ef81e8ca6e7978bbc5e4ca8f370b25e3c197818fed6357182b5d8bb93ee30'
                                                                                                      : manifest.version === '1.49.0'
                                                                                                        ? '8acec865f13f236e8c5733274c897d9e7ca3f1fd25157c489274577a1ef158d6'
                                                                                                        : manifest.version === '1.50.0'
                                                                                                          ? 'bf5ee1ce4ccd85613963eaf0a75ba3acf99d76a7ad9335299d0900b9d6303731'
                                                                                                          : manifest.version === '1.51.0'
                                                                                                            ? 'faaa95a4e341c53e792f3d0a8a8b32412b0a3274fd421296dfa2229c14526d54'
                                                                                                            : manifest.version === '1.52.0'
                                                                                                              ? '0e282702d1335f755f2a8aeff0c1bf8da40f191ad6336e810c1cd1106f2f0aeb'
                                                                                                              : manifest.version === '1.53.0'
                                                                                                                ? 'b298bd314e3d1cca00364fe487aead8093d1e8b59bbf93f5fe74ec71b8183167'
                                                                                                                : manifest.version === '1.54.0'
                                                                                                                  ? 'fdd75c88f66e4ae449a5ad3aceb9de66ef44549856bd2b7af65c77a99f8e08f6'
                                                                                                                  : manifest.version === '1.55.0'
                                                                                                                    ? '721709a6181d80070704957d05d1d9ecc142e7213970a58d42b2d72fc89de7f1'
                                                                                                                    : manifest.version === '1.56.0'
                                                                                                                      ? '76ae2b5c2ccf3595f6b0bbc9dbd4404c16d98de5f71fbfa41ab77466390f5510'
                                                                                                                      : manifest.version === '1.57.0'
                                                                                                                        ? 'cfddc1c92220b150540b25f5ced263cf6d6c5de4e56e434cd763d6ccbac9944d'
                                                                                                                        : manifest.version === '1.58.0'
                                                                                                                          ? 'ca63cb79e854e8b8564811103d7a9f25f6982665cf40c1bcd721b05e75e4124c'
                                                                                                                          : manifest.version === '1.59.0'
                                                                                                                            ? '6bd96b31022bb919f82f41ce94f91b0af30265f151eba12db284a4a75f61b9f6'
                                                                                                                            : manifest.version === '1.60.0'
                                                                                                                              ? '0e12aada864a048d8de07048d2936d4e89333e485b339fcbb0ca58fa738741b5'
                                                                                                                              : manifest.version === '1.61.0'
                                                                                                                                ? '397e768c2fa2a34e2edd9364bcba1197c4daa3f63e75b97e158ade128972c154'
                                                                                                                                : manifest.version === '1.62.0'
                                                                                                                                  ? '9dcfe2da2e9d553a98585268ad7dc94477b2ee9f3945e99eda9a6b5b3f3a8e84'
                                                                                                                                  : manifest.version === '1.63.0'
                                                                                                                                    ? '303c92ba3450c76446adce5d95530c6a8e853e8011cc8aa016efc95dbfc3d2d8'
                                                                                                                                    : manifest.version === '1.64.0'
                                                                                                                                      ? '8d96f0570b2763886fac1388a78220887eeb9f7cbc9b9d3ec95faf728e38ff0b'
                                                                                                                                      : manifest.version === '1.65.0'
                                                                                                                                        ? 'fc56cfe3865cfde7d3ea116be62a0aa29f92d8562730bdb731b95219a174210a'
                                                                                                                                        : manifest.version === '1.66.0'
                                                                                                                                          ? 'ee395e8c1d6724b68f7e4810b5ed6476f7080bf000c09d52dfce758713a1ffea'
                                                                                                                                          : manifest.version === '1.67.0'
                                                                                                                                            ? '16f06025fdeb4e47f6f6f1e079521d4cf97e9f23a16b3981a8f244795be34287'
                                                                                                                                            : manifest.version === '1.68.0'
                                                                                                                                              ? 'bf97fac89e176f28161269e57065e8efcdf4a2c92060e351078cfd3f5243fefe'
                                                                                                                                              : manifest.version === '1.69.0'
                                                                                                                                                ? '48a110dec6fffadeea501b1d26f0f8c48ee805a7e7c11d1bead73290c4a87ada'
                                                                                                                                                : manifest.version === '1.70.0'
                                                                                                                                                  ? 'f17a10d866fead8040cc6a4741a05cf2ef5bcb5b04803a9c45d22798ef1131b6'
                                                                                                                                                  : manifest.version === '1.71.0'
                                                                                                                                                    ? '14b8002c7cbf808bb944ddad5fd9d820c47b4ac5ace252e06f9646d6a1a54b37'
                                                                                                                                                    : manifest.version === '1.72.0'
                                                                                                                                                      ? '6a7429e153ec2ffa584364c357185863134d9966a8b8741afff37463fde11c21'
                                                                                                                                                      : manifest.version === '1.73.0'
                                                                                                                                                        ? '285833f17c7ed91e7bb76937c40a376e487c5271ccd46e276d5635dcf58fae87'
                                                                                                                                                        : manifest.version === '1.74.0'
                                                                                                                                                          ? '1152b5e72336a38357156fc4c165df507e741069a298013f50c13a361114ad94'
                                                                                                                                                          : manifest.version === '1.75.0'
                                                                                                                                                            ? 'c058bebc68fd402e68f36f5fcf864e14a1833f74be8932fe030ea129b90350b7'
                                                                                                                                                            : manifest.version === '1.76.0'
                                                                                                                                                              ? 'f07c34089c242b1c614f4f67349dcf009a5f8354b8b66977d57a1956dbbab881'
                                                                                                                                                              : manifest.version === '1.77.0'
                                                                                                                                                                ? '02a66b8d9fd3edde04341b1b6ec5e12e07e126645e9d1f0c8fc1b65415836f3a'
                                                                                                                                                                : manifest.version === '1.78.0'
                                                                                                                                                                  ? '5e813c3ff9b9e50ec94dbba2ef64f79d260a469ddedd4539a6e51cbff5689515'
                                                                                                                                                                  : 'b0008d7595f0663aab4ebf87b9569024eea612535d102f9fd37cb52e9c89350d';
    source = await readText(directory, manifest.entryPoint);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError ||
        (error instanceof DOMException &&
          (error.name === 'NotFoundError' || error.name === 'TypeMismatchError'))) {
      return;
    }
    throw error;
  }
  if (await sourceHash(source) === expectedHash) {
    await writeText(directory, starter.manifest.entryPoint, starter.source);
    await writeText(directory, manifestFile, JSON.stringify(starter.manifest));
  }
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
    const views = gameModule.gameViews;
    if (views && (typeof views.validate !== 'function' || typeof views.character !== 'function' ||
        typeof views.map !== 'function' || typeof views.renameCharacter !== 'function')) {
      throw new TypeError('The module game view API is incomplete.');
    }
    return {
      manifest,
      gameModule: {
        gameViews: views,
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
