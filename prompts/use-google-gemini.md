# Use Google Gemini directly from the backend

## Goal

Replace the current Vercel AI Gateway-compatible HTTP calls with Google's official `google-genai` Python SDK and the Gemini Developer API. Use `gemini-3.5-flash-lite` as the default model. The user will supply their own API key locally; do not ask them to paste it into chat.

## Scope

- Keep the existing service API (`gateway_available`, `extract_policy`, `extract_bill`, `draft_appeal`, `saathi_reply`) and all existing route response fields/callers compatible.
- Read the key from backend environment variable `GEMINI_API_KEY`; read the model from `GEMINI_MODEL`, defaulting to `gemini-3.5-flash-lite`.
- Use `google-genai` asynchronously from FastAPI. Preserve JSON-schema-constrained document extraction, text generation for appeal and Saathi, timeouts/error fallback behavior, and `None` fallback when credentials/API calls are unavailable.
- Preserve PII masking-before-call, existing prompts and safety boundaries: the model extracts/explains/drafts only; deterministic Python rules remain authoritative for amounts and decisions.
- Add and pin the official SDK in `backend/requirements.lock`; update `backend/.env.sample` with the new variable names and model. Do not put a real key in tracked files. Do not expose credentials in frontend configuration.
- Add focused tests that mock the SDK and verify model/config usage, JSON extraction parsing, text output, and graceful missing-key/API-error fallback without network calls.
- Do not rename existing route fields or unrelated gateway-named compatibility identifiers unless required to keep behavior accurate.

## Acceptance criteria

- All current AI service callers continue to work without route/API contract changes.
- The SDK is configured from server-side environment only and uses the requested model by default.
- Structured extraction still enforces the existing schemas, and malformed/empty responses safely use existing fallback behavior.
- No API key is printed, logged, committed, or exposed to the browser.
- The tracked environment sample contains placeholders only, not credentials.

## Checks

- Run focused AI service tests and the backend test suite.
- Run `pip check` in `backend/.venv` after installing the pinned dependency.
- Review changed-file diff and search for stale Vercel gateway configuration references; retain any deliberately preserved compatibility fields and explain them.
- Do not make a live Gemini request because the user has not yet supplied/configured a key.

## Approval gate

Do not modify application code or install packages until the user approves this prompt.
