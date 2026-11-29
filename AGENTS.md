# Saarthi engineering instructions

Saarthi is a hospital-expense and recovery companion for families: “No Family Fights Alone.” Existing `Saarthi` names are legacy code, cookie, API, and configuration identifiers; do not rename them as part of unrelated work.

## 1. Workflow

1. Read this file and inspect the relevant routes, callers, schemas, models, tests, configuration, and product documents before changing behavior.
2. Read any skill named by the user and any clearly needed supporting skill.
3. Ask a focused question only when repository evidence cannot resolve a decision that materially changes behavior or scope.
4. For implementation work, write a focused prompt in `prompts/` with the goal, scope, acceptance criteria, and checks. Ask: “I prepared the implementation prompt at `prompts/<name>.md`. Good to execute?”
5. Implement only after approval. Keep the diff within the approved scope; do not bundle unrelated refactors.
6. Run relevant checks and give the exact commands and results. Distinguish local checks from browser, device, partner, or deployment verification that was not performed.

## 2. Product

Help patients, caregivers, and families prepare for hospital costs, understand likely coverage, reduce avoidable expenses, fund a gap safely, and follow up on a claim. The current app is a working prototype/demo; it does not decide claims or provide medical care.

In scope: the family coverage vault; case setup and document text upload; deterministic room-cost estimates, deduction checks, and funding gap ladder; discharge timers and user-triggered escalation; simulated loan and recovery/prepayment calculations; consent and privacy controls; SOS and debt-safety tools; and the existing optional AI, voice, SMS, and hash-anchoring adapters.

Out of scope unless separately authorized and designed: real payments or loan origination, lender underwriting or credit decisions, insurer/TPA decisions, medical diagnosis or treatment advice, integrations with live insurance/hospital/financial partners, and autonomous external messages, payments, borrowing, or other actions. Never present a demo calculation, sample extraction, or simulated offer as a confirmed partner decision.

## 3. Architecture

- `app/` contains the Next.js App Router UI. Pages gather user input and display API results; SWR manages client-side fetching and revalidation. Shared layout, auth, API helpers, and UI components live in `components/` and `lib/`.
- Next.js rewrites same-origin `/api/*` requests to FastAPI using `SAARTHI_BACKEND_URL`. Keep browser requests on this path; do not create a second API implementation in Next.js.
- `backend/app/api/routes/` owns HTTP orchestration and authenticated ownership checks. `schemas/` validates request data, `core/` holds deterministic rules/security/privacy engines, `services/` holds optional external adapters, and `db/` holds SQLAlchemy models and persistence.
- Python rules own money calculations and decision ordering. AI may extract, explain, or draft from supplied evidence; it must not calculate authoritative amounts or make insurer, lender, or medical decisions.
- `backend/app/db/` defaults to SQLite and supports `DATABASE_URL` configuration. Keep database access and third-party calls server-side.

## 4. Tech stack and don'ts

- Frontend: pnpm workspace, Next.js 16 App Router, React 19, TypeScript 5.7, Tailwind CSS 4, Base UI primitives, SWR, and the existing local components in `components/ui/`.
- Backend: Python, FastAPI, Pydantic 2, SQLAlchemy 2, and SQLite by default. Backend dependencies are pinned in `backend/requirements.lock`; Python tests use pytest.
- Existing optional backend adapters: Vercel AI Gateway-compatible model calls, ElevenLabs speech, Twilio SMS, and Ethereum Sepolia hash anchoring. They are configured with backend settings/environment and may fall back to demo behavior when unavailable.
- Reuse installed packages and local components. Do not add another frontend/backend framework, ORM, database, component system, state library, or API client for a small feature. Do not call partner or AI services directly from the browser.
- Do not use an LLM for arithmetic, invent policy terms, or add routes, tables, providers, or configuration “for later.” Keep current API and stored-data compatibility unless the approved prompt includes a migration.

## 5. Data model and save requirements

SQLAlchemy entities are defined in `backend/app/db/models.py`:

- `User` owns `VaultMember` and `Case` records and stores account, role, language, password hash, and optional consented profile data.
- `Case` owns `Document`, `Calculation`, and its optional one-to-one `LoanAndRecovery` record. Cases carry the patient, hospital, diagnosis, journey stage, and timer timestamps.
- `Document` stores document type, redacted text, masked-field metadata, extracted fields, and hashes/optional transaction hash. The current API accepts text, not raw PDF/image uploads.
- `LoanEntry`, `RejectionRecord`, `HarassmentLog`, and `SosPlan` are user-scoped debt-safety, rejection, incident, and SOS records.
- `ConsentGrant` and `PrivacyAuditLog` track purpose, grant/revocation time, processing/sharing events, and optional hash anchors.

Every record must be associated with the authenticated owner directly or through an owned case. Filter direct user-owned queries by `user_id`; verify case ownership before reading or mutating child records. Use the existing Pydantic request schema for each save. For example, registration needs a valid name, email, and password; a vault member needs `member_name`; a case needs `patient_name`; a document needs an allowed `doc_type` and text; estimates/audits need their validated bill inputs; and loan calculations need positive principal and valid APR/tenure. Do not let model defaults stand in for required user input. Persist optional profile details only when the user opts in.

## 6. API contracts

The FastAPI routers are mounted under `/api`. Preserve these current methods and paths; update the frontend caller and schema together if an approved task changes a contract.

- Auth: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/profile`.
- Cases and documents: `GET|POST /api/cases`, `GET|DELETE /api/cases/{case_id}`, `POST /api/cases/{case_id}/documents`, `GET /api/cases/{case_id}/documents/{doc_id}`, `POST /api/cases/{case_id}/timers`, `POST /api/cases/{case_id}/timers/{timer_type}/alert`.
- Case journey: `POST /api/cases/{case_id}/estimate`, `POST /api/cases/{case_id}/audit`, `POST /api/cases/{case_id}/gap-ladder`, `POST /api/cases/{case_id}/loan`, `POST /api/cases/{case_id}/loan/prepay`, `POST /api/cases/{case_id}/recovery/simulate`, and `POST /api/cases/{case_id}/appeal`.
- Vault: `GET|POST /api/vault/members`, `DELETE /api/vault/members/{member_id}`.
- Privacy: `GET /api/privacy/logs`, `GET /api/privacy/consents`, `POST /api/privacy/consents`, `POST /api/privacy/wipe`, `GET /api/privacy/ai-calls`.
- Saathi assistant: `POST /api/saathi/ask`, `GET /api/saathi/voice-status`, `POST /api/saathi/speak`, `POST /api/saathi/listen`.
- SOS: `POST /api/sos/assess`, `POST /api/sos/execute`.
- Rejection shield: `POST /api/shield/score`, `GET|POST /api/shield/rejections`.
- Debt safety: `GET /api/debt/overview`, `POST /api/debt/loans`, `DELETE /api/debt/loans/{loan_id}`, `POST /api/debt/harassment`, `GET /api/debt/grievance`.
- Health check: `GET /health`. FastAPI `/docs` is disabled in production.

## 7. Security and privacy

- Never expose JWT signing secrets, AI Gateway keys, Twilio credentials, ElevenLabs keys, Sepolia keys, or database credentials to the browser or a `NEXT_PUBLIC_*` variable. Configure them on the backend and never commit them. Development may use the ignored generated `backend/.jwt_secret` fallback; deployment secrets belong in the environment/secret manager.
- Authentication uses the legacy `saarthi_token` HttpOnly cookie; the API also accepts bearer credentials. Preserve secure production cookie settings, auth rate limiting, validation handling, security headers, and no-store responses. Do not copy tokens into local storage.
- Treat all health, insurance, and financial data as sensitive. Scope every read/write to the current user and owned case. Do not log raw credentials, source document text, or unnecessary personal data.
- The document path records purpose consent and an audit entry, masks detected PII before document text is sent to the AI gateway, and supports a user-selected `keep_fields` list. Regex masking is incomplete; minimize outgoing data and do not treat this as complete redaction. Review every other external-service payload for unnecessary personal data. If image/PDF processing is added, redact the actual file content before external sharing.
- Preserve user review of extracted terms and generated drafts, consent/revocation records, deletion behavior, and the distinction between demo and live service results. A recorded consent is not a substitute for checking that the requested purpose is authorized.
- `/api/privacy/wipe` currently deletes cases and their child records, privacy audit logs, and consent grants; it does not delete the account or standalone debt, rejection, harassment, and SOS records. Do not describe it as full-account erasure unless that behavior is implemented and tested.
- Never initiate a payment, loan, claim submission, or external message without the explicit user action supported by the approved scope. New regulated or partner-facing behavior needs a separate product/security review.

## 8. Code standards

Use small functions, explicit TypeScript/Python types, Pydantic validation at API boundaries, and the existing code organization. Keep money and eligibility calculations deterministic, traceable to input evidence, and covered by focused pytest tests when behavior changes. Reuse existing UI/API helpers; preserve accessible labels, keyboard behavior, and clear loading/error states. Avoid unrelated formatting, abstractions, and dependencies. There is no frontend test script currently; do not claim browser behavior was verified by a build alone.

## 9. When in doubt

Choose the smallest safe behavior already supported by the demo, label simulated or uncertain results, and explain the source for policy or regulatory claims. Ask before expanding into live integrations, regulated decisions, new data collection, or external actions.
