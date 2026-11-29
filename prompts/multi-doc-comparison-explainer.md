# Implementation Plan: Unified Multi-Document Analysis & Comparison

**User Request**:
When multiple documents are uploaded, all analysis must happen in **one shared chat/view**, providing:
1. An individual structured analysis for each uploaded document.
2. An automatic multi-document cross-comparison (e.g. comparing Policy vs. Estimate vs. Final Bill vs. Approval Letter, or comparing multiple loan/insurance policies side-by-side).
3. A unified follow-up chat that understands all uploaded documents simultaneously and can answer comparison questions.
4. Robust local extraction and fallback when external AI gateway credentials have enterprise/policy restrictions.

---

## 1. Architecture & Design

### A. Backend (`backend/app/services/gemini_service.py` & `backend/app/api/routes/explain.py`)
1. **Multi-Doc Comparison Endpoint**:
   - `POST /api/explain/analyze-bundle`:
     - Accepts multiple files or multi-doc payloads.
     - Runs `OCRia-nano` on each file locally to extract text.
     - Performs per-document structured extraction: summary, key terms, risk flags, watch points.
     - Performs cross-document comparison:
       - Match matrix (e.g., claimed amount vs estimated vs approved, policy coverage gaps).
       - Inconsistencies & red flags across documents.
       - Joint actionable advice.
     - Includes a resilient local/deterministic analyzer fallback so that even if Gemini returns 403 (Organization Policy Forbidden), the user gets full structured breakdown and comparison without failing.
2. **Unified Follow-up Chat**:
   - `POST /api/explain/{bundle_id}/ask`: Follow-up Q&A that references all documents in the bundle.
   - `GET /api/explain/{bundle_id}/chats`: Retrieves conversation turns for the multi-doc session.

### B. Frontend (`app/(app)/explain/page.tsx`)
1. **Unified Results View**:
   - **Executive Comparison Card**: Side-by-side matrix of all uploaded documents (Key figures, Coverage/Billed, Discrepancies, Net Risk).
   - **Accordion / Document Cards**: Per-document analysis cards (Summary, Key Terms table, Risk Flags).
   - **Unified Chat Workspace**: Single conversational interface on the right/bottom that has the complete context of all uploaded documents.
   - **Export PDF**: Single export button that compiles the full multi-document report (individual breakdown + comparative matrix) into a printable PDF layout.

---

## 2. Acceptance Criteria
- [ ] Uploading 2 or more files (e.g., `1_policy_document.pdf`, `2_cost_estimate.pdf`, `3_final_bill.pdf`) processes them in a single batch.
- [ ] Display shows:
  1. Individual breakdown for each document.
  2. A dedicated **Cross-Document Comparison** section highlighting discrepancies, coverage differences, and deductions.
- [ ] A single unified chat allows questions like *"Compare what is covered in the policy vs what the hospital charged"* and responds using context from all files.
- [ ] Works cleanly with local `OCRia-nano` and degrades gracefully if `GEMINI_API_KEY` encounters API policy blocks.
- [ ] Export PDF exports the unified comparative report.
- [ ] `tsc --noEmit` passes with 0 errors.
- [ ] Pytest test suite passes.

---

## 3. Scope of Edits
- `backend/app/api/routes/explain.py`
- `backend/app/services/gemini_service.py`
- `app/(app)/explain/page.tsx`
