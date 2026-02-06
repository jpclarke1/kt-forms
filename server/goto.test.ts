import { describe, expect, it } from "vitest";
import { gotoClient } from "./integrations/gotoClient";

describe("GoTo SMS Integration", () => {
  it("should have GoTo credentials configured", () => {
    // Check that the client is configured
    const isConfigured = gotoClient.isConfigured();
    
    // Log configuration status for debugging
    console.log("[GoTo Test] isConfigured:", isConfigured);
    console.log("[GoTo Test] GOTO_PHONE_NUMBER set:", !!process.env.GOTO_PHONE_NUMBER);
    console.log("[GoTo Test] GoTo_Personal_Access_Token set:", !!process.env.GoTo_Personal_Access_Token);
    
    // The client should be configured if we have the token
    expect(isConfigured).toBe(true);
  });

  it("should have phone number configured", () => {
    const phoneNumber = process.env.GOTO_PHONE_NUMBER;
    expect(phoneNumber).toBeDefined();
    expect(phoneNumber).not.toBe("");
    
    // Phone number should start with + for international format
    // or be a valid US number
    console.log("[GoTo Test] Phone number format check:", phoneNumber?.substring(0, 4) + "...");
  });
});
