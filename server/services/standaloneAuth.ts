import bcrypt from "bcrypt";
import { v4 as uuidv4 } from 'uuid';
import jwt from "jsonwebtoken";
import { getDb } from "../db";
import { users, inviteLinks, passwordResetTokens, moduloSessions } from "../../drizzle/schema";
import { eq, and, gt, isNull } from "drizzle-orm";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key";
const SALT_ROUNDS = 12;

export interface JWTPayload {
  userId: number;
  email: string;
  name: string;
  role: string;
  iat?: number;
  exp?: number;
}

/**
 * Hash a password using bcrypt
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * Verify a password against a hash
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * Generate a JWT token for a user
 */
export function generateToken(user: { id: number; email: string | null; name: string | null; role: string }): string {
  const payload: JWTPayload = {
    userId: user.id,
    email: user.email || "",
    name: user.name || "",
    role: user.role,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

/**
 * Verify and decode a JWT token
 */
export function verifyToken(token: string): JWTPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as JWTPayload;
  } catch {
    return null;
  }
}

/**
 * Login with email and password
 */
export async function loginWithPassword(email: string, password: string): Promise<{
  success: boolean;
  token?: string;
  user?: { id: number; name: string | null; email: string | null; role: string };
  error?: string;
}> {
  const db = await getDb();
  if (!db) {
    return { success: false, error: "Database connection failed" };
  }

  // Find user by email
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.toLowerCase()))
    .limit(1);

  if (!user) {
    return { success: false, error: "Invalid email or password" };
  }

  if (!user.isActive) {
    return { success: false, error: "Account is deactivated. Please contact an administrator." };
  }

  if (!user.passwordHash) {
    return { success: false, error: "Password login not set up for this account. Please use the forgot password feature." };
  }

  // Verify password
  const isValid = await verifyPassword(password, user.passwordHash);
  if (!isValid) {
    return { success: false, error: "Invalid email or password" };
  }

  // Update last signed in
  await db
    .update(users)
    .set({ lastSignedIn: new Date() })
    .where(eq(users.id, user.id));

  // Generate token
  const token = generateToken(user);

  return {
    success: true,
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  };
}

/**
 * Register a new user via invite link
 */
export async function registerWithInvite(
  inviteToken: string,
  name: string,
  email: string,
  password: string
): Promise<{
  success: boolean;
  token?: string;
  user?: { id: number; name: string | null; email: string | null; role: string };
  error?: string;
}> {
  const db = await getDb();
  if (!db) {
    return { success: false, error: "Database connection failed" };
  }

  // Validate invite token
  const [invite] = await db
    .select()
    .from(inviteLinks)
    .where(
      and(
        eq(inviteLinks.token, inviteToken),
        gt(inviteLinks.expiresAt, new Date()),
        isNull(inviteLinks.usedAt)
      )
    )
    .limit(1);

  if (!invite) {
    return { success: false, error: "Invalid or expired invite link" };
  }

  // Check if email already exists
  const [existingUser] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.toLowerCase()))
    .limit(1);

  if (existingUser) {
    return { success: false, error: "An account with this email already exists" };
  }

  // Hash password
  const passwordHash = await hashPassword(password);

  // Generate unique openId for the user
  const openId = `local_${uuidv4().replace(/-/g, '')}`;  

  // Create user
  const [newUser] = await db
    .insert(users)
    .values({
      openId,
      name,
      email: email.toLowerCase(),
      passwordHash,
      loginMethod: "password",
      role: "user", // Default to user role
      roleId: invite.roleId,
      isActive: true,
    })
    .returning();

  // Mark invite as used
  await db
    .update(inviteLinks)
    .set({
      usedAt: new Date(),
      usedById: newUser.id,
    })
    .where(eq(inviteLinks.id, invite.id));

  // Generate token
  const token = generateToken({
    id: newUser.id,
    email: email.toLowerCase(),
    name,
    role: "user",
  });

  return {
    success: true,
    token,
    user: {
      id: newUser.id,
      name,
      email: email.toLowerCase(),
      role: "user",
    },
  };
}

/**
 * Generate a password reset token
 */
export async function generatePasswordResetToken(email: string): Promise<{
  success: boolean;
  token?: string;
  error?: string;
}> {
  const db = await getDb();
  if (!db) {
    return { success: false, error: "Database connection failed" };
  }

  // Find user by email
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.toLowerCase()))
    .limit(1);

  if (!user) {
    // Don't reveal if user exists or not
    return { success: true };
  }

  if (!user.isActive) {
    return { success: true }; // Don't reveal account status
  }

  // Generate token
  const token = uuidv4().replace(/-/g, '') + uuidv4().replace(/-/g, '').slice(0, 32);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  // Save token
  await db.insert(passwordResetTokens).values({
    userId: user.id,
    token,
    expiresAt,
  });

  return { success: true, token };
}

/**
 * Reset password using a token
 */
export async function resetPasswordWithToken(
  token: string,
  newPassword: string
): Promise<{
  success: boolean;
  error?: string;
}> {
  const db = await getDb();
  if (!db) {
    return { success: false, error: "Database connection failed" };
  }

  // Find valid token
  const [resetToken] = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.token, token),
        gt(passwordResetTokens.expiresAt, new Date()),
        isNull(passwordResetTokens.usedAt)
      )
    )
    .limit(1);

  if (!resetToken) {
    return { success: false, error: "Invalid or expired reset link" };
  }

  // Hash new password
  const passwordHash = await hashPassword(newPassword);

  // Update user password
  await db
    .update(users)
    .set({ passwordHash, loginMethod: "password" })
    .where(eq(users.id, resetToken.userId));

  // Mark token as used
  await db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(eq(passwordResetTokens.id, resetToken.id));

  return { success: true };
}

/**
 * Validate an invite token
 */
export async function validateInviteToken(token: string): Promise<{
  valid: boolean;
  expiresAt?: Date;
}> {
  const db = await getDb();
  if (!db) {
    return { valid: false };
  }

  const [invite] = await db
    .select()
    .from(inviteLinks)
    .where(
      and(
        eq(inviteLinks.token, token),
        gt(inviteLinks.expiresAt, new Date()),
        isNull(inviteLinks.usedAt)
      )
    )
    .limit(1);

  if (!invite) {
    return { valid: false };
  }

  return { valid: true, expiresAt: invite.expiresAt };
}

/**
 * Get user by ID - with in-memory cache for performance
 */
const userCache = new Map<number, { user: any; timestamp: number }>();
const USER_CACHE_TTL = 60000; // 1 minute cache

export async function getUserById(userId: number) {
  // Check cache first
  const cached = userCache.get(userId);
  if (cached && Date.now() - cached.timestamp < USER_CACHE_TTL) {
    return cached.user;
  }

  const start = Date.now();
  const db = await getDb();
  if (!db) {
    return null;
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const result = user || null;

  // Cache the result
  if (result) {
    userCache.set(userId, { user: result, timestamp: Date.now() });
  }

  console.log(`[DB] getUserById took ${Date.now() - start}ms (cache miss)`);
  return result;
}

/**
 * Set password for an existing user (for admin setup)
 */
export async function setUserPassword(userId: number, password: string): Promise<boolean> {
  const db = await getDb();
  if (!db) {
    return false;
  }

  const passwordHash = await hashPassword(password);
  
  await db
    .update(users)
    .set({ passwordHash, loginMethod: "password" })
    .where(eq(users.id, userId));

  return true;
}

/**
 * Create a Modulo session linked to a Manus user
 * This allows users to stay logged in via Manus cookie
 */
export async function createModuloSession(manusOpenId: string, moduloUserId: number) {
  const db = await getDb();
  if (!db) {
    return { success: false, error: "Database connection failed" };
  }
  
  // Delete any existing sessions for this Manus user
  await db.delete(moduloSessions)
    .where(eq(moduloSessions.manusOpenId, manusOpenId));
  
  // Create new session (expires in 7 days)
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);
  
  await db.insert(moduloSessions).values({
    manusOpenId,
    moduloUserId,
    expiresAt,
  });
  
  return { success: true };
}

/**
 * Get Modulo session by Manus openId
 */
export async function getModuloSession(manusOpenId: string) {
  const db = await getDb();
  if (!db) {
    return null;
  }
  
  const [session] = await db.select()
    .from(moduloSessions)
    .where(
      and(
        eq(moduloSessions.manusOpenId, manusOpenId),
        gt(moduloSessions.expiresAt, new Date())
      )
    )
    .limit(1);
  
  if (!session) {
    return null;
  }
  
  // Get the Modulo user
  const user = await getUserById(session.moduloUserId);
  return user;
}

/**
 * Delete Modulo session for a Manus user (logout)
 */
export async function deleteModuloSession(manusOpenId: string) {
  const db = await getDb();
  if (!db) {
    return;
  }
  await db.delete(moduloSessions)
    .where(eq(moduloSessions.manusOpenId, manusOpenId));
}
