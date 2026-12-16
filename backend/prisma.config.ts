
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Load the root .env file for local development.
config({ path: "../.env", quiet: true });

// Use a temporary URL during client generation.
// At deployment/migration time, the real DATABASE_URL
// is supplied through the environment.
const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://build:build@localhost:5432/build";

export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },

  datasource: {
    url: databaseUrl,
  },
});
