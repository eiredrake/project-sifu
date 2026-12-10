# Project Sifu

Project Sifu is a modular solo tabletop RPG for desktop and mobile browsers. This
milestone includes the landing screen and its offline app shell. The engine and
game screens are planned for the next milestone.

## Getting started

Use npm with Node.js 20.19+ on the 20.x line, 22.13+ on the 22.x line, or 24 and newer.

| Action | Command |
| --- | --- |
| Install the locked dependencies | `npm ci` |
| Start the development server | `npm run dev` |
| Type-check and bundle the app | `npm run build` |
| Preview the build locally | `npm run preview` |
| Run ESLint | `npm run lint` |
| Run the full test suite once | `npm test` |

To check offline behavior, build the app and open the local preview with the
browser online. Wait for the service worker to activate and cache the shell.
Switch the browser to offline mode and reload the page. The service worker is
enabled in the built app.

## Android PWA testing

Build and start DEV from the repository root with Docker Desktop running.

```powershell
docker compose -f docker-compose.dev.yml up -d --build
```

Run the same command after app changes to rebuild and recreate the DEV
container as needed. The image runs the type-checked production bundle so the
service worker is enabled. Nginx serves it on port 80 inside the existing
`proxy-tier` Docker network. The app has no published host port.

For Android HTTPS, the existing Workshop pattern uses a proxied Cloudflare DNS
record and an Nginx Proxy Manager host. The Sifu DEV hostname is pending. Point
the approved hostname at the same Cloudflare origin as Workshop TEST and add a
separate proxy host forwarding to `http://project-sifu-dev:80`. Select the
existing wildcard Cloudflare Origin certificate and enable Force SSL, as on
Workshop TEST. Once the route is live, open the approved HTTPS hostname in Chrome
on Android.

Nginx requires revalidation for the landing HTML, manifest, and service worker.
If an updated service worker is waiting, close all tabs and installed app windows
for the DEV site, then reopen it.

## Source layout

- `src/ui/` contains the React app shell, browser entry point, and service worker.
- [`api/`](api/README.md) is reserved for a future server API. The browser app
  runs offline without it.
- `src/engine/` is reserved for the plain TypeScript game engine, independent of
  React, browser APIs, and networking.

## Menu and appearance

Open **Settings** from the **Menu** to choose System, Light, or Dark and save a palette for
each appearance. The default is Dark with Green & Gold. System follows the
device preference, and the browser remembers both palette choices and the mode.

The app resolves the appearance before sending the active module an
`appearanceChanged` request. Modules can reply with `setContentColors` to
supply six-digit hex colors for the surface, text, and accent of module-authored
content. The app replaces these overrides when the appearance or module changes.

The menu bundles four Font Awesome Free Solid icons locally. See the
[Font Awesome Free license](public/font-awesome-free-license.txt).

## Installed modules

Project Sifu seeds Neighborhood Watch into the browser?s private `modules/`
directory on a fresh install and opens it by default. The picker discovers
manifest files at runtime. You can choose a module from **Switch Module** or set
**Settings > Startup module** to Last used, Show module picker, or a named module.
Upgrades hide the original bundled Storeroom Demo and redirect its startup
selection to Neighborhood Watch. The migration leaves existing module files
and saves in place. Other missing or broken startup packages open the picker
with an explanation.
Opening a different module starts its session. The startup choice remembers
which module to open, while game saves are a separate feature.

A trusted local package is a JSON file with a `manifest` object (stable `id`,
display `name`, `version`, and an `entryPoint` filename) and a `source` string
containing one self-contained ES module. Its default export supplies `roomIds`
and `handleRequest`. The engine sends `sessionStarted` to let the package
initialize state, enter a room, and offer actions or rolls. Install the
[discovery test package](tests/fixtures/discovery-module.json) from the picker
to try this without rebuilding. Local packages run with the app's access to
this site. Install only packages you trust.

## VS Code tasks

| Tentacles toolbar task | Command |
| --- | --- |
| Tentacles: Run DEV | `npm run dev` |
| Tentacles: Build DEV | `npm run build` |
| Tentacles: Run Tests | `npm test` |

Release PROD and Deploy PROD are deferred.

## Project guidance

- [AI collaborator instructions](AGENTS.md)
- [Coding standards](docs/CODING_STANDARDS.md)
