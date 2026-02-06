# E2E Test Plan: Patient Form Fill

**GitHub Issue**: #7 - Need Testing for Patient View
**Base URL**: http://localhost:5173

---

## Execution Instructions

Use Playwright MCP tools (`browser_snapshot`, `browser_click`, `browser_type`, `browser_fill_form`).

**For each phase:**
1. Read the phase section below
2. Execute each test scenario using browser tools
3. Record PASS/FAIL for each test ID
4. Report issues found
5. Move to next phase

---

## Phase 1: Critical Path

**Goal**: Verify the complete happy path from link → submit

### PF-001: Valid Token Access
- Navigate to `/form/{valid-token}`
- **Expected**: Form loads, shows welcome/adoption screen or form

### SA-001: Welcome Screen
- On form with signature fields
- **Expected**: Welcome screen with "Get Started" or similar

### SA-002: Adopt Signature
- Click through welcome, reach signature adoption
- Draw/create signature, click adopt
- **Expected**: Signature saved, proceeds to initials or form

### SA-003: Adopt Initials
- After signature, reach initials adoption
- Type/draw initials, click adopt
- **Expected**: Initials saved, proceeds to form

### FI-001: Text Field
- Find a text input field on the form
- Type test value
- **Expected**: Value appears in field

### FI-002: Date Field
- Find a date field
- Enter or select a date
- **Expected**: Date populated

### FI-003: Checkbox
- Find a checkbox field
- Click to toggle
- **Expected**: Checkbox state changes

### FI-004: Radio Group
- Find a radio button group
- Select one option
- **Expected**: Option selected, others deselected

### FI-005: Signature Field
- Find a signature field on form
- Click/tap to apply adopted signature
- **Expected**: Signature appears in field

### FI-006: Initials Field
- Find an initials field on form
- Click/tap to apply adopted initials
- **Expected**: Initials appear in field

### RV-001: Missing Required Field
- Leave at least one required field empty
- Click Submit/Next
- **Expected**: Toast shows "required field missing", scrolls to field

### RV-002: Red Highlight
- After validation fails
- **Expected**: Empty required fields have red border/highlight

### FS-001: Successful Submit
- Fill all required fields
- Click Submit
- **Expected**: Success screen appears

**Phase 1 Complete When**: Can navigate from link → adoption → fill fields → submit successfully

---

## Phase 2: Core Experience

**Goal**: Verify navigation, auto-save, and mobile UX

### DN-001: Multi-Document Navigation
- On a session with multiple documents
- Complete first document, click Next
- **Expected**: Moves to document 2, progress bar updates

### DN-002: Previous Document
- On document 2+
- Click Previous
- **Expected**: Returns to previous document with data intact

### DN-003: Page Indicator
- On multi-page PDF
- Scroll through pages
- **Expected**: Page number indicator updates (e.g., "Page 2 of 5")

### AS-001: Auto-Save Trigger
- Fill a field
- Wait 2-3 seconds
- **Expected**: "Saved" indicator appears

### AS-003: Resume Session
- Partially fill form, navigate away
- Return to same form link
- **Expected**: Previous responses still present

### MO-001: Responsive Layout
- Resize browser to mobile width (375px)
- **Expected**: UI adapts, all elements accessible

### MO-002: Zoom Controls
- Use zoom in/out buttons or gestures
- **Expected**: Document zooms smoothly

### MO-003: Pan Document
- While zoomed in, drag to pan
- **Expected**: Document pans, snaps back to bounds

**Phase 2 Complete When**: Navigation, auto-save, and mobile interactions all work

---

## Phase 3: Edge Cases & Polish

**Goal**: Verify error handling, i18n, accessibility

### PF-002: Invalid Token
- Navigate to `/form/invalid-token-xyz`
- **Expected**: Error message (not crash)

### PF-003: Expired/Completed Session
- Access a completed form token
- **Expected**: "Already submitted" or similar message

### RV-005: Radio Group Required
- Leave required radio group unselected
- Submit
- **Expected**: All options in group highlighted as invalid

### RV-006: Signature Required
- Leave required signature empty
- Submit
- **Expected**: Signature field highlighted, error shown

### LS-001: Spanish UI
- Load form for Spanish-language patient
- **Expected**: UI text in Spanish

### LS-002: Spanish Validation Errors
- Submit incomplete Spanish form
- **Expected**: Error messages in Spanish

### AC-001: Keyboard Navigation
- Press Tab repeatedly
- **Expected**: Focus moves through all interactive elements

### AC-003: Focus Indicators
- Keyboard navigate
- **Expected**: Clear visible focus outline on focused element

**Phase 3 Complete When**: Edge cases handled gracefully, i18n works

---

## Test Results Template

```
## Phase X Results

| Test ID | Status | Notes |
|---------|--------|-------|
| XX-001  | PASS/FAIL | ... |

### Issues Found
- Issue 1: ...
- Issue 2: ...
```

---

## Notes

- Use `browser_snapshot` for navigation (token-efficient)
- Use `browser_fill_form` to batch multiple field entries
- Take screenshots only for visual bugs
- If a test requires specific test data (token, patient), note it
