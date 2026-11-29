# Test Files for Saarthi Document Upload & OCR

These sample files are ready for testing all document types in the Saarthi application.
Location: `test_files/`

---

## 1. Policy Document (`POLICY`)
- **File**: `test_files/1_policy_document.txt` (or `test_files/1_policy_document.pdf`)
- **Type to select in UI**: `Policy document`
- **What it tests**:
  - Extracts Sum Insured (Rs. 5,00,000)
  - Identifies Room Rent Limit (Rs. 5,000/day)
  - Identifies Proportionate Deduction clause and exemptions (medicines/implants exempt)
  - Identifies Pre-Existing Disease (PED) waiting period (36 months) and Co-pay terms (0% network)

---

## 2. Cost Estimate (`ESTIMATE`)
- **File**: `test_files/2_cost_estimate.txt` (or `test_files/2_cost_estimate.pdf`)
- **Type to select in UI**: `Cost estimate`
- **What it tests**:
  - Pre-admission hospital quotation for Laparoscopic Cholecystectomy (Rs. 1,69,000)
  - Higher room category chosen (Rs. 7,500/day vs Rs. 5,000 policy limit)
  - Feeds into the **Estimate** tab room simulator to project out-of-pocket penalties

---

## 3. Final Inpatient Bill (`FINAL_BILL`)
- **File**: `test_files/3_final_bill.txt` (or `test_files/3_final_bill.pdf`)
- **Type to select in UI**: `Final bill`
- **What it tests**:
  - Itemized deductions breakdown (Room rent excess, Surgery proportionate cut, Medicine cut, Consumables)
  - Feeds into the **Audit & appeal** tab where Saarthi flags the Rs. 16,000 medicine deduction as challengeable under IRDAI guidelines

---

## 4. TPA / Insurer Approval Letter (`APPROVAL_LETTER`)
- **File**: `test_files/4_approval_letter.txt` (or `test_files/4_approval_letter.pdf`)
- **Type to select in UI**: `Approval letter`
- **What it tests**:
  - Cashless authorization summary (Rs. 98,500 approved out of Rs. 1,66,000)
  - Explains deduction codes and triggers the Rejection Shield / Appeal generator

---

## 5. Personal Medical Loan Agreement (`LOAN_AGREEMENT`)
- **File**: `test_files/5_medical_loan_agreement.txt` (or `test_files/5_medical_loan_agreement.pdf`)
- **What it tests**:
  - Medical borrowing contract from QuickCredit NBFC (Rs. 1,50,000)
  - Identifies 28.5% APR interest, upfront deductions, and foreclosure lock-ins
  - Tests comparative analysis between insurance claim shortfall and high-interest borrowing liabilities
