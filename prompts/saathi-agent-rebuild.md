# Saathi Agent Rebuild — Implementation Prompt

**Goal:** Fix every discovered bug in the Saarthi assistant (Saathi) and add
agentic action routing so the assistant can answer questions AND trigger real
in-app navigations, calculations, and summaries — without ever computing money
itself.

---

## Bugs to fix

### Backend — `backend/app/api/routes/saathi.py`

1. **Reply field `answer` → `reply`**: The `/ask` endpoint returns
   `{"answer": ..., "mode": ...}` but the drawer types expect `{reply, mode}`.
   Fix: rename the backend key to `reply` for consistency.

2. **Add intent/action routing in `/ask`**: After getting the Gemini text reply,
   also call a lightweight intent classifier that returns a structured `action`
   the UI can execute. Actions allowed:
   - `navigate` — route user to a page
   - `summarise` — summarise the latest calculation result inline
   - `none` — text answer only

3. **Case context must include bill line_items and deductions** so Saathi can
   quote them verbatim.

### Frontend — `components/saathi-drawer.tsx`

4. **Fix `res.reply` field usage** — align with renamed backend field.

5. **Fix case_id extraction** — current regex only matches `/case/CASEIDDIRECT`.
   The URL format is `/case/[id]/upload`, `/case/[id]/estimate` etc.
   Fix: `pathname.split('/')[2]` after checking `pathname.startsWith('/case/')`.

6. **Auto-scroll to latest message** — add a `useEffect` on `messages` to
   scroll `messagesEndRef` into view.

7. **Add quick-action suggestion chips** on empty state — 4 chips hardcoded:
   - "What's my room rent limit?"
   - "What deductions can the insurer make?"
   - "Show my funding gap"
   - "Start the discharge timer"

8. **Action routing in UI** — when backend returns `action.type === 'navigate'`,
   call `router.push(action.href)` and show a small inline confirmation badge.

9. **Show mic button only if voiceAvailable === true** — fix the condition that
   always renders it.

10. **Listen button on message** — only show if `voiceAvailable`.

### Backend — `backend/app/services/gemini_service.py`

11. **Add `saathi_intent()` function** — a small structured JSON call that
    takes the user question and returns `{type, href?, reason}`. Types:
    - `navigate` with `href` for navigable pages
    - `summarise` for data already in context
    - `none` for free-text answer

---

## Acceptance criteria

- Sending "what you can do" returns a text reply (not undefined/blank).
- Sending "go to estimate" returns `navigate` action and the drawer shows a
  "Taking you to Estimate →" chip + calls router.push.
- Messages auto-scroll.
- Quick chips appear on empty state and clicking them sends the question.
- `res.reply` is defined on every response (no more undefined displayed).
- TypeScript compiles with 0 errors (`pnpm exec tsc --noEmit`).
- Backend tests still pass (`pytest backend/tests -q`).

---

## Scope

Write scope: `components/saathi-drawer.tsx`, `backend/app/api/routes/saathi.py`,
`backend/app/services/gemini_service.py`. No other files unless a type import
needs updating.
