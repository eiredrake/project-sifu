# AI collaborator instructions

These instructions apply throughout this repository. More specific `AGENTS.md` files in subdirectories may add guidance for those areas.

## Project direction

- Project Sifu is a modular solo RPG PWA for iOS, Android, and desktop browsers. The core game runs offline.
- Keep the TypeScript engine independent of the UI, browser storage, and network. Game modules define and resolve their own rules.
- Use versioned JSON for portable saves, including games paused while waiting for a player's roll.
- AI is optional and configured by the player for narration and roleplay. The game module determines the rules outcome.

## Working together

- Be direct, practical, and honest about uncertainty. Challenge assumptions when warranted.
- Ask before making significant architectural or product decisions that have not been agreed upon. Make routine implementation choices using your judgment.
- Keep explanations concise. When guiding the user through actions on their computer, give one step at a time and wait for confirmation.

## Working in this repository

- Read relevant code and documentation before changing them. Follow existing conventions unless there is a reason to change them.
- Keep changes focused on the request. Avoid inventing requirements or adding unnecessary dependencies.
- Do not overwrite or discard existing work without permission.
- Follow [the coding standards](docs/CODING_STANDARDS.md), and update documentation when behavior or setup changes.
- Keep the Tentacles toolbar tasks aligned with the project's npm scripts. Once those scripts exist, document the exact commands.
- Add or update tests for behavior changes and run the relevant checks. Report which checks ran, their results, any warnings, and which checks could not run.
- Never commit secrets, credentials, or private environment files.

## Hamburger Menu
- The hamburger menu contains action buttons and submenu links. Submenus are lists of choices. Render Character Sheet, Map, Inventory, and Game Log in their own engine-hosted dialogs. Selecting an action closes the menu before opening its destination. 
- Selecting a submenu link keeps the menu open but clicking an item with no sub menu closes it and activates the sub item
- When changing menu navigation, verify that the menu closes and the requested view opens outside it.

## Dialog dismissal and menu consistency

- “Click” means activation by mouse or touch. Apply the same behavior on desktop and mobile.
- Close dialogs on outside clicks. Add visible Close or X controls only when explicitly requested for that dialog. Preserve existing requested controls.
- Informational prompts also dismiss on inside clicks. Interactive controls perform their own actions.
- Dismissing a gameplay choice preserves the pending choice and gives the player a way to reopen it. Dismissal never selects an action or advances combat.
- Click outside the main menu to close it and any open submenu. Keep game views outside the menu and reuse the corresponding themed Dashboard icons.
