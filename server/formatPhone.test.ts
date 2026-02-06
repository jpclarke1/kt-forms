import { describe, it, expect } from "vitest";
import { formatPhoneNumber } from "@shared/formatPhone";

describe("Phone Number Formatting", () => {
  describe("US phone numbers", () => {
    it("should format 11-digit US number with country code", () => {
      expect(formatPhoneNumber("+18082762490")).toBe("+1 (808) 276-2490");
    });

    it("should format 11-digit US number without plus", () => {
      expect(formatPhoneNumber("18082762490")).toBe("+1 (808) 276-2490");
    });

    it("should format 10-digit US number", () => {
      expect(formatPhoneNumber("8082762490")).toBe("+1 (808) 276-2490");
    });

    it("should format 10-digit US number with plus", () => {
      expect(formatPhoneNumber("+8082762490")).toBe("+1 (808) 276-2490");
    });
  });

  describe("Edge cases", () => {
    it("should return empty string for null", () => {
      expect(formatPhoneNumber(null)).toBe("");
    });

    it("should return empty string for undefined", () => {
      expect(formatPhoneNumber(undefined)).toBe("");
    });

    it("should return empty string for empty string", () => {
      expect(formatPhoneNumber("")).toBe("");
    });

    it("should handle phone numbers with formatting characters", () => {
      expect(formatPhoneNumber("+1 (808) 276-2490")).toBe("+1 (808) 276-2490");
    });

    it("should handle phone numbers with dashes", () => {
      expect(formatPhoneNumber("808-276-2490")).toBe("+1 (808) 276-2490");
    });

    it("should handle phone numbers with dots", () => {
      expect(formatPhoneNumber("808.276.2490")).toBe("+1 (808) 276-2490");
    });
  });

  describe("International numbers", () => {
    it("should format international numbers with longer country codes", () => {
      // 12 digits - country code 44 (UK)
      expect(formatPhoneNumber("+447911123456")).toBe("+44 (791) 112-3456");
    });
  });
});
