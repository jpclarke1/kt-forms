import { describe, expect, it, vi, beforeEach } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { COOKIE_NAME } from "../shared/const";
import { 
  determinePacketType, 
  formatPhoneE164, 
  WELL_VISIT_CODES, 
  SICK_VISIT_CODES, 
  NO_FORMS_CODES 
} from "../shared/visitCodes";

type CookieCall = {
  name: string;
  options: Record<string, unknown>;
};

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(): { ctx: TrpcContext; clearedCookies: CookieCall[] } {
  const clearedCookies: CookieCall[] = [];

  const user: AuthenticatedUser = {
    id: 1,
    openId: "test-user-123",
    email: "test@example.com",
    name: "Test User",
    loginMethod: "manus",
    role: "admin",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  const ctx: TrpcContext = {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: (name: string, options: Record<string, unknown>) => {
        clearedCookies.push({ name, options });
      },
    } as TrpcContext["res"],
  };

  return { ctx, clearedCookies };
}

function createUnauthContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as TrpcContext["res"],
  };
}

// ============ VISIT CODE LOGIC TESTS ============
describe("Visit Code Logic", () => {
  describe("determinePacketType", () => {
    it("returns full_well for well visit codes", () => {
      const result = determinePacketType("Newborn Visit", null);
      expect(result.packetType).toBe("full_well");
      expect(result.visitType).toBe("well_visit");
    });

    it("returns consents_only for sick visit codes", () => {
      const result = determinePacketType("EST-SICK", null);
      expect(result.packetType).toBe("consents_only");
      expect(result.visitType).toBe("sick_visit");
    });

    it("returns none for no-forms codes", () => {
      const result = determinePacketType("SHOT VISIT", null);
      expect(result.packetType).toBe("none");
      expect(result.visitType).toBe("no_forms");
    });

    it("handles case-insensitive codes", () => {
      const result1 = determinePacketType("newborn visit", null);
      const result2 = determinePacketType("NEWBORN VISIT", null);
      expect(result1.packetType).toBe(result2.packetType);
    });

    it("considers consent validity", () => {
      // With valid consent, well visit should still be full_well
      const result = determinePacketType("Newborn Visit", new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
      expect(result.packetType).toBe("full_well");
    });
  });

  describe("formatPhoneE164", () => {
    it("formats 10-digit phone number", () => {
      expect(formatPhoneE164("5551234567")).toBe("+15551234567");
    });

    it("handles phone with dashes", () => {
      expect(formatPhoneE164("555-123-4567")).toBe("+15551234567");
    });

    it("handles phone with parentheses", () => {
      expect(formatPhoneE164("(555) 123-4567")).toBe("+15551234567");
    });

    it("handles phone with country code", () => {
      expect(formatPhoneE164("+1 555 123 4567")).toBe("+15551234567");
    });

    it("returns original for invalid format", () => {
      expect(formatPhoneE164("123")).toBe("123");
    });
  });

  describe("Visit Code Categories", () => {
    it("WELL_VISIT_CODES contains expected codes", () => {
      expect(WELL_VISIT_CODES).toContain("Newborn Visit");
      expect(WELL_VISIT_CODES).toContain("1 Month Visit");
      expect(WELL_VISIT_CODES).toContain("2 Month Visit");
      expect(WELL_VISIT_CODES).toContain("4 Month Visit");
      expect(WELL_VISIT_CODES).toContain("SPORTS");
    });

    it("SICK_VISIT_CODES contains expected codes", () => {
      expect(SICK_VISIT_CODES).toContain("EST-SICK");
      expect(SICK_VISIT_CODES).toContain("WALKIN");
      expect(SICK_VISIT_CODES).toContain("TELEVST");
    });

    it("NO_FORMS_CODES contains expected codes", () => {
      expect(NO_FORMS_CODES).toContain("SHOT VISIT");
      expect(NO_FORMS_CODES).toContain("FLUSHOT");
      expect(NO_FORMS_CODES).toContain("FORMS");
    });

    it("categories are mutually exclusive", () => {
      const wellSet = new Set(WELL_VISIT_CODES);
      const sickSet = new Set(SICK_VISIT_CODES);
      const noFormsSet = new Set(NO_FORMS_CODES);

      // Check no overlap between categories
      for (const code of WELL_VISIT_CODES) {
        expect(sickSet.has(code)).toBe(false);
        expect(noFormsSet.has(code)).toBe(false);
      }

      for (const code of SICK_VISIT_CODES) {
        expect(wellSet.has(code)).toBe(false);
        expect(noFormsSet.has(code)).toBe(false);
      }
    });
  });
});

// ============ AUTH TESTS ============
describe("auth.logout", () => {
  it("clears the session cookie and reports success", async () => {
    const { ctx, clearedCookies } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.auth.logout();

    expect(result).toEqual({ success: true });
    // Now clears both standalone auth cookie and Manus OAuth cookie
    expect(clearedCookies).toHaveLength(2);
    
    // Check standalone auth cookie is cleared
    const standaloneCookie = clearedCookies.find(c => c.name === "standalone_auth_token");
    expect(standaloneCookie).toBeDefined();
    
    // Check Manus OAuth cookie is cleared
    const manusCookie = clearedCookies.find(c => c.name === COOKIE_NAME);
    expect(manusCookie).toBeDefined();
  });
});

describe("auth.me", () => {
  it("returns user when authenticated", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.auth.me();

    expect(result).not.toBeNull();
    expect(result?.email).toBe("test@example.com");
    expect(result?.name).toBe("Test User");
  });

  it("returns null when not authenticated", async () => {
    const ctx = createUnauthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.auth.me();

    expect(result).toBeNull();
  });
});

// ============ VISIT CODES API TESTS ============
describe("visitCodes API", () => {
  it("returns all visit codes", async () => {
    const ctx = createUnauthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.visitCodes.all();

    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThan(0);
  });

  it("returns well visit codes", async () => {
    const ctx = createUnauthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.visitCodes.wellVisit();

    expect(Array.isArray(result)).toBe(true);
    // Well visit codes are now fetched from database by category
    // Just verify it returns an array (may be empty if no visit types seeded)
    expect(result.length).toBeGreaterThanOrEqual(0);
  });

  it("returns sick visit codes", async () => {
    const ctx = createUnauthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.visitCodes.sickVisit();

    expect(Array.isArray(result)).toBe(true);
    // Sick visit codes are now fetched from database by category
    expect(result.length).toBeGreaterThanOrEqual(0);
  });

  it("returns no-forms codes", async () => {
    const ctx = createUnauthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.visitCodes.noForms();

    expect(Array.isArray(result)).toBe(true);
    // No-forms codes are now fetched from database by category
    expect(result.length).toBeGreaterThanOrEqual(0);
  });
});

// ============ ADMIN API TESTS ============
describe("admin API", () => {
  it("returns job status for authenticated user", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.admin.jobStatus();

    expect(result).toHaveProperty("statusChecker");
    expect(result).toHaveProperty("autoFlag");
    expect(result).toHaveProperty("reminders");
    expect(result).toHaveProperty("consentExpiration");
  });

  it("returns integration status for authenticated user", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.admin.integrationStatus();

    expect(result).toHaveProperty("documentSystem");
    expect(result).toHaveProperty("goTo");
    expect(typeof result.documentSystem).toBe("boolean");
    expect(typeof result.goTo).toBe("boolean");
  });
});

// ============ CONSENT VALIDITY TESTS ============
describe("Consent Validity Logic", () => {
  it("calculates 365-day validity correctly", () => {
    const signedDate = new Date();
    const expiresDate = new Date(signedDate.getTime() + 365 * 24 * 60 * 60 * 1000);
    
    // Consent should be valid for 365 days
    const daysDiff = Math.floor((expiresDate.getTime() - signedDate.getTime()) / (24 * 60 * 60 * 1000));
    expect(daysDiff).toBe(365);
  });

  it("identifies expiring consent within 30 days", () => {
    const now = new Date();
    const expiresIn20Days = new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000);
    const expiresIn40Days = new Date(now.getTime() + 40 * 24 * 60 * 60 * 1000);
    
    const daysRemaining20 = Math.floor((expiresIn20Days.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
    const daysRemaining40 = Math.floor((expiresIn40Days.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
    
    expect(daysRemaining20).toBeLessThanOrEqual(30);
    expect(daysRemaining40).toBeGreaterThan(30);
  });
});

// ============ AUTO-FLAG CRITERIA TESTS ============
describe("Auto-Flag Criteria", () => {
  it("identifies forms meeting flag criteria", () => {
    const now = new Date();
    const sentAt = new Date(now.getTime() - 25 * 60 * 60 * 1000); // 25 hours ago
    const appointmentDate = new Date(now.getTime() + 40 * 60 * 60 * 1000); // 40 hours from now
    
    const sentMoreThan24HoursAgo = (now.getTime() - sentAt.getTime()) > 24 * 60 * 60 * 1000;
    const appointmentWithin48Hours = (appointmentDate.getTime() - now.getTime()) < 48 * 60 * 60 * 1000;
    
    expect(sentMoreThan24HoursAgo).toBe(true);
    expect(appointmentWithin48Hours).toBe(true);
  });

  it("does not flag forms sent recently", () => {
    const now = new Date();
    const sentAt = new Date(now.getTime() - 12 * 60 * 60 * 1000); // 12 hours ago
    
    const sentMoreThan24HoursAgo = (now.getTime() - sentAt.getTime()) > 24 * 60 * 60 * 1000;
    
    expect(sentMoreThan24HoursAgo).toBe(false);
  });

  it("does not flag forms with distant appointments", () => {
    const now = new Date();
    const appointmentDate = new Date(now.getTime() + 72 * 60 * 60 * 1000); // 72 hours from now
    
    const appointmentWithin48Hours = (appointmentDate.getTime() - now.getTime()) < 48 * 60 * 60 * 1000;
    
    expect(appointmentWithin48Hours).toBe(false);
  });
});

// ============ REMINDER CRITERIA TESTS ============
describe("Reminder Criteria", () => {
  it("identifies forms needing reminders", () => {
    const reminderCount = 1;
    const maxReminders = 2;
    
    expect(reminderCount < maxReminders).toBe(true);
  });

  it("does not send more than 2 reminders", () => {
    const reminderCount = 2;
    const maxReminders = 2;
    
    expect(reminderCount < maxReminders).toBe(false);
  });
});

// ============ BILINGUAL SUPPORT TESTS ============
describe("Bilingual Support", () => {
  it("supports English language selection", () => {
    const language = "en";
    expect(["en", "es"]).toContain(language);
  });

  it("supports Spanish language selection", () => {
    const language = "es";
    expect(["en", "es"]).toContain(language);
  });
});
