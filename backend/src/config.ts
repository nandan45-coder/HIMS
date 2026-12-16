
import { config } from "dotenv";
import { z } from "zod";

config({ path: "../.env", quiet: true });

const settings = z
  .object({
    DATABASE_URL: z.string().url().optional(),

    POSTGRES_PASSWORD: z
      .string()
      .min(16)
      .refine((value) => value !== "CHANGE_ME")
      .optional(),

    DB_HOST: z.string().default("127.0.0.1"),
    DB_PORT: z.coerce.number().int().positive().default(5433),

    HOST: z.string().default(
      process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1"
    ),

    PORT: z.coerce.number().int().positive().default(4000),
  })
  .refine(
    (value) => Boolean(value.DATABASE_URL || value.POSTGRES_PASSWORD),
    {
      message: "DATABASE_URL or POSTGRES_PASSWORD is required",
    }
  )
  .safeParse(process.env);

if (!settings.success) {
  console.error("ENVIRONMENT VALIDATION ERRORS:");

  console.error(
    settings.error.issues.map((issue) => ({
      variable: issue.path.join("."),
      problem: issue.message,
    }))
  );

  throw new Error("Invalid environment configuration.");
}

const {
  DATABASE_URL,
  POSTGRES_PASSWORD,
  DB_HOST,
  DB_PORT,
  HOST,
  PORT,
} = settings.data;

export const databaseUrl =
  DATABASE_URL ??
  `postgresql://hims:${encodeURIComponent(
    POSTGRES_PASSWORD!
  )}@${DB_HOST}:${DB_PORT}/hims`;

export const server = {
  host: HOST,
  port: PORT,
};
