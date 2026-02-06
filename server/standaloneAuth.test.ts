import { describe, it, expect, vi, beforeEach } from "vitest";
import { hashPassword, verifyPassword, generateToken, verifyToken } from "./services/standaloneAuth";

describe("Standalone Auth Service", () => {
  describe("Password Hashing", () => {
    it("should hash a password", async () => {
      const password = "TestPassword123!";
      const hash = await hashPassword(password);
      
      expect(hash).toBeDefined();
      expect(hash).not.toBe(password);
      expect(hash.length).toBeGreaterThan(50); // bcrypt hashes are ~60 chars
    });

    it("should verify correct password", async () => {
      const password = "TestPassword123!";
      const hash = await hashPassword(password);
      
      const isValid = await verifyPassword(password, hash);
      expect(isValid).toBe(true);
    });

    it("should reject incorrect password", async () => {
      const password = "TestPassword123!";
      const wrongPassword = "WrongPassword456!";
      const hash = await hashPassword(password);
      
      const isValid = await verifyPassword(wrongPassword, hash);
      expect(isValid).toBe(false);
    });

    it("should generate different hashes for same password", async () => {
      const password = "TestPassword123!";
      const hash1 = await hashPassword(password);
      const hash2 = await hashPassword(password);
      
      expect(hash1).not.toBe(hash2); // Different salts
      
      // But both should verify
      expect(await verifyPassword(password, hash1)).toBe(true);
      expect(await verifyPassword(password, hash2)).toBe(true);
    });
  });

  describe("JWT Token", () => {
    const testUser = {
      id: 1,
      email: "test@example.com",
      name: "Test User",
      role: "admin" as const,
    };

    it("should generate a valid token", () => {
      const token = generateToken(testUser);
      
      expect(token).toBeDefined();
      expect(typeof token).toBe("string");
      expect(token.split(".").length).toBe(3); // JWT has 3 parts
    });

    it("should verify and decode a valid token", () => {
      const token = generateToken(testUser);
      const payload = verifyToken(token);
      
      expect(payload).not.toBeNull();
      expect(payload?.userId).toBe(testUser.id);
      expect(payload?.email).toBe(testUser.email);
      expect(payload?.name).toBe(testUser.name);
      expect(payload?.role).toBe(testUser.role);
    });

    it("should return null for invalid token", () => {
      const payload = verifyToken("invalid.token.here");
      expect(payload).toBeNull();
    });

    it("should return null for tampered token", () => {
      const token = generateToken(testUser);
      const tamperedToken = token.slice(0, -5) + "xxxxx"; // Tamper with signature
      
      const payload = verifyToken(tamperedToken);
      expect(payload).toBeNull();
    });

    it("should handle null email and name", () => {
      const userWithNulls = {
        id: 2,
        email: null,
        name: null,
        role: "user" as const,
      };
      
      const token = generateToken(userWithNulls);
      const payload = verifyToken(token);
      
      expect(payload).not.toBeNull();
      expect(payload?.email).toBe("");
      expect(payload?.name).toBe("");
    });
  });
});
