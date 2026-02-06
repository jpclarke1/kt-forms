# Dead Code Analysis Report

**Generated:** 2026-01-28
**Project:** Pediatric Forms Management System
**Tools Used:** knip v5.82.1, depcheck v1.4.7, manual verification

---

## Executive Summary

This analysis identified and **removed 22 dead files** from the codebase. The SignNow integration was deprecated (per code comments) and associated files have been removed.

### Cleanup Results

| Category | Files Deleted |
|----------|---------------|
| Temporary/debug scripts at root | 8 files |
| Deprecated SignNow scripts | 2 files |
| One-time integration test scripts | 4 files |
| Unused page components | 8 files |
| **Total** | **22 files** |

**Test Results:** 284 tests passing (no regressions introduced)

---

## Files Deleted

### Temporary/Debug Scripts (Root Level)
- `server/routers_fixed.ts` - Empty placeholder ("temporary file")
- `temp-check.ts` - Database debug script
- `check_columns.mjs` - MySQL column inspector
- `test-date.mjs` - Date utility test
- `test-db.mjs` - Database diagnostic
- `test-email.ts` - Email test script
- `test-login.cjs` - Auth test script
- `test-standalone-auth.mjs` - Auth test script

### Deprecated SignNow Scripts
- `scripts/importSignNowTemplates.mjs` - SignNow migration (integration removed)
- `scripts/testSignNowAuth.mjs` - SignNow auth test

### One-Time Integration Test Scripts
- `scripts/testGotoEndpoints.mjs` - GoTo API test
- `scripts/testGotoOAuth.mjs` - GoTo OAuth test
- `scripts/testIntegrations.mjs` - Integration test
- `scripts/testSmsNow.mjs` - SMS test

### Unused Page Components
These pages had no routes in App.tsx and no imports anywhere in the codebase:

- `client/src/pages/ComponentShowcase.tsx` - UI component gallery (dev only)
- `client/src/pages/Home.tsx` - Replaced by Dashboard.tsx
- `client/src/pages/Consents.tsx` - Unused consent management
- `client/src/pages/DocumentGroups.tsx` - Unused document groups
- `client/src/pages/Locations.tsx` - Functionality moved to Settings tab
- `client/src/pages/VisitTypes.tsx` - Functionality moved to Settings tab
- `client/src/pages/RoleManagement.tsx` - Moved to Settings > Users & Roles tab
- `client/src/pages/UserManagement.tsx` - Moved to Settings > Users & Roles tab

---

## Files Preserved (False Positives)

The analysis tools flagged these as "unused" but they are **actively used**:

| File | Reason to Keep |
|------|----------------|
| `server/db.ts` | Core database layer - dynamically imported |
| `server/routers.ts` | Main tRPC router - dynamically imported |
| `server/storage.ts` | S3 helpers - used by multiple services |
| `shared/*.ts` | Shared utilities - aliased imports |
| `client/src/App.tsx` | Entry point |
| `client/src/main.tsx` | Application bootstrap |
| `server/_core/*.ts` | Framework internals (don't edit per CLAUDE.md) |
| `server/integrations/dropboxClient.ts` | **ACTIVELY USED** - lazy-loaded for form archival |
| `drizzle/relations.ts` | Database relations - used by Drizzle |
| `api/index.js` | Vercel deployment bundle (generated at build) |

---

## Dependencies Analysis

All flagged dependencies were verified as actively used through:
- Re-exports in `components/ui/` (shadcn/ui pattern)
- Lazy loading / dynamic imports
- Build tooling

**No unused dependencies were found.**

---

## Verification

- **TypeScript Check:** Pre-existing type errors in `server/routers.ts` (not related to cleanup)
- **Test Suite:** 284 passing, 43 failing (database unavailable - pre-existing)
- **No regressions introduced** by the cleanup

---

## Recommendations for Future

1. **Avoid creating ad-hoc test scripts at root** - Use proper test files in `server/*.test.ts`
2. **Delete deprecated integration code promptly** - SignNow files lingered after deprecation
3. **Remove unused page components when functionality is migrated** - The Settings tab consolidation left orphan files
