# Fix prepayment request and calculation copy

## Goal

Fix the early-prepayment request validation error and use polished, accurate calculation language instead of user-facing “simulate/simulation” labels.

## Scope

- In `app/(app)/case/[id]/cover/page.tsx`, send `after_emi` (the field required by backend `PrepayIn`) instead of `prepay_month`, preserving month 2 behavior.
- Rename the page's client handler to `calculatePrepayment` and update its button callback.
- Replace user-facing simulate/simulation wording in the cover and estimate pages with clear estimate/calculate language. Keep results framed as estimates based on the entered APR, tenure, recovery amount, and month; do not imply an approved loan or an actual payment.
- Preserve backend routes, schemas, and deterministic calculation logic.

## Acceptance criteria

- `POST /api/cases/{case_id}/loan/prepay` receives `prepay_amount` and `after_emi` and matches `PrepayIn`.
- The cover and estimate pages have no user-facing “simulate”, “simulation”, or “simulated” wording.
- Existing user-entered assumptions and month-2 prepayment behavior remain unchanged.
- No backend/API changes or unrelated UI edits.

## Checks

- Verify the request fields against `backend/app/schemas/schemas.py`.
- Search the two scoped pages for remaining simulate/simulation labels.
- Run the available frontend typecheck/build and focused backend tests as feasible; report inherited merge-conflict blockers separately.

## Approval gate

Do not change application code until the user approves this prompt.
