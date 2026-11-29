# Saarthi — Your Family's Medical Finance Companion

**Saarthi** (सारथी — *charioteer, guide*) is a full-stack web application that guides Indian families through the financial chaos of a hospitalisation: what the insurer will actually pay, what the family will owe, how to avoid the debt trap, and what to do when money runs out — with every rupee computed by a **deterministic, auditable rules engine**, never by an AI guess.

---

## Table of Contents

1. [The Problem](#the-problem)
2. [Unique Selling Points (USPs)](#unique-selling-points-usps)
3. [Tech Stack](#tech-stack)
4. [High-Level Design (HLD)](#high-level-design-hld)
5. [Low-Level Design (LLD)](#low-level-design-llD)
6. [User Workflows](#user-workflows)
7. [Project Structure](#project-structure)
8. [Running Locally](#running-locally)
9. [Environment Variables](#environment-variables)
10. [Deployment](#deployment)

---

## The Problem

When a family member is hospitalised in India, three clocks start ticking at once:

- **The claim clock** — cashless discharge must happen within 2 hours (planned) / 1 hour (emergency); reimbursement within 15–45 days. Miss a window and the family pays out of pocket.
- **The bill clock** — room-rent proportionate deductions, non-payable items, and co-pays silently inflate the final bill far beyond what the family expected.
- **The debt clock** — families fall into digital-loan debt traps (25%+ effective APR apps) precisely when they are most vulnerable, and face recovery harassment.

Existing tools are either insurer-side (adversarial to the family), generic calculators (no policy context), or AI chatbots that **hallucinate rupee amounts**. Saarthi fixes this by separating *computation* (deterministic code) from *explanation* (AI).

---

## Unique Selling Points (USPs)

| # | USP | How it works |
|---|-----|--------------|
| 1 | **AI never computes money** | Every rupee figure comes from a deterministic rules engine (`rules_engine.py`) encoding IRDAI 2024/2025 guidance. The LLM only *explains* engine output — it cannot invent amounts. |
| 2 | **Room-rent proportionate deduction simulator** | The only consumer tool that shows, line-by-line, which bill categories get proportionately cut when the chosen room exceeds the policy limit — and which are protected (consumables, implants, doctor fees at treating rates). |
| 3 | **Rejection Shield** | A pre-claim defence scorer plus a **crowd-sourced rejection registry** — families see the top rejection reasons for their hospital/policy profile *before* filing, not after. |
| 4 | **Debt Safety Radar** | RBI Digital Lending Directions 2025 encoded as guardrails: APR reality-check, debt-to-income ceiling, harassment log, and a one-click RBI-format grievance letter. |
| 5 | **Money SOS** | A one-button financial emergency assistant with **real eligibility logic** for government/charitable relief (RPM, CMRF, PM-NKAY, hospital charity wards), not a link dump. |
| 6 | **Voice-first, Hindi-first Saarthi** | Ask-by-voice (ElevenLabs Scribe STT) and spoken answers (ElevenLabs multilingual TTS, Indian female Hindi voice) for elderly users and Hindi speakers. The assistant replies in the user's language — Hindi in Devanagari or English. |
| 7 | **Privacy Shield with audit trail** | On-device PII masking preview, granular consent grants, a complete privacy audit log, AI-call transparency log, and a true **one-click data wipe**. |
| 8 | **Tamper-evident document anchoring** | SHA-256 fingerprints of key documents anchored on Ethereum Sepolia — proof the insurer saw exactly what the family uploaded. |
| 9 | **Graceful degradation everywhere** | Every external service (Document AI, OCR fallback, Gemini, ElevenLabs, Cloudinary, blockchain) has an offline fallback. The app works without any premium API key — features just get simpler. |
| 10 | **Persona-aware guidance** | Pre-coded, transparent user segmentation (not a black box) that tunes tone, urgency and next-best-action for each family. |

---

## Tech Stack

### Frontend
| Layer | Technology |
|-------|-----------|
| Framework | **Next.js 16** (App Router, React 19, Turbopack) |
| Language | TypeScript |
| Styling | Tailwind CSS v4 + design tokens (`tokens.css`, `base.css`) |
| UI components | shadcn-style components on `@base-ui/react`, `lucide-react` icons |
| Data fetching | **SWR** (caching, revalidation, shared client state) |
| Auth (client) | Cookie-based session via same-origin API proxy |
| Voice | MediaRecorder API (mic capture) + HTML5 Audio (TTS playback) |

### Backend
| Layer | Technology |
|-------|-----------|
| Framework | **FastAPI** (Python, async) |
| Database | **MongoDB** (document store; `MongoSession` unit-of-work) |
| Auth | Session tokens, bcrypt password hashing, rate-limited login/register |
| OCR (primary) | **Google Document AI** — specialised pre-trained processors |
| OCR (fallback) | **OCRia-nano-1** via LiteParse — local CPU, zero credentials |
| LLM | Gemini via an OpenAI-compatible AI gateway (chat + vision OCR) |
| Voice | **ElevenLabs** — `eleven_multilingual_v2` TTS (disk-cached) + `scribe_v1` STT |
| File storage | **Cloudinary** (optional; unique per-case public IDs) |
| Blockchain | Ethereum **Sepolia** anchoring (tamper-evident hashes) |
| SMS alerts | Pluggable notify service |

### Infrastructure
| Concern | Choice |
|---------|--------|
| Frontend hosting | **Vercel** (Git-integrated, production branch `main`) |
| Same-origin API | Next.js rewrites proxy `/api/*` → FastAPI (no CORS exposure, first-party cookies) |
| Secrets | Environment variables only; never committed |

---

## High-Level Design (HLD)

### Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Browser (Family)"]
        UI["Next.js 16 App Router UI<br/>(Dashboard · Case Journey · Radar · SOS · Vault · Privacy)"]
        MIC["Mic (MediaRecorder)<br/>+ Audio playback"]
    end

    subgraph Edge["Vercel Edge"]
        RW["Rewrite proxy<br/>/api/* → backend<br/>(same-origin cookies)"]
    end

    subgraph BE["FastAPI Backend"]
        API["REST API Routers<br/>auth · vault · cases · journey · privacy<br/>saathi · sos · shield · debt"]
        ENGINES["Deterministic Engines<br/>rules · debt · shield · sos · persona"]
        SEC["Security layer<br/>sessions · bcrypt · rate limit"]
        PRIV["Privacy Shield<br/>masking · consent · audit · wipe"]
        BC["Blockchain anchor<br/>(Sepolia)"]
    end

    subgraph Data["Data & Files"]
        MDB[("MongoDB<br/>users · cases · documents<br/>calculations · loans · rejections<br/>sos plans · consents · audit logs")]
        CDN[("Cloudinary<br/>document files")]
        TS[("TTS disk cache")]
    end

    subgraph AI["AI & Voice Services"]
        GDAI["Google Document AI<br/>(OCR primary)"]
        OCRIA["OCRia local OCR<br/>(fallback)"]
        GEM["Gemini via AI gateway<br/>(explain · vision OCR)"]
        EL["ElevenLabs<br/>TTS multilingual_v2 · STT scribe_v1"]
    end

    UI -->|"fetch /api/*"| RW --> API
    UI --> MIC
    MIC -->|"webm blob"| API
    API --> SEC --> MDB
    API --> ENGINES --> MDB
    API --> PRIV --> MDB
    API --> BC
    API --> CDN
    API --> GDAI
    GDAI -.->|"unavailable"| OCRIA
    API --> GEM
    API --> EL --> TS
    EL -->|"mp3 / transcript"| UI
```

### Core HLD Principles

1. **Same-origin security boundary** — the browser only ever talks to the Next.js origin; the FastAPI backend is never exposed. Cookies stay first-party, no CORS surface.
2. **Compute/Explain separation** — the *rules engines* (pure Python, unit-tested) produce every number; the LLM layer receives engine output as JSON and only narrates it. This makes outputs auditable and reproducible.
3. **Journey-state machine** — every case lives in exactly one stage (`READY → KNOW → REDUCE → COVER → RECOVER`); each stage maps to one screen and one set of API calls, so the UI can never show a number the engine has not produced.
4. **Graceful degradation ladder** — Document AI → local OCR; Gemini → offline fallback quoting engine numbers; ElevenLabs → UI hides voice controls; Cloudinary → local storage. No single vendor outage breaks the product.
5. **Credit-conscious AI** — TTS responses are disk-cached keyed by `(voice, model, text)`; identical replays never spend credits twice. TTS input is capped per request.
6. **Privacy by construction** — masking happens in a preview the user controls; every AI call is logged in a transparency ledger; consent is granular and revocable; wipe is real deletion.

---

## Low-Level Design (LLD)

### Deterministic Engines (`backend/app/core/`)

| Engine | Responsibility | Key logic |
|--------|---------------|-----------|
| `rules_engine.py` | Claim math | IRDAI 2020 room-rent proportionate deduction: classifies every bill line into *protected* (never cut: consumables, implants, treating doctor fees), *proportionate-cut* (scaled by `policy_room_limit / actual_room_rent`), and *never-payable* categories; applies co-pay, deductibles, and caps; emits a full line-item schedule. |
| `debt_engine.py` | Debt Safety Radar | RBI Digital Lending Directions 2025 guardrails: effective-APR computation from app-loan terms, debt-to-income ceiling checks, risk tiers, pre-coded borrower rights card, harassment-log-driven grievance letter generation. |
| `shield_engine.py` | Rejection Shield | Scores a claim's pre-filing risk from policy terms + document completeness + hospital profile; maintains the rejection registry (`RejectionRecord`) for crowd-sourced reasons. |
| `sos_engine.py` | Money SOS | Encodes real eligibility rules for government/charitable relief schemes (Rajasthan RPM, CMRF, PM-NKAY, hospital charity wards); produces a concrete, executable `SosPlan` with steps, documents needed, and deadlines. |
| `persona.py` | Segmentation | Transparent, pre-coded scoring formulas (no ML black box) that classify the family into a guidance persona driving tone and next-best-action. |
| `blockchain.py` | Anchoring | SHA-256 document fingerprints written to Ethereum Sepolia; returns tx hash as tamper-evidence. |
| `privacy.py` | Privacy Shield | Indian honorifics + given-name heuristics for mask *preview* only; the user always sees and controls what is masked. |

### Data Models (`backend/app/db/models.py`)

| Model | Purpose |
|-------|---------|
| `User` | Account, profile, persona inputs |
| `VaultMember` | Family vault — members whose policies are tracked |
| `Case` | One hospitalisation event; carries `stage` (`READY/KNOW/REDUCE/COVER/RECOVER`), patient, hospital |
| `Document` | Uploaded policy/estimate/final-bill/approval letter; `doc_type`, extracted JSON, Cloudinary ID, content hash |
| `Calculation` | Immutable engine output per run (`kind`, `output_json` incl. line-item schedule) |
| `LoanAndRecovery` / `LoanEntry` | Digital-loan portfolio tracked by the Debt Radar |
| `RejectionRecord` | Crowd-sourced rejection registry entry |
| `HarassmentLog` | Recovery-agent harassment incidents (feeds grievance flow) |
| `SosPlan` | Executable emergency relief plan |
| `PrivacyAuditLog` / `ConsentGrant` | Privacy ledger and granular consents |

### API Surface (`/api/...`)

| Router | Endpoints (abridged) |
|--------|---------------------|
| `auth` | `POST /register`, `POST /login` (rate-limited), `POST /logout`, `GET /me`, `PATCH /profile` |
| `vault` | `GET/POST /members`, `DELETE /members/{id}` |
| `cases` | CRUD cases; `POST /{id}/documents` (JSON) & `/documents/file` (upload + OCR pipeline); `GET /documents/{doc_id}`; timers + timer alerts |
| `journey` | `POST /{id}/estimate`, `/{id}/audit`, `/{id}/gap-ladder`, `/{id}/loan`, `/{id}/loan/prepay`, `/{id}/recovery/simulate`, `/{id}/appeal` |
| `debt` | `GET /overview`, `POST /loans`, `DELETE /loans/{id}`, `POST /harassment`, `GET /grievance` |
| `shield` | `POST /score`, `POST/GET /rejections` |
| `sos` | `POST /assess`, `POST /execute` |
| `privacy` | `GET /logs`, `GET/POST /consents`, `POST /wipe`, `GET /ai-calls` |
| `saathi` | `POST /ask`, `GET /voice-status`, `POST /speak` (TTS mp3), `POST /listen` (STT upload) |

### Cross-cutting LLD decisions

- **Unit of work**: `MongoSession` wraps request-scoped DB access; engines are pure functions over fetched documents, so calculations are replayable.
- **OCR pipeline**: upload → MIME/type validation → Document AI processor → fallback OCRia → structured `extracted_json` stored on the `Document` → hash anchored on Sepolia for key docs.
- **Saarthi grounding**: `/saathi/ask` builds case context server-side (policy terms + all engine outputs, schedules stripped) and instructs the model to answer *only* from it; offline fallback quotes the latest engine numbers verbatim.
- **Voice caching**: `sha256(voice|model|text)` → `.mp3` on disk; `Cache-Control: private, max-age=86400`.
- **Frontend state**: SWR keys per resource; the Saathi drawer keeps an in-memory object-URL cache per spoken text.

---

## User Workflows

### 1. Onboarding & Family Vault
```
Register (phone/email + password, rate-limited) → Profile gate (family context, persona inputs)
→ Add Vault Members (each member's policies) → Land on Dashboard
```

### 2. Case Journey — the core loop
Every hospitalisation is a **Case** that moves through five stages:

```
READY ──► KNOW ──► REDUCE ──► COVER ──► RECOVER
 (prep)    (what     (shrink    (close     (repay /
            will      the        the        recover)
            we pay?)  bill)      gap)
```

- **READY** — create the case (patient, hospital), upload documents.
- **KNOW** — *Estimate*: engine computes expected insurer payout vs family out-of-pocket from the policy + estimate documents.
- **REDUCE** — *Audit*: line-by-line bill audit flags inflated/non-payable items; room-rent proportionate simulation shows exactly which lines get cut and how to avoid the cut (downgrade room for billable days).
- **COVER** — *Gap Ladder*: if a gap remains, a ranked ladder of options (top-up claim, hospital charity, SOS schemes, controlled borrowing) closes it.
- **RECOVER** — *Recovery simulation & appeal*: model loan repayment paths, prepay impact, and generate an appeal letter when the claim is underpaid.

### 3. Document Upload & OCR
```
Upload photo/PDF (policy, cost estimate, final bill, approval letter)
→ type validation → Document AI OCR (fallback: local OCRia)
→ structured extraction (patient, amounts, line items, dates)
→ user reviews/corrects extracted fields → stored + hashed → (key docs) anchored on Sepolia
```

### 4. Ask Saarthi (text or voice)
```
Tap "Ask Saarthi" → type a question OR tap Mic → speak (Hindi/English)
→ webm recording → ElevenLabs Scribe STT → transcript auto-sent
→ backend grounds the answer in THIS case's engine outputs
→ reply rendered in user's language → "Listen" plays it via ElevenLabs
   multilingual TTS (Indian female Hindi voice, disk-cached)
```

### 5. Debt Safety Radar
```
Add digital loans (amount, tenure, app) → engine computes effective APR + DTI
→ risk tier + guardrails shown → log harassment incidents
→ one-click RBI-format grievance letter → track loan payoff / prepay
```

### 6. Rejection Shield
```
Before filing: shield score from policy terms + document completeness
→ top rejection reasons for this profile (crowd-sourced registry)
→ fix gaps → file claim → (after outcome) contribute rejection record back
```

### 7. Money SOS
```
"I need money now" → assess: income, savings, urgency, hospital stage
→ engine matches real relief schemes by eligibility
→ executable plan: scheme applications, charity ward request, safe borrowing last
→ execute steps with deadlines
```

### 8. Privacy Control Room
```
View mask preview (names/IDs) → grant/revoke granular consents
→ inspect AI-call transparency log → inspect privacy audit log
→ one-click data wipe (true deletion)
```

---

## Project Structure

```
├── app/                        # Next.js App Router
│   ├── (auth)/                 # login, register
│   ├── (app)/                  # authenticated shell
│   │   ├── page.tsx            # dashboard
│   │   ├── case/[id]/          # upload · estimate · audit · cover · audit trail
│   │   ├── radar/              # Debt Safety Radar
│   │   ├── sos/                # Money SOS
│   │   ├── vault/              # family vault
│   │   └── privacy/            # privacy control room
│   ├── tokens.css, base.css    # design tokens & primitives
│   └── layout.tsx
├── components/                 # app-shell, saathi-drawer, rejection-shield,
│                               # profile-gate, ui/*
├── lib/                        # api client (SWR-friendly), auth context
├── next.config.mjs             # /api rewrite proxy + security headers
├── backend/
│   ├── app/
│   │   ├── api/routes/         # auth, cases, journey, debt, shield, sos,
│   │   │                       # privacy, saathi, vault
│   │   ├── core/               # rules, debt, shield, sos, persona engines;
│   │   │                       # blockchain, privacy, security, config
│   │   ├── services/           # gemini, elevenlabs, document_ai, ocria,
│   │   │                       # cloudinary, notify, sample_docs
│   │   ├── db/                 # MongoSession, models
│   │   └── seed/               # demo data
│   ├── tests/                  # engine unit tests
│   └── requirements.lock
├── test_files/                 # sample policy / estimate / final bill / approval letter
└── prompts/                    # design prompt history
```

---

## Running Locally

### Backend (FastAPI)
```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.lock
cp .env.sample .env            # fill in what you have; everything degrades gracefully
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Frontend (Next.js)
```bash
pnpm install
pnpm run dev                   # http://localhost:3000, proxies /api → :8000
```

### Tests
```bash
cd backend && pytest tests/
```

---

## Environment Variables

| Variable | Used by | Required? |
|----------|---------|-----------|
| `MONGODB_URI`, `MONGODB_DB` | Backend | Yes |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Saarthi voice (TTS/STT) | Optional — hides voice UI if absent |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Document storage | Optional |
| `SAARTHI_BACKEND_URL` | Next.js rewrite target | Defaults to `http://127.0.0.1:8000` |
| Gemini / AI gateway key | Saarthi answers, vision OCR | Optional — offline fallback |
| Google Document AI creds | OCR | Optional — falls back to local OCR |
| Sepolia RPC key | Blockchain anchoring | Optional |

See `backend/.env.sample` for the full annotated list.

---

## Deployment

- **Frontend**: Vercel, Git-integrated with production branch `main`. Every push to `main` produces a production deployment; PRs get preview deployments.
- **Backend**: deploy FastAPI to any always-on host (VM, container, Railway/Fly). Set `SAARTHI_BACKEND_URL` in the Vercel project to the backend's public HTTPS URL so the same-origin proxy keeps working in production.
- **Database**: MongoDB Atlas or self-hosted; set `MONGODB_URI` on the backend host.

---

## Design Philosophy

> **Deterministic money, humanised by AI.**

Families in a hospital crisis do not need another chatbot that guesses. They need numbers they can defend to an insurer's desk — and a warm voice that explains them in Hindi at 2 a.m. Saarthi's engines compute; Saarthi's voice comforts.
