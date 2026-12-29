# Workflow

Do the whole task yourself. Do not use subagents. Work in three passes:

1. Write the production code.
2. Add tests for the change.
3. Review pass: run `git diff` and read the new files. Check the full diff against the checklist below, list each problem with the file and line, then fix every problem.

Finish only when `npm run check` passes. End with a short summary of what changed.

## Checklist

1. Follow the existing module layout: schema (zod plus types), repository, routes. Register routes in `src/routes.ts`. Reuse existing helpers and error classes. Do not introduce new patterns.
2. Validate all input at the boundary with zod and throw `ValidationError`. Errors keep the shape `{ error: { code, message, details } }` through `AppError` subclasses.
3. Money is integer cents only. Never use floating point arithmetic for money.
4. Strict TypeScript: no `any`, no non-null assertions. Respect `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`.
5. Use precise status codes: 201 create, 400 validation, 404 missing resource, 409 conflict, 422 valid request that is semantically rejected. When a spec lists the order of checks, apply them in that order.
6. State changes: check and update in one synchronous step. Think about retries, duplicates and concurrent requests. Never expose storage details such as ids or indexes in a public contract.
7. Tests: for each endpoint cover success, every validation failure, boundaries (minimum, maximum, one past each), 404 and conflicts. Assert status and error code. Tests must be independent.
8. Keep diffs small and do not touch unrelated files. Run `npm run check` and fix everything before finishing. End with a short summary of what changed.
