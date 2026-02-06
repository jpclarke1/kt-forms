import { z } from "zod";
import { notifyOwner } from "./notification";
import { adminProcedure, publicProcedure, router } from "./trpc";
import { getClinicSettings, updateClinicSettings, getDb } from "../db";
import { sql } from "drizzle-orm";

export const systemRouter = router({
  health: publicProcedure
    .input(
      z.object({
        timestamp: z.number().min(0, "timestamp cannot be negative"),
      })
    )
    .query(() => ({
      ok: true,
    })),

  // Database ping for diagnostics - tests actual DB connection
  dbPing: publicProcedure.query(async () => {
    const start = Date.now();
    try {
      const db = await getDb();
      if (!db) {
        return { ok: false, error: "Database not configured", ms: Date.now() - start };
      }
      const connectTime = Date.now() - start;

      // Run a simple query to test actual connectivity
      const queryStart = Date.now();
      await db.execute(sql`SELECT 1`);
      const queryTime = Date.now() - queryStart;

      return {
        ok: true,
        connectMs: connectTime,
        queryMs: queryTime,
        totalMs: Date.now() - start,
      };
    } catch (error: any) {
      return {
        ok: false,
        error: error.message,
        ms: Date.now() - start
      };
    }
  }),

  notifyOwner: adminProcedure
    .input(
      z.object({
        title: z.string().min(1, "title is required"),
        content: z.string().min(1, "content is required"),
      })
    )
    .mutation(async ({ input }) => {
      const delivered = await notifyOwner(input);
      return {
        success: delivered,
      } as const;
    }),

  getClinicSettings: adminProcedure
    .query(async () => {
      return await getClinicSettings();
    }),

  updateClinicSettings: adminProcedure
    .input(
      z.object({
        clinicName: z.string().min(1, "clinic name is required"),
        clinicPhoneNumber: z.string().min(1, "clinic phone number is required"),
      })
    )
    .mutation(async ({ input }) => {
      return await updateClinicSettings({
        clinicName: input.clinicName,
        clinicPhoneNumber: input.clinicPhoneNumber,
      });
    }),
});
