import { defineConfig } from "drizzle-kit";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run drizzle commands");
}

const isLocalhost = connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

// Ensure SSL is in the connection string for remote databases
let finalConnectionString = connectionString;
if (!isLocalhost && !connectionString.includes('sslmode=')) {
  const separator = connectionString.includes('?') ? '&' : '?';
  finalConnectionString = connectionString + separator + 'sslmode=require';
}

export default defineConfig({
  schema: "./drizzle/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: finalConnectionString,
  },
});
