# Coding standards

These are starting principles, not a substitute for project-specific decisions. Add concrete conventions here as the codebase and tooling develop.

## General

- Write clear, maintainable code and use descriptive names.
- Keep changes focused and prefer simple solutions that fit the existing design.
- Handle errors at appropriate boundaries and provide useful context.
- Avoid duplication when a shared abstraction makes the code easier to understand; do not introduce abstractions prematurely.
- Add comments to explain intent or non-obvious decisions, not to repeat the code.

## TypeScript

- Prefer explicit types at public boundaries and let TypeScript infer obvious local types.
- Avoid `any` when a safer type, `unknown`, or a generic will work.
- Validate untrusted input at the application boundary; TypeScript types do not validate runtime data.
- Follow the repository's formatter, linter, and TypeScript configuration once those are established.

## Verification

- Test meaningful behavior and edge cases appropriate to the change.
- Run the relevant tests, type checks, and lint checks when available.
- Document setup and behavior changes alongside the implementation.
