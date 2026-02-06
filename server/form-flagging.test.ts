import { describe, it, expect, beforeAll } from "vitest";
import * as db from "./db";

describe("Form Flagging", () => {
  let testFormId: number | null = null;

  beforeAll(async () => {
    // Get a form to test with - use the db helper function
    const { data: forms } = await db.getPendingForms();
    if (forms.length > 0) {
      testFormId = forms[0].id;
    }
  });

  it("should toggle form flag status", async () => {
    if (!testFormId) {
      console.log("No forms found for testing - skipping");
      return;
    }

    // Get initial state
    const initialForm = await db.getPatientFormSessionById(testFormId);
    const initialFlagged = initialForm?.flagged || false;

    // Toggle flag - function signature is (id, flagged, reason?)
    await db.toggleFormFlag(testFormId, !initialFlagged);
    
    // Verify the flag was toggled
    const updatedForm = await db.getPatientFormSessionById(testFormId);
    expect(updatedForm?.flagged).toBe(!initialFlagged);
  });

  it("should set flag reason when flagging", async () => {
    if (!testFormId) {
      console.log("No forms found for testing - skipping");
      return;
    }

    // Ensure form is not flagged first
    await db.toggleFormFlag(testFormId, false);

    // Flag with reason
    await db.toggleFormFlag(testFormId, true, "Test flag reason");
    
    const form = await db.getPatientFormSessionById(testFormId);
    expect(form?.flagged).toBe(true);
    expect(form?.flagReason).toBe("Test flag reason");
  });

  it("should retrieve flagged forms", async () => {
    // Get flagged forms
    const { data: flaggedForms } = await db.getFlaggedForms();

    // Should return an array
    expect(Array.isArray(flaggedForms)).toBe(true);

    // All forms should have flagged = true
    flaggedForms.forEach((form) => {
      expect(form.flagged).toBe(true);
    });
  });

  it("should retrieve pending forms without flagged forms", async () => {
    // Get pending forms
    const { data: pendingForms } = await db.getPendingForms();

    // Should return an array
    expect(Array.isArray(pendingForms)).toBe(true);

    // No forms should have flagged = true
    pendingForms.forEach((form) => {
      expect(form.flagged).not.toBe(true);
    });
  });

  it("should clear flag reason when unflagging", async () => {
    if (!testFormId) {
      console.log("No forms found for testing - skipping");
      return;
    }

    // Ensure form is flagged with reason
    await db.toggleFormFlag(testFormId, true, "Test reason to clear");
    
    let form = await db.getPatientFormSessionById(testFormId);
    expect(form?.flagged).toBe(true);
    expect(form?.flagReason).toBe("Test reason to clear");

    // Unflag
    await db.toggleFormFlag(testFormId, false);
    
    form = await db.getPatientFormSessionById(testFormId);
    expect(form?.flagged).toBe(false);
    // Flag reason should be cleared
    expect(form?.flagReason).toBeNull();
  });
});
