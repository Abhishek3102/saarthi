# Build the Saarthi repository AGENTS.md

## Objective

Replace the placeholder root `AGENTS.md` with accurate, concise engineering instructions for Saarthi, the hospital-expense and recovery companion whose promise is “No Family Fights Alone.” Treat “Saarthi” as the canonical product name; retain existing “Saarthi” spellings only when referring to code, API, cookie, or configuration identifiers that have not been renamed.

## Scope

This is a documentation-only change. Update the root `AGENTS.md` to describe the existing application and its intended boundaries, using the current repository as the source of truth for implementation details and the two product idea documents for product intent:

- `Paytm Hackathon Track 2 Idea Blueprint.docx`
- `paytm ideas.docx`

Cover these standard sections: workflow; product summary with in-scope and out-of-scope behavior; architecture; current tech stack and technologies/patterns to avoid; data model and save requirements; current API contracts; security; code standards; and a fallback rule for uncertainty.

Document the implemented web and API layers, deterministic financial engines, persistence, current model/entity families, current `/api` route families and methods, auth and ownership boundaries, privacy/consent behavior, and optional service adapters. Clearly distinguish existing behavior and demo simulations from future product ideas. Do not invent routes, models, integrations, or production guarantees.

## Constraints

- Do not change application code, tests, dependencies, configuration, API behavior, or product documents.
- Do not rename legacy `Saarthi` identifiers.
- Keep the instructions direct and small enough to guide future implementation without repeating the full idea documents.
- State that real payments, lender underwriting, insurer decisions, medical advice, live partner integrations, and autonomous external actions are out of scope unless separately authorized and designed.
- Preserve the existing approval-first workflow: inspect the relevant implementation, prepare a focused implementation prompt, get explicit approval, implement, run appropriate checks, and report exact verification steps.

## Acceptance criteria

1. Root `AGENTS.md` contains all requested standard sections and names Saarthi as the canonical product.
2. Stack, models, and API route families match the current repository; descriptions distinguish present demo behavior from proposed future integrations.
3. Security guidance covers server-side secrets and third-party calls, authenticated user ownership, PII minimization/redaction, and consent/audit expectations.
4. No template placeholders remain in the finished `AGENTS.md`.
5. The only changed files are `prompts/build-agents-md.md` and `AGENTS.md`.

## Verification

Review the final Markdown against the implementation and product documents, search for leftover template placeholders, and inspect the changed-file list. No application tests are needed for this documentation-only change.
