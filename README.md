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

## Install Project Sifu

On the deployed HTTPS site, open **Menu → Install App**. If the browser
offers installation, select **Install Sifu**. On iPhone or iPad, open Safari
and choose **Share → Add to Home Screen**, enable **Open as Web App** if
shown, and tap **Add**. Wait for **Ready for offline use** before opening
the app offline for the first time.

## DEV PWA testing

With Docker Desktop running, choose **Tentacles: Deploy DEV** in VS Code
or run the same task from the repository root:

```powershell
npm run deploy:dev
```

The script builds with plain Docker progress before taking the current DEV
service down. It gives the container 10 seconds to stop, removes only that
container, and verifies the replacement internally before checking the public
URL. The default command limits are 900 seconds for the build, 60 seconds for
other Docker operations, and 10 seconds per internal probe. Override them with
`-BuildTimeoutSeconds`, `-DockerTimeoutSeconds`, or `-ProbeTimeoutSeconds`.

Run the same command after app changes to rebuild and recreate the DEV
container as needed. The image runs the type-checked production bundle so the
service worker is enabled. Nginx serves it on port 80 inside the existing
`proxy-tier` Docker network. The app has no published host port.

Open https://sifu-dev.foundationsrpg.org in Android Chrome or launch the
installed PWA. The DEV task prints a unique build ID, then verifies it inside
the container and through the public origin. It also checks revalidation for
the public entry point and worker. The proxy still targets
`http://project-sifu-dev:80` on the existing Docker network.

Use **Menu → Check for Updates** to see the running release and compare it to
the public version file. **Update Now** downloads and activates the new offline
shell before reloading. **Later** lets you continue playing. Bundled modules
update with the shell. Games, settings, and imported packages stay on-device.

## Module narration

An optional module introduction opens when a player creates a new game. Modules
can also return a requestNarration instruction for books or other reading.
The engine reader supports scroll, slideshow, and book documents with text
and image blocks. Each installed system’s Settings include narration scroll
speed and the introduction toggle. Full-game exports carry both preferences.
Importing a game with these settings applies them to its module only.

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
manifest files at runtime. You can choose a module from **Game Systems** or set
**Settings > Startup module** to Last used, Show module picker, or a named module.
Upgrades hide the original bundled Storeroom Demo and redirect its startup
selection to Neighborhood Watch. The migration leaves existing module files
and saves in place. Other missing or broken startup packages open the picker
with an explanation.
Opening a different module starts its session. The startup choice remembers
which module to open and restores its last active playthrough when available.

A trusted local package is a JSON file with a `manifest` object (stable `id`,
display `name`, `version`, and an `entryPoint` filename) and a `source` string
containing one self-contained ES module. Its default export supplies `roomIds`
and `handleRequest`. The engine sends `sessionStarted` to let the package
initialize state, enter a room, and offer actions or rolls. Install the
[discovery test package](tests/fixtures/discovery-module.json) from the picker
to try this without rebuilding. Local packages run with the app's access to
this site. Install only packages you trust.

## Neighborhood Watch character creation

A new game opens a character form with a generated name and fixed starting
stats. Name and Points Left stay visible while you step through the tabs for Statistics,
Skills, Boons and Banes, Inventory, Images, and Starting Gear. Select **Create Character** on
the Starting Gear panel, then choose the starting location.
Select a square on the A-J grid or roll 2d10 with **Random Start**. Select
**Begin** to confirm the coordinate and enter that location. After the first location roll,
**Rename Character** lets you change the name during play.

## Game library

**Game Systems** in the hamburger menu uses the same picker as home.
A saved game title resumes play. Its gear opens character, map, rename, delete,
and export options. Import a full game from **Load Existing Game**.

Home shows installed systems and games for the selected system. Choose a system
to filter the saved games in place. Select a game to resume it, or start a new
game to open that system's setup. The app checks for a resumable game before
showing home.

Open **Game Systems** from the **Menu**, choose an installed system, then select a game.
Create a playthrough or resume an existing one. Game titles and character
names can be edited independently. Character and map views can export their
own data or export the complete playthrough. **Load Existing Game** accepts
full game exports and makes an independent copy. Modules can request standalone
character or map files during setup using a file field on a module form. Saves and startup preferences
are stored in the current browser. The last resumed game for the configured
startup module opens when the app restarts.

**Module Store ? Browse Modules** installs from a trusted HTTPS package link
or a local file. The installed catalog refreshes when installation finishes.
Hosted package links must allow cross-origin browser downloads.

## Character ratings

Neighborhood Watch's saved character sheet shows skill, attribute, and save
ratings as CSS-rendered typewriter keys. The number above each row is the current rating.
Browse arrows appear when a longer range exceeds the available width.
During character generation, tap a Statistics or Skills key to buy or refund
levels immediately. The highest filled key marks the current level. The saved
character sheet shows a preview before you choose **Apply**. Each skill rank
costs its rank in points. Stats and saves cost their new rating plus one. Character generation allows refunds down
to a rating's starting value. The saved character sheet allows increases
within the remaining customization budget. New characters have 50 points.
During creation, pool maximums cost two points per increase from 10 to 15.
Pool maximums lock when the character is created. Choose **Randomize Character** to replace an editable build while retaining its name
and images. **Create Character** asks for confirmation if the balance is positive.
A negative balance prevents creation.
The Boons and Banes lists show unavailable traits with their missing mechanics. Damage immunities, resistances, and vulnerabilities are
adversary traits.

## Dice settings

Open **Settings → Dice** to set automatic adversary rolls, result duration,
and the player and adversary dice colors. Use the settings gear next to a
game system to override its dice preferences. A module with no saved settings
uses the app defaults until its first character is created. The result can
be dismissed by tapping anywhere over the game.

Extra Starting Gear uses a separate provisional $60 budget during character
creation. Purchases compete for carrying slots alongside the selected kit.
The Inventory tab shows remaining funds and projected carrying slots in a
sticky badge. Use Examine, Buy, and Sell Back on an item's row. Sell Back
refunds the draft purchase price. Food and Water cost $2 each and stack with
the kit rations. Use the Starter Kit dropdown to change kits.
The starting prices live in the module's starter-kit configuration.

In Neighborhood Watch, talk to a shopkeeper, resident, staff member, or
caretaker to ask about access. Their emergency-radio mission grants permission
to search a designated supply area. Store sale stock stays in the shop.
The starting safehouse offers resident repair and supply work instead of Search.
Abandoned stores use the ordinary Search rules. At operating stores, Buy on
the Dashboard and Buy Supplies from the shopkeeper open the same shop.

## Neighborhood Watch item catalog

Neighborhood Watch defines weighted d100 tables for consumables, equipment,
armor, clothing, tools, and vehicles. Weapon stats and tags are also available
as catalog data. The catalog tables are available for future loot and starting
kit rules. Choose one Starting Gear kit during character creation. Scavenger is
the free default. Paid kits share the customization-point balance, and switching
kits charges or refunds the difference. Gear is granted when the character is
finalized. Worn clothing and armor and the single equipped weapon use no carried
slots. Open **Menu → View Character Sheet → Inventory** to change equipment.
During combat, you can switch weapons from the sheet or **Equip Weapon** when
it is your turn to choose an action. **Attack** starts the roll immediately.
Select **Enter attacks manually** to enter the dice result yourself. Automatic
adversary rolls resolve in the background. Test spawns use the Mugger, whose hits deal
4 blunt damage before mitigation. Existing Scarecrow encounters remain playable
and its sickle hits for 6 slashing damage before mitigation. Gameplay notifications appear by the
action controls, queue in order, and can be dismissed. Their messages remain in
the Scene Log and Game Log. The Small Pistol uses Projectiles and
consumes one round of Pistol Ammunition per shot. Police Officer and Gang Member
kits include six rounds. A concrete barrier in a newly discovered parking lot
can provide cover against shots, and its resistance wears down when a shot
penetrates it.

The Character Sheet shows used carrying slots. Open **Inventory actions** to
equip or remove a bag or outer layer, select a carried melee weapon, or discard
a stack to free space. During your combat turn, **Equip Weapon** switches
weapons without spending the turn.
Equipped capacity gear does not occupy a slot. Food and Water each use one
slot per five rations, and each ammunition type uses one slot.

## Neighborhood Watch travel supplies

Successful travel uses one Water every five blocks and one Food every ten.
Revisits count. Each missing ration costs one Health, and missed rations
do not carry forward. Uses and shortages appear in the destination Scene Log.

During a playthrough, **View Character Sheet**, **View Map**, **View Inventory**,
and **View Game Log** in the hamburger menu each open a standalone dialog. The
dialog’s contents scroll independently of its Close button. The Game Log shows
entries across locations.
Required Neighborhood Watch location-event rolls show their narration in the
Scene Prompt, including after a save resumes.

The Neighborhood Watch Dashboard shows Health, Power, Sanity, and active
conditions. Hunger, Thirst, and Exhaustion fill as in-game time advances.
Move or choose Wait to advance time. Use Food or Water in Inventory to reset
its meter immediately, or let the game consume it automatically when due.
At an established safehouse, Rest advances time and reduces Exhaustion.
Food and Water still come due during rest.

The Scene Log shows only the current location. New entries retain their recording order
across reloads, and older entries without cross-location ordering retain their original
order within each location. Combat round markers are saved with the log. Notifications
are transient. Neighborhood Watch announces an incoming melee attack and finishes
the adversary’s roll before resolving the preferred defense or offering a choice.
A saved defense choice screen retains that attack roll across reloads.

## Character images and transfers

Use **Images** during character creation or in the saved **View Character**
screen to manage the icon, portrait, and gallery. Choose a local image through the browser's
native picker, or take a photo on a supported phone or tablet. Tap an assigned image to view it.
Right-click, hold, or use its options button to replace or remove it.
Profile and encounter images open the shared viewer. Close it with the
upper-left ×, Escape, or a tap outside the image. Select a map tile to use
**View tile artwork** when the module provides an image. Modules can
customize a viewer with the optional image style fields or the scoped
`--image-frame-color`, `--image-frame-radius`, `--image-viewer-background`,
and `--image-viewer-backdrop` CSS properties.

Character exports include all three image slots and can be imported into
an empty character slot in the same module.

## Module maps

Modules can send a `requestMap` with an image or a square or staggered hex grid.
Grid cells are supplied in row-major order and use stable IDs independent of
optional axis labels. The app sends the activated ID as an `actionSelected`
request. A map stays visible until the module replaces it or sends a null map.
Background and cell art share the same coordinate space. The map surface
reserves an optional effect ID for future work.

Setup drafts appear with a warning supplied by their game system. Selecting a
draft resumes the saved step and restores saved text inputs.

## Neighborhood Watch Contents gaps

On first discovery, the location type feeds the shared Contents d100. Missing
destinations leave the base scene playable and are recorded as `missing-*`
discoveries, without another roll. Road has all four destinations. Outside
Road, the Park has an animal table. Other NPC and adversary destinations are pending. Events are available for
Alley and Cemetery / Graveyard. Cemetery / Graveyard has no Loot destination.

## Module tags

Any entity can implement `Taggable` with an optional array of `Tag` IDs.
Use stable, module-scoped IDs such as `neighborhood-watch:electrical`.
`hasTag`, `hasAllTags`, and `hasAnyTag` match exact IDs. Missing tags count
as an empty set. Modules choose the entities to query and handle any effects.

## Neighborhood Watch rating migration

Neighborhood Watch checks use ratings from 0 to 5. Older saved ratings are
converted once when the playthrough is opened.

| Old rating | New rating |
| --- | --- |
| 0 or 1 | 0 |
| 2 or 3 | 1 |
| 4 or 5 | 2 |
| 6 or 7 | 3 |
| 8 or 9 | 4 |
| 10 | 5 |

Missing save ratings default to 2. Unlisted skills count as 0. Pools, inventory,
and progress are carried forward.

## VS Code tasks

| Tentacles toolbar task | Command |
| --- | --- |
| Tentacles: Run DEV | `npm run dev` |
| Tentacles: Build DEV | `npm run build` |
| Tentacles: Deploy DEV | `npm run deploy:dev` |
| Tentacles: Run Tests | `npm test` |

Release PROD and Deploy PROD are deferred.

## Project guidance

- [AI collaborator instructions](AGENTS.md)
- [Coding standards](docs/CODING_STANDARDS.md)

Select an adversary’s underlined name or use its toolbar to examine it or
choose an available encounter action.

The Dashboard keeps all nine positions visible in its compass grid and dims
unavailable directions. Other actions default to icons. Turn on **Show button labels** in an individual game's Settings to
show labels alongside them. The setting travels with full-game exports.

To enable the Neighborhood Watch test Spawn menu in a local development
session, set the VITE_SIFU_DEBUG_SPAWN environment variable to 1 before
starting Vite. Regular builds leave the menu hidden.

## Neighborhood Watch safehouses and missions

New playthroughs begin at a known House with a few familiar landmarks.
Open Missions in the game menu to see supply requests and accept assignments.
Safehouses support rest and storage. Claiming an abandoned building adds a
repair mission. A carried radio or phone can receive matching remote offers.

## Neighborhood Watch NPC interactions

Help reassures the lost child. Rescue starts an escort to an open neighboring
location. The room brief tracks the objective until the child reaches safety
or the player ends the escort. A surrendered or subdued Mugger can be arrested.
Escort progress and custody are saved, and outcomes appear in both logs.

## Neighborhood Watch fleeing

Escape checks use Avoid + Dodge + exploding 1d10 against 5 + the adversary’s
Dexterity + Chase. A pending attempt keeps its chosen exit, target, and dice
across reloads. Attempts already underway in older saves keep their original
target of 9. A successful escape leaves the living opponent in that scene.

## Neighborhood Watch location discovery

On the first visit to an undiscovered square, Reveal Location uses the module's
weighted d100 table. Hospital occupies 99–100 and has a playable base scene
while its regional tables are pending. Contents uses a separate d100.

## Neighborhood Watch generation odds

Contents, regional events, NPCs, adversaries, loot, linked subtables,
encounter variants, item catalogs, season, weather, and exit obstruction
generation use weighted d100. Location and Equipment keep their existing
ranges. Each active link rolls separately. Combat, checks, Random Start,
recovery, and loot quantity rolls keep their existing dice.

The former Road adversary slots for Possessed Vehicle, Possessed Scarecrow,
Eldritch Horror, and Vengeful Spirit now produce quiet scenes. This keeps
the other Road odds intact and preserves those encounters in old saves.
Winter weather rounds to 34% clear and icy, 33% snow, and 33% overcast.
Other eligible results retain their previous odds.

## Neighborhood Watch recovery

Zero Health ends normal actions. A non-evil humanoid opponent gives the player
a d10 chance of waking up in a Hospital. A fatal ration shortage ends the game.
Sanity breakdowns add a zero-point Bane and lower Max Sanity by two, refilling
Current Sanity to the reduced maximum. Reaching zero Max Sanity ends the game.

The game-over dialog can respawn the character at the first discovered Holy
Place, Graveyard, or Hospital in map order. Respawning restores the original
kit and pools, clears breakdown Banes, and retains the explored world.

## Neighborhood Watch martial arts

Brawling retains the saved skill ID `unarmed` and applies to fists and natural
attacks with their authored damage types. Martial Artist costs 3 points and
adds eligible damage and unarmed defenses. Master Martial Artist costs 5
points and adds Avoid, fixed Parry, and Block bonuses. Its immunity exception
uses Resistance 5 for qualifying hits.

## Neighborhood Watch weapon names

Rename an individual weapon from Inventory and leave the custom name blank
to restore the catalog name. Macaronico is a player-given name for a Cheap
Katana. Older owned copies retain that name and their equipped status, while
unclaimed copies become unnamed Cheap Katanas.

## Neighborhood Watch grounded encounters and XP

Road human encounters use civilian, criminal, or military profiles by role.
Police Officers and Snipers have their own profiles. The Road pet encounters
choose Cat or Dog, and the Park adversary branch uses the authored animal
table. Snake venom, farm species, deer sex, and military roles and loadouts
are determined at discovery and saved with the encounter. The test spawn
still uses the starter Mugger.

Defeats award XP and leave authored loot in the scene in the same save
transition. The Character Sheet shows unspent XP out of total earned XP.
Use XP to raise ratings at their existing per-rank prices. Creation points,
trait selection, and starter gear remain part of character creation.
Venom is saved as encounter data, with poison effects deferred. Alternate
attacks are authored data for now and combat uses the designated weapon.
Dog breed is flavor text in the export, with no breed table. Military loadout
odds use a 3/3/4 split, and firearms without an authored damage number use the
matching catalog damage.

## Neighborhood Watch Equipment loot

New Store loot offers Discover Equipment through the existing roll controls.
App rolls and manual results share the module’s weighted d100 table. The
result stays in the scene until picked up. Existing Store loot and carried
gear retain their original items.

Shooter’s Earmuffs grant sound immunity while worn. No shipped encounter or
event currently deals sound damage. The Duty Belt adds five small-item slots.
Handcuffs retain their humanoid, non-spectral restraint rule in the catalog.
Applying restraints in play is deferred.

## Neighborhood Watch combat prompts

Player attacks against adversaries hit on a total of 4 or more. A natural 10
on the first attack die adds 2 damage before mitigation.

A centered scene prompt holds the current combat actions, including incoming
defenses and follow-up rolls. Message-only outcomes use Dice Result Duration
and can be dismissed by tapping outside. Block resolves with hidden dice and
reports the actual Health loss. Stealth is visible as unavailable because
combat does not yet offer a Stealth action.

New naturally discovered looters and muggers open with Roll Initiative,
Flee, and Stealth. Opening Flee uses the existing escape rules. Stealth
uses its rating plus exploding d10 against 5 plus the enemy's Notice.
Success allows exploration for the rest of the visit. Returning opens
the encounter again with its saved Health. A failed escape or Stealth
check starts initiative. Forced ambushes keep their existing surprise
sequence.

In character creation, the Points Left counter and Create Character stay
with the section tabs while scrolling. Tap a Boon or Bane to read its details
and see the signed point change before selecting or removing it. Choose the
Starter Kit under Inventory. Create Character is always an explicit action,
with a confirmation when points remain.

Neighborhood Watch player turns display current Health and the equipped
weapon above the combat controls. Adversaries use a defense base of 2
and players use 5. New characters start with three Food and three Water.
Search spends one attempt on a d10 roll against TN 4. A success rolls once
on the location or authorized area's weighted loot table. Beating the TN by
5 adds one unit to a stackable find. Found Food and Water fill the pack
as space allows. If hungry or thirsty, the character consumes one matching
ration from the find first. Excess stays in the scene.

The exploration Dashboard groups exits, Search, Inventory, and View Map.
Settings offers Text and Icons modes. The Scene Log starts collapsed and keeps its
open or closed state as you travel. Search results appear in a Scene Prompt and are recorded in
the log.
