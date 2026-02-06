-- Migration: Fix "Sent by Staff" messages to show actual sender names
-- This updates messages where sentByUserName is 'Staff' but we have a sentByUserId
-- that can be matched to a user record with a name or email

-- Step 1: Update messages with 'Staff' sender name where we have a valid user ID
-- Uses COALESCE to prefer name, then fall back to email
UPDATE "messages" m
SET "sentByUserName" = COALESCE(u.name, u.email)
FROM "users" u
WHERE m."sentByUserId" = u.id
  AND m."sentByUserName" = 'Staff'
  AND (u.name IS NOT NULL OR u.email IS NOT NULL);

-- Step 2: For messages with 'Staff' but no sentByUserId, set to NULL
-- This allows the frontend to simply not show a sender rather than "Sent by Staff"
UPDATE "messages"
SET "sentByUserName" = NULL
WHERE "sentByUserName" = 'Staff'
  AND "sentByUserId" IS NULL;
