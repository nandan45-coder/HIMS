import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import type { Page } from "@playwright/test";
export function credentials(role: string) {
  const email = role + "@demo.invalid";
  const key =
    process.env.DEMO_ACCOUNT_KEY ??
    parseEnv(readFileSync(".env", "utf8")).DEMO_ACCOUNT_KEY;
  if (!key) throw new Error("Run npm run setup first");
  return {
    email,
    password: createHmac("sha256", key)
      .update(email)
      .digest("base64url")
      .slice(0, 18),
  };
}
export async function signIn(page: Page, role = "admin") {
  const res = await page.request.post("/api/v1/auth/login", {
    headers: { "X-HIMS-Request": "1" },
    data: credentials(role),
  });
  if (!res.ok()) throw new Error("Test login failed with HTTP " + res.status());
}
