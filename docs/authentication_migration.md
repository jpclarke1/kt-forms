# Authentication Migration Guide

## Current State: Manus OAuth

The Pediatric Forms System currently uses **Manus OAuth** for authentication. This means:

1. Users must have a Manus account to log in
2. Authentication is handled by Manus servers
3. Session cookies are managed by the Manus OAuth flow
4. The login page redirects to Manus login portal

### Why You See "Sign in with Manus"

When accessing the app from a different browser or incognito mode, you're redirected to Manus OAuth because:
- The app is hosted on Manus infrastructure
- Authentication tokens are tied to Manus accounts
- There's no local email/password authentication system

## Migration to Self-Hosted Authentication

When you migrate to your own server, you'll need to implement your own authentication system. Here's what's required:

### Option 1: Email/Password Authentication (Recommended)

This provides a traditional login experience with:
- Email/password registration
- Forgot password functionality
- Email verification

#### Database Changes Required

```sql
-- Add password and email verification fields to users table
ALTER TABLE users ADD COLUMN password_hash VARCHAR(255);
ALTER TABLE users ADD COLUMN email_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN email_verification_token VARCHAR(255);
ALTER TABLE users ADD COLUMN password_reset_token VARCHAR(255);
ALTER TABLE users ADD COLUMN password_reset_expires DATETIME;
```

#### New Endpoints Needed

1. **POST /api/auth/register** - Create new account
2. **POST /api/auth/login** - Email/password login
3. **POST /api/auth/logout** - Clear session
4. **POST /api/auth/forgot-password** - Send reset email
5. **POST /api/auth/reset-password** - Set new password
6. **POST /api/auth/verify-email** - Verify email address

#### Required Dependencies

```bash
pnpm add bcryptjs jsonwebtoken
pnpm add -D @types/bcryptjs @types/jsonwebtoken
```

#### Email Service Integration

For forgot password functionality, you'll need an email service:
- **Resend** (Recommended) - Free tier: 3,000 emails/month
- **SendGrid** - Free tier: 100 emails/day
- **AWS SES** - $0.10 per 1,000 emails

See `docs/email_research.md` for detailed comparison.

### Option 2: OAuth Providers (Google, Microsoft, etc.)

If you want social login, you can integrate:
- Google OAuth
- Microsoft/Azure AD
- GitHub
- Apple Sign In

This requires:
1. Creating OAuth apps on each provider
2. Configuring redirect URIs
3. Handling OAuth callbacks

### Option 3: Auth0 or Clerk (Managed Auth)

Third-party auth services that handle everything:
- **Auth0** - Free tier: 7,000 active users
- **Clerk** - Free tier: 10,000 monthly active users

Benefits:
- No password storage concerns
- Built-in MFA support
- Social login included
- Passwordless options

## Implementation Steps for Self-Hosting

### Step 1: Set Up Your Server

1. Deploy to your own infrastructure (AWS, DigitalOcean, etc.)
2. Set up a database (MySQL, PostgreSQL)
3. Configure environment variables

### Step 2: Replace Manus OAuth

1. Remove Manus OAuth configuration
2. Implement local authentication (see code examples below)
3. Update login/register pages

### Step 3: Add Email Service

1. Sign up for Resend (or alternative)
2. Verify your domain
3. Add API key to environment variables
4. Implement password reset flow

### Step 4: Update Frontend

1. Create login page with email/password form
2. Create registration page
3. Create forgot password page
4. Create reset password page

## Code Examples

### Password Hashing (bcryptjs)

```typescript
import bcrypt from 'bcryptjs';

// Hash password before storing
const hashPassword = async (password: string): Promise<string> => {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(password, salt);
};

// Verify password during login
const verifyPassword = async (password: string, hash: string): Promise<boolean> => {
  return bcrypt.compare(password, hash);
};
```

### JWT Token Generation

```typescript
import jwt from 'jsonwebtoken';

const generateToken = (userId: number): string => {
  return jwt.sign(
    { userId },
    process.env.JWT_SECRET!,
    { expiresIn: '7d' }
  );
};

const verifyToken = (token: string): { userId: number } => {
  return jwt.verify(token, process.env.JWT_SECRET!) as { userId: number };
};
```

### Password Reset Flow

```typescript
// 1. Generate reset token
const generateResetToken = (): string => {
  return crypto.randomBytes(32).toString('hex');
};

// 2. Store token with expiry (1 hour)
await db.update(users)
  .set({
    passwordResetToken: token,
    passwordResetExpires: new Date(Date.now() + 3600000) // 1 hour
  })
  .where(eq(users.email, email));

// 3. Send email with reset link
await resend.emails.send({
  to: email,
  subject: 'Reset Your Password',
  html: `<a href="${APP_URL}/reset-password?token=${token}">Reset Password</a>`
});

// 4. Verify token and update password
const user = await db.query.users.findFirst({
  where: and(
    eq(users.passwordResetToken, token),
    gt(users.passwordResetExpires, new Date())
  )
});

if (user) {
  await db.update(users)
    .set({
      passwordHash: await hashPassword(newPassword),
      passwordResetToken: null,
      passwordResetExpires: null
    })
    .where(eq(users.id, user.id));
}
```

## Timeline Estimate

| Task | Estimated Time |
|------|---------------|
| Database schema updates | 1-2 hours |
| Auth endpoints implementation | 4-6 hours |
| Frontend login/register pages | 3-4 hours |
| Password reset flow | 2-3 hours |
| Email integration | 1-2 hours |
| Testing & debugging | 2-3 hours |
| **Total** | **13-20 hours** |

## Summary

To answer your question: **Yes, migrating to your own server will allow you to implement your own authentication system** with:
- Email/password login
- Forgot password functionality
- No Manus account requirement

The current Manus OAuth is tied to the Manus hosting platform. Once you self-host, you have full control over authentication and can implement any method you prefer.
