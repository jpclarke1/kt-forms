-- Cleanup orphaned messages that reference deleted patients

-- First see what we're deleting
SELECT m.id, m."patientId", m."phoneNumber", m.content
FROM messages m
LEFT JOIN patients p ON m."patientId" = p.id
WHERE p.id IS NULL;

-- Delete orphaned messages
DELETE FROM messages
WHERE "patientId" NOT IN (SELECT id FROM patients);

-- Verify
SELECT COUNT(*) as remaining_messages FROM messages;
