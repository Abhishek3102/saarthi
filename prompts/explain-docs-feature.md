# Document Explainer — Implementation Prompt

## Goal
Add a **Document Explainer** section to the Saarthi agent drawer: users upload
any PDF, image, or paste text (insurance policy, loan agreement, hospital bill,
debt agreement), and the AI explains it in simple terms with:
- Summary card
- Key terms table (term, plain-English meaning, risk level)
- Risk flags (highlighted)
- Points to watch
- Full chat history saved per user
- Export button (print/PDF, zero extra deps)

## Ponytail constraints
- Reuse `Document` model with `doc_type = "EXPLAIN"`, `extracted_json` stores analysis
- Reuse `Calculation` model with `kind = "explain_chat"` for saved Q&A
- Reuse `gemini_service._chat_json` for structured extraction
- Reuse existing `cases.py` file-upload + pypdf/OCR pattern for text extraction
- Reuse `apiFetch` on frontend
- Export = `window.print()` + `@media print` CSS — no jsPDF, no libraries
- No new DB collections, no new dependencies

## Backend changes

### 1. `backend/app/services/gemini_service.py`
Add `explain_document(text: str, doc_label: str) -> dict | None`:
- System: "You are Saarthi's document explainer. Explain in plain Hindi/English.
  Return JSON with: summary (string), key_terms (array of {term, meaning, risk:low|medium|high}),
  risk_flags (array of {flag, severity:low|medium|high, advice}), watch_points (array of strings),
  doc_type_guess (string)."
- Schema: enforce with Gemini JSON mode

Add `explain_followup(question: str, context_json: dict) -> str | None`:
- Simple _chat_text call with context

### 2. `backend/app/api/routes/explain.py` (new file, ~100 lines)
Endpoints (all authed via `get_current_user`):

- `POST /explain/analyze` — multipart: accepts file (PDF/image/text, max 10MB) or `text` field.
  - Extracts text: image → `gemini_service.ocr_image`, PDF → pypdf, text → direct
  - Calls `explain_document()`
  - Saves as `Document(doc_type="EXPLAIN", extracted_json={label, analysis, raw_text_len})`
  - Returns `{doc_id, label, analysis}`

- `GET /explain/history` — returns all user's EXPLAIN Documents, latest first, paginated (limit=20)

- `POST /explain/{doc_id}/ask` — follow-up question on a saved explanation
  - Loads the Document, calls `explain_followup(question, analysis)`
  - Saves as `Calculation(kind="explain_chat", input_json={question}, output_json={answer})`
  - Returns `{answer}`

- `GET /explain/{doc_id}/chats` — returns all Calculation records for doc_id kind=explain_chat

### 3. `backend/app/main.py` — add `explain` router

## Frontend changes

### 4. `app/(app)/explain/page.tsx` (new page)

Sections:
1. **Upload area** — drag-drop or choose file, or paste text. Document label input.
   Reuse existing dropzone style from upload page.
2. **Analysis result** — shown after upload:
   - Summary card (green-tinted)
   - Key terms table: term | plain meaning | risk badge (green/amber/red)
   - Risk flags: each in a colored banner (amber/red)
   - Watch points: numbered list
3. **Follow-up chat** — message thread with the same message style as saathi-drawer.
   Each message has an Export button (print icon, calls `window.print()`).
4. **History sidebar / list** — previous explained documents, click to reload analysis.

Export: wrap the analysis section in `<div id="export-section">`, add:
```css
@media print { body > *:not(#export-section) { display: none } }
```
Export button = `<button onClick={() => window.print()}>Export PDF</button>`.

### 5. `components/app-shell.tsx` — add "Explain Docs" to NAV array

## Acceptance criteria
- Uploading a PDF or pasting text returns analysis with summary + terms table + risks
- Follow-up question on a saved doc returns a grounded answer
- All explain docs visible in history list
- Export button opens browser print dialog showing only the analysis
- TypeScript compiles with 0 errors
- 24 pytest still pass (new route uses same pattern, no new test breakage)

## Scope
Write: `backend/app/services/gemini_service.py`, `backend/app/api/routes/explain.py`,
`backend/app/main.py`, `app/(app)/explain/page.tsx`, `components/app-shell.tsx`.
