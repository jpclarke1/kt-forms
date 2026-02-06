import { describe, it, expect, beforeAll } from "vitest";
import * as db from "./db";

describe("Invite Links", () => {
  let testRoleId: number;
  
  beforeAll(async () => {
    // Get or create a test role
    const roles = await db.getAllRoles();
    if (roles.length > 0) {
      testRoleId = roles[0].id;
    }
  });
  
  it("should create an invite link", async () => {
    // Skip if no roles exist
    if (!testRoleId) {
      console.log("Skipping test - no roles in database");
      return;
    }
    
    const token = `test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    
    const link = await db.createInviteLink({
      token,
      createdById: 1, // Assuming user ID 1 exists
      roleId: testRoleId,
      expiresAt,
    });
    
    expect(link).toBeDefined();
    expect(link?.token).toBe(token);
  });
  
  it("should get a valid invite link by token", async () => {
    if (!testRoleId) {
      console.log("Skipping test - no roles in database");
      return;
    }
    
    const token = `valid-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    
    await db.createInviteLink({
      token,
      createdById: 1,
      roleId: testRoleId,
      expiresAt,
    });
    
    const retrieved = await db.getValidInviteLink(token);
    expect(retrieved).toBeDefined();
    expect(retrieved?.token).toBe(token);
  });
  
  it("should not return expired invite links", async () => {
    if (!testRoleId) {
      console.log("Skipping test - no roles in database");
      return;
    }
    
    const token = `expired-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const expiresAt = new Date(Date.now() - 1000); // Already expired
    
    await db.createInviteLink({
      token,
      createdById: 1,
      roleId: testRoleId,
      expiresAt,
    });
    
    const retrieved = await db.getValidInviteLink(token);
    expect(retrieved).toBeFalsy(); // null or undefined
  });
  
  it("should list all invite links", async () => {
    const links = await db.getAllInviteLinks();
    expect(Array.isArray(links)).toBe(true);
  });
  
  it("should delete an invite link", async () => {
    if (!testRoleId) {
      console.log("Skipping test - no roles in database");
      return;
    }
    
    const token = `delete-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    
    const link = await db.createInviteLink({
      token,
      createdById: 1,
      roleId: testRoleId,
      expiresAt,
    });
    
    if (link) {
      await db.deleteInviteLink(link.id);
      const retrieved = await db.getValidInviteLink(token);
      expect(retrieved).toBeFalsy(); // null or undefined
    }
  });
});
