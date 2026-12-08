# Coding standards

Update these standards as the codebase and tooling develop.

## General

- Keep changes focused and prefer simple solutions that fit the existing design.
- Handle errors at appropriate boundaries and provide useful context.
- Avoid duplication when a shared abstraction makes the code easier to understand. Introduce abstractions when they solve an existing problem.

## Naming

- Use descriptive names for variables, parameters, functions, and classes. Use `index` or a specific name such as `inventoryIndex` for loop counters instead of `i`.
- Use `camelCase` for variables and functions and `PascalCase` for classes and types.
- Prefer verb phrases for functions, nouns for types, and names beginning with `is`, `has`, or `can` for booleans.

## Defensive coding

- Treat user input, imported saves, module data, and AI responses as untrusted. Validate full structures at the application's entry points.
- Use guard clauses at the start of each function to check every argument against its contract before changing state or calling other functions.
- Throw promptly on invalid arguments. Use `TypeError` for a wrong type and `RangeError` for a numeric value outside the accepted range. Include the parameter name and expected constraint in the error message.
- Catch errors at the UI or import boundary. Give the player a clear message and preserve their existing game.

## Readability

- Use two-space indentation and aim for roughly 100 characters per line. Keep simple calls and expressions on one line when they fit.
- Use early returns and throws to avoid unnecessary nesting.

## API documentation

- Document every class, function, and method with a `/** ... */` comment suitable for API documentation generation. Explain what it does and use comments to clarify intent or explain decisions that the code alone cannot convey.
- Use `@param` to document each parameter's purpose and any applicable units, valid ranges, and handling of `null`, `undefined`, `NaN`, and infinity.
- Use `@returns` where applicable and `@throws` for exceptions callers can encounter.

## TypeScript

- Enable strict TypeScript checking.
- Prefer explicit types at public boundaries and let TypeScript infer obvious local types.
- Prefer `unknown` for unvalidated input and narrow it before use. Avoid `any` when a safer type or a generic will work.
- Check numeric constraints explicitly. A value typed as `number` may be nonfinite, fractional, or outside the range of a valid die roll.
- Follow the repository's formatter, linter, and TypeScript configuration once those are established.

## Game engine

- Return explicit results for normal game failures. Throw exceptions for invalid arguments.
- Pass in rolls and time where needed so the same state and inputs produce the same result.

## Verification

- Add or update unit tests for new behavior and changed rules. For bug fixes, add a regression test that reproduces the bug before the fix when practical.
- Cover normal cases, relevant boundaries, and invalid inputs. Test that rejected input leaves game state intact. Pass fixed rolls and times into engine tests so results are repeatable.
- Once the test runner exists, run focused tests during development and the full suite before handoff. Configure the npm `test` script to run the full suite for the Tentacles **Run Tests** toolbar task.
- Run relevant builds, type checks, and lint checks when available. Report which checks ran and their results, plus any warnings or checks that could not run.
- Document setup and behavior changes alongside the implementation.

## Warnings

- Builds, type checks, lint, and tests should finish with zero warnings. Fix the underlying cause of each warning.
- When a warning must be suppressed, scope the suppression narrowly and document why it is safe.
- Flag warnings outside the project's control and explain what would resolve them.
