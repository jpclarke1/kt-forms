import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { verifyToken, getUserById } from "../services/standaloneAuth";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;

  // Try standalone auth token
  const standaloneToken = opts.req.cookies?.standalone_auth_token;
  if (standaloneToken) {
    try {
      const payload = verifyToken(standaloneToken);
      if (payload) {
        const standaloneUser = await getUserById(payload.userId);
        if (standaloneUser && standaloneUser.isActive) {
          user = standaloneUser as User;
        }
      }
    } catch (error) {
      // Authentication failed
      user = null;
    }
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
