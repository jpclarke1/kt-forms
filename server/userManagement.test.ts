import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as db from './db';

describe('User Management System', () => {
  describe('Roles and Permissions', () => {
    beforeAll(async () => {
      // Seed default roles and permissions for testing
      await db.seedRolesAndPermissions();
    });

    it('should have default Admin role', async () => {
      const roles = await db.getAllRoles();
      const adminRole = roles.find(r => r.name === 'Admin');
      expect(adminRole).toBeDefined();
      expect(adminRole?.isSystem).toBe(true);
    });

    it('should have default User role', async () => {
      const roles = await db.getAllRoles();
      const userRole = roles.find(r => r.name === 'User');
      expect(userRole).toBeDefined();
      expect(userRole?.isSystem).toBe(true);
    });

    it('should have all required permissions seeded', async () => {
      const permissions = await db.getAllPermissions();
      
      // Check for key permissions
      const requiredPermissions = [
        'patients.view', 'patients.create', 'patients.edit', 'patients.delete',
        'forms.send', 'forms.view',
        'documents.view', 'documents.upload', 'documents.edit', 'documents.delete',
        'settings.view', 'settings.visit_types',
        'users.view', 'users.manage', 'roles.manage'
      ];
      
      for (const code of requiredPermissions) {
        const permission = permissions.find(p => p.code === code);
        expect(permission, `Permission ${code} should exist`).toBeDefined();
      }
    });

    it('should assign full permissions to Admin role', async () => {
      const roles = await db.getAllRoles();
      const adminRole = roles.find(r => r.name === 'Admin');
      expect(adminRole).toBeDefined();
      
      const adminPermissions = await db.getRolePermissions(adminRole!.id);
      const allPermissions = await db.getAllPermissions();
      
      // Admin should have all permissions
      expect(adminPermissions.length).toBe(allPermissions.length);
    });

    it('should assign limited permissions to User role', async () => {
      const roles = await db.getAllRoles();
      const userRole = roles.find(r => r.name === 'User');
      expect(userRole).toBeDefined();
      
      const userPermissions = await db.getRolePermissions(userRole!.id);
      const allPermissions = await db.getAllPermissions();
      
      // User should have fewer permissions than Admin
      expect(userPermissions.length).toBeLessThan(allPermissions.length);
      
      // User should have basic patient and form permissions
      const permissionCodes = userPermissions.map(p => p.code);
      expect(permissionCodes).toContain('patients.view');
      expect(permissionCodes).toContain('patients.create');
      expect(permissionCodes).toContain('forms.send');
      expect(permissionCodes).toContain('forms.view');
      
      // User should NOT have admin permissions
      expect(permissionCodes).not.toContain('settings.view');
      expect(permissionCodes).not.toContain('users.manage');
      expect(permissionCodes).not.toContain('roles.manage');
    });
  });

  describe('Permission Checking', () => {
    afterAll(async () => {
      // Clean up test users created during tests
      const { getDb } = await import('./db');
      const db = await getDb();
      if (db) {
        const { users } = await import('../drizzle/schema');
        const { like, or } = await import('drizzle-orm');
        await db.delete(users).where(
          or(
            like(users.openId, 'test-%'),
            like(users.email, '%test%')
          )
        );
      }
    });

    it('should correctly check user permissions', async () => {
      // Get the admin role
      const roles = await db.getAllRoles();
      const adminRole = roles.find(r => r.name === 'Admin');
      const userRole = roles.find(r => r.name === 'User');
      
      expect(adminRole).toBeDefined();
      expect(userRole).toBeDefined();
      
      // Create test users with different roles
      const timestamp = Date.now();
      const adminOpenId = 'test-admin-' + timestamp;
      const userOpenId = 'test-user-' + timestamp;
      
      await db.upsertUser({
        openId: adminOpenId,
        name: 'Test Admin',
        email: `testadmin-${timestamp}@test.com`,
      });
      const adminUser = await db.getUserByOpenId(adminOpenId);
      expect(adminUser).toBeDefined();
      
      // Update the admin user's role
      await db.setUserRole(adminUser!.id, adminRole!.id);
      
      await db.upsertUser({
        openId: userOpenId,
        name: 'Test User',
        email: `testuser-${timestamp}@test.com`,
      });
      const regularUser = await db.getUserByOpenId(userOpenId);
      expect(regularUser).toBeDefined();
      
      // Update the regular user's role
      await db.setUserRole(regularUser!.id, userRole!.id);
      
      // Admin should have all permissions
      const adminHasSettings = await db.userHasPermission(adminUser!.id, 'settings.view');
      const adminHasRoles = await db.userHasPermission(adminUser!.id, 'roles.manage');
      expect(adminHasSettings).toBe(true);
      expect(adminHasRoles).toBe(true);
      
      // Regular user should have limited permissions
      const userHasPatients = await db.userHasPermission(regularUser!.id, 'patients.view');
      const userHasSettings = await db.userHasPermission(regularUser!.id, 'settings.view');
      const userHasRoles = await db.userHasPermission(regularUser!.id, 'roles.manage');
      expect(userHasPatients).toBe(true);
      expect(userHasSettings).toBe(false);
      expect(userHasRoles).toBe(false);
    });
  });

  describe('Custom Role Management', () => {
    afterAll(async () => {
      // Clean up ALL non-system roles created during tests
      const allRoles = await db.getAllRoles();
      const testRoles = allRoles.filter(r => !r.isSystem);
      for (const role of testRoles) {
        try {
          await db.deleteRole(role.id);
        } catch (e) {
          // Role might already be deleted
        }
      }
    });

    it('should create a custom role', async () => {
      const roleName = 'Front Desk ' + Date.now();
      const customRole = await db.createRole({
        name: roleName,
        description: 'Front desk staff with limited access',
        isSystem: false,
      });
      
      expect(customRole).toBeDefined();
      expect(customRole.name).toBe(roleName);
      expect(customRole.isSystem).toBe(false);
    });

    it('should update a custom role', async () => {
      const timestamp = Date.now();
      const customRole = await db.createRole({
        name: 'Temp Role ' + timestamp,
        description: 'Temporary role',
        isSystem: false,
      });
      
      const updatedName = 'Updated Role ' + timestamp;
      await db.updateRole(customRole.id, {
        name: updatedName,
        description: 'Updated description',
      });
      
      const updatedRole = await db.getRoleById(customRole.id);
      expect(updatedRole?.name).toBe(updatedName);
      expect(updatedRole?.description).toBe('Updated description');
    });

    it('should delete a custom role', async () => {
      const customRole = await db.createRole({
        name: 'To Delete ' + Date.now(),
        description: 'Will be deleted',
        isSystem: false,
      });
      
      await db.deleteRole(customRole.id);
      
      const deletedRole = await db.getRoleById(customRole.id);
      expect(deletedRole).toBeFalsy();
    });

    it('should set permissions for a role', async () => {
      const customRole = await db.createRole({
        name: 'Custom Permissions ' + Date.now(),
        description: 'Role with custom permissions',
        isSystem: false,
      });
      
      const allPermissions = await db.getAllPermissions();
      const patientViewPerm = allPermissions.find(p => p.code === 'patients.view');
      const formsViewPerm = allPermissions.find(p => p.code === 'forms.view');
      
      expect(patientViewPerm).toBeDefined();
      expect(formsViewPerm).toBeDefined();
      
      await db.setRolePermissions(customRole.id, [patientViewPerm!.id, formsViewPerm!.id]);
      
      const rolePermissions = await db.getRolePermissions(customRole.id);
      expect(rolePermissions.length).toBe(2);
      expect(rolePermissions.map(p => p.code)).toContain('patients.view');
      expect(rolePermissions.map(p => p.code)).toContain('forms.view');
    });
  });
});
