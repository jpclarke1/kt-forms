# Testing Philosophy & Guide

## Overview

This document outlines the testing philosophy, patterns, and best practices for the Pediatric Forms Management System.

## Testing Stack

| Tool | Purpose |
|------|---------|
| **Vitest** | Unit and integration tests |
| **Playwright** | End-to-end (E2E) tests |
| **React Testing Library** | Component tests (planned) |

## Testing Philosophy

### 1. Test the Right Things

- **Business logic over implementation** - Test what the code does, not how it does it
- **User behavior over internals** - E2E tests should mirror real user workflows
- **Critical paths first** - Prioritize tests for patient-facing and data-critical flows

### 2. Test Pyramid

```
        /\
       /  \     E2E Tests (few, slow, high confidence)
      /----\
     /      \   Integration Tests (moderate)
    /--------\
   /          \ Unit Tests (many, fast, isolated)
  --------------
```

- **Unit tests**: Pure functions, utilities, validation logic
- **Integration tests**: API procedures, database operations
- **E2E tests**: Complete user workflows

### 3. When to Write Tests

| Scenario | Test Type |
|----------|-----------|
| New utility function | Unit test |
| New tRPC procedure | Integration test |
| New user-facing feature | E2E test |
| Bug fix | Regression test (any level) |
| Refactoring | Ensure existing tests pass |

## Test Organization

### File Structure

```
server/
├── *.test.ts              # Server-side tests
├── services/
│   └── *.test.ts          # Service-specific tests
e2e/                       # End-to-end tests (planned)
├── patient-form-fill.spec.ts
├── send-forms.spec.ts
└── fixtures/
    └── test-data.ts
client/
└── src/
    └── components/
        └── __tests__/     # Component tests (planned)
```

### Naming Conventions

- Test files: `*.test.ts` or `*.spec.ts`
- Describe blocks: Feature or module name
- Test names: `should [expected behavior] when [condition]`

```typescript
describe('Patient Form Validation', () => {
  it('should highlight missing required fields when form is incomplete', () => {
    // ...
  });
});
```

## Testing Patterns

### 1. tRPC Procedure Testing

```typescript
import { appRouter } from './routers';
import { createAuthContext, createUnauthContext } from './testUtils';

describe('patients router', () => {
  it('should create a patient', async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.patients.create({
      firstName: 'Test',
      lastName: 'Patient',
      dateOfBirth: '2020-01-01',
    });

    expect(result.id).toBeGreaterThan(0);
  });
});
```

### 2. Database Testing

```typescript
describe('Document Management', () => {
  let testDocumentId: number;

  beforeAll(async () => {
    // Create test data
    const doc = await db.insert(documents).values({...}).returning();
    testDocumentId = doc[0].id;
  });

  afterAll(async () => {
    // Clean up in reverse dependency order
    await db.delete(documents).where(eq(documents.id, testDocumentId));
  });

  it('should update document fields', async () => {
    // Test using testDocumentId
  });
});
```

### 3. Mocking External Services

```typescript
import { vi } from 'vitest';

vi.mock('./integrations/gotoClient', () => ({
  sendSMS: vi.fn().mockResolvedValue({ success: true }),
}));

describe('SMS Messaging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should send form link via SMS', async () => {
    // Test with mocked SMS
  });
});
```

### 4. E2E Testing with Playwright

```typescript
// e2e/patient-form-fill.spec.ts
import { test, expect } from '@playwright/test';

test.describe('Patient Form Fill', () => {
  test('should validate required fields before submission', async ({ page }) => {
    await page.goto('/form/test-token-123');

    // Skip adoption screen if present
    await page.getByRole('button', { name: /continue/i }).click();

    // Try to submit without filling required fields
    await page.getByRole('button', { name: /submit/i }).click();

    // Verify validation error appears
    await expect(page.getByText(/required field/i)).toBeVisible();
  });
});
```

## What to Mock vs Real

| Always Mock | Use Real |
|-------------|----------|
| External APIs (GoTo, S3) | Database (when available) |
| Email/SMS sending | tRPC procedures |
| File uploads | Business logic |
| Time-sensitive operations | Validation rules |

## Test Data Management

### Principles

1. **Isolation**: Each test creates its own data
2. **Cleanup**: Always delete test data in `afterAll`
3. **Unique identifiers**: Use timestamps or UUIDs to avoid collisions
4. **Minimal data**: Only create what the test needs

### Example Pattern

```typescript
const createTestPatient = async () => {
  const uniqueSuffix = Date.now();
  return await db.insert(patients).values({
    firstName: `Test${uniqueSuffix}`,
    lastName: 'Patient',
    dateOfBirth: '2020-01-01',
    isActive: true,
  }).returning();
};
```

## Running Tests

```bash
# Run all tests
pnpm test

# Run specific test file
pnpm test server/patients.test.ts

# Run with coverage
pnpm test -- --coverage

# Run in watch mode (development)
pnpm test -- --watch

# Run E2E tests (when configured)
pnpm test:e2e
```

## CI/CD Considerations

- Tests run on every PR
- Database tests require `DATABASE_URL` environment variable
- E2E tests run in headless mode
- Failed tests block merge

## Coverage Goals

| Area | Target |
|------|--------|
| Server utilities | 90%+ |
| tRPC procedures | 80%+ |
| Business logic | 85%+ |
| E2E critical paths | 100% of happy paths |

## Adding New Tests

### Checklist

- [ ] Test file in correct location
- [ ] Follows naming conventions
- [ ] Uses appropriate test type (unit/integration/E2E)
- [ ] Cleans up test data
- [ ] Mocks external services
- [ ] Has meaningful assertions
- [ ] Covers edge cases

## Common Pitfalls

1. **Flaky tests**: Avoid timing-dependent assertions; use `waitFor` or proper async handling
2. **Test pollution**: Always clean up; don't rely on test order
3. **Over-mocking**: If you mock everything, you're not testing real behavior
4. **Under-testing**: Don't just test the happy path; include error cases
5. **Slow tests**: Keep unit tests fast; save complex scenarios for E2E

## Resources

- [Vitest Documentation](https://vitest.dev/)
- [Playwright Documentation](https://playwright.dev/)
- [Testing Library Principles](https://testing-library.com/docs/guiding-principles)
