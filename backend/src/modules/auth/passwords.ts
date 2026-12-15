import { argon2id, hash, verify } from "argon2";
import { randomBytes } from "node:crypto";

export function hashPassword(password: string) {
  return hash(password, {
    type: argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}
const dummy = hashPassword(randomBytes(32).toString("hex"));
export async function matches(password: string, encoded?: string) {
  const ok = await verify(encoded ?? (await dummy), password);
  return !!encoded && ok;
}
