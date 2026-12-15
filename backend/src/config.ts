import { config } from "dotenv";
import { z } from "zod";

config({ path: "../.env", quiet: true });
const settings = z
  .object({
    POSTGRES_PASSWORD: z
      .string()
      .min(16)
      .refine((value) => value !== "CHANGE_ME"),
    DB_HOST: z.string().default("127.0.0.1"),
    DB_PORT: z.coerce.number().int().positive().default(5433),
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().positive().default(4000),
  })
  .safeParse(process.env);
if (!settings.success)
  throw new Error(
    "Invalid database or server settings. Run npm run setup and check .env.",
  );
const { POSTGRES_PASSWORD, DB_HOST, DB_PORT, HOST, PORT } = settings.data;
export const databaseUrl = `postgresql://hims:${encodeURIComponent(POSTGRES_PASSWORD)}@${DB_HOST}:${DB_PORT}/hims`;
export const server = { host: HOST, port: PORT };
