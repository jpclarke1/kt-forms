-- Check if user has password set up correctly
SELECT
  id,
  email,
  name,
  "openId",
  role,
  "roleId",
  "loginMethod",
  "isActive",
  CASE
    WHEN "passwordHash" IS NULL THEN 'NO PASSWORD SET'
    WHEN LENGTH("passwordHash") > 0 THEN 'PASSWORD EXISTS'
    ELSE 'EMPTY PASSWORD'
  END as "passwordStatus",
  "createdAt"
FROM users
WHERE email = 'YOUR_EMAIL_HERE'  -- Replace with your email
ORDER BY "createdAt" DESC
LIMIT 5;

-- Also check if there are any session/auth issues
SELECT * FROM modulo_sessions ORDER BY "createdAt" DESC LIMIT 5;
