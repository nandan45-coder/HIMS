import { parseEnv } from "node:util";
import { appendFileSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const directory = process.argv[2] ?? ".";
mkdirSync(directory, { recursive: true });
const template = readFileSync(".env.example", "utf8");
try {
  writeFileSync(
    join(directory, ".env"),
    template
      .replace("CHANGE_ME", randomBytes(32).toString("hex"))
      .replace("GENERATE_LOCALLY", randomBytes(32).toString("hex")),
    { flag: "wx", mode: 0o600 },
  );
  console.log("Created local .env with a random database password.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log("Preserved existing .env.");
}
const path = join(directory, ".env");
let key = parseEnv(readFileSync(path, "utf8")).DEMO_ACCOUNT_KEY;
if (!key) {
  key = randomBytes(32).toString("hex");
  appendFileSync(path, "\nDEMO_ACCOUNT_KEY=" + key + "\n");
}
if (key.length < 32)
  throw new Error("Set a random DEMO_ACCOUNT_KEY of at least 32 characters.");
const accounts = [
  "admin",
  "reception",
  "doctor",
  "nurse",
  "billing",
  "lab",
].map((role) => {
  const email = role + "@demo.invalid";
  const password = createHmac("sha256", key)
    .update(email)
    .digest("base64url")
    .slice(0, 18);
  return "| " + role.toUpperCase() + " | " + email + " | `" + password + "` |";
});
writeFileSync(
  join(directory, "DEMO-LOGINS.md"),
  [
    "# Private HIMS demo logins",
    "",
    "Open http://127.0.0.1:5173/login. These are the initial fictional demo credentials. Passwords changed or reset later take precedence. Never publish this file.",
    "",
    "| Role | Email | Initial password |",
    "| --- | --- | --- |",
    ...accounts,
    "",
  ].join("\n"),
  { mode: 0o600 },
);
console.log(
  "Private evaluation instructions saved to " +
    join(directory, "DEMO-LOGINS.md"),
);
