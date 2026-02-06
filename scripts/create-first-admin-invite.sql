-- ============================================
-- Create First Admin Invite Link
-- ============================================
-- Run this SQL in your Supabase SQL Editor to create an invite link
-- for your first admin user registration

-- Step 1: Ensure roles exist (if not already created)
INSERT INTO roles (name, description, "isSystem", "createdAt", "updatedAt")
VALUES
  ('Admin', 'Full system administrator with all permissions', true, NOW(), NOW()),
  ('User', 'Standard user with limited permissions', true, NOW(), NOW())
ON CONFLICT (name) DO NOTHING;

-- Step 2: Get the Admin role ID (for reference)
-- Note: You'll need this to assign permissions

-- Step 3: Create permissions for user management (if not exists)
INSERT INTO permissions (code, name, description, category, "createdAt")
VALUES
  ('users.manage', 'Manage Users', 'Create and manage user accounts', 'users', NOW()),
  ('users.view', 'View Users', 'View user accounts', 'users', NOW()),
  ('settings.view', 'View Settings', 'View system settings', 'settings', NOW()),
  ('settings.edit', 'Edit Settings', 'Modify system settings', 'settings', NOW()),
  ('documents.manage', 'Manage Documents', 'Upload and manage documents', 'documents', NOW()),
  ('patients.manage', 'Manage Patients', 'Create and manage patient records', 'patients', NOW())
ON CONFLICT (code) DO NOTHING;

-- Step 4: Assign all permissions to Admin role
INSERT INTO role_permissions ("roleId", "permissionId", "createdAt")
SELECT
  (SELECT id FROM roles WHERE name = 'Admin' LIMIT 1),
  id,
  NOW()
FROM permissions
ON CONFLICT DO NOTHING;

-- Step 5: Create a temporary "system" user to be the creator of the invite
-- This user won't have a password and can't actually log in
INSERT INTO users ("openId", name, email, role, "isActive", "createdAt", "updatedAt", "lastSignedIn")
VALUES
  ('system-bootstrap', 'System Bootstrap', 'system@bootstrap.local', 'admin', false, NOW(), NOW(), NOW())
ON CONFLICT ("openId") DO NOTHING;

-- Step 6: Create the invite link for first admin
-- Token: first-admin-invite-2024 (you can change this)
-- Expires in 7 days
INSERT INTO invite_links (
  token,
  "createdById",
  "roleId",
  "expiresAt",
  "createdAt"
)
VALUES (
  'firstadmininvite2024bootstrap',  -- Your invite token
  (SELECT id FROM users WHERE "openId" = 'system-bootstrap' LIMIT 1),
  (SELECT id FROM roles WHERE name = 'Admin' LIMIT 1),
  NOW() + INTERVAL '7 days',
  NOW()
);

-- ============================================
-- NEXT STEPS:
-- ============================================
-- 1. Copy this URL and open it in your browser:
--    http://localhost:3000/register?token=firstadmininvite2024bootstrap
--
-- 2. Fill out the registration form with:
--    - Your email
--    - A secure password
--    - Your name
--
-- 3. After registration, you can delete the bootstrap user:
--    DELETE FROM users WHERE "openId" = 'system-bootstrap';
--
-- ============================================

-- Verify the invite was created
SELECT
  il.id,
  il.token,
  il."expiresAt",
  r.name as "roleName",
  u.name as "createdBy"
FROM invite_links il
LEFT JOIN roles r ON il."roleId" = r.id
LEFT JOIN users u ON il."createdById" = u.id
WHERE il.token = 'firstadmininvite2024bootstrap';
