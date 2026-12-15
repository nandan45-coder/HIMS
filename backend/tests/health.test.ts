import request from "supertest";
import { afterAll, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { db } from "../src/db.js";

afterAll(() => db.$disconnect());
it("reads the seeded hospital through the real API and PostgreSQL", async () => {
  const result = await request(createApp()).get("/api/v1/health").expect(200);
  expect(result.headers["x-request-id"]).toBeTruthy();
  expect(result.body).toEqual({
    data: {
      status: "ok",
      database: "connected",
      hospital: "Willowbrook Demo Hospital",
    },
  });
});
it("returns a safe error if the database is unavailable", async () => {
  const app = createApp(async () => {
    throw new Error("private connection details");
  });
  const result = await request(app).get("/api/v1/health").expect(503);
  expect(result.body.error.code).toBe("DATABASE_UNAVAILABLE");
  expect(result.text).not.toContain("private");
});
it("uses JSON errors for malformed requests and unknown routes", async () => {
  const app = createApp();
  const bad = await request(app)
    .post("/api/v1/health")
    .set("Content-Type", "application/json")
    .send("{")
    .expect(400);
  expect(bad.body.error.code).toBe("BAD_REQUEST");
  const missing = await request(app).get("/missing").expect(404);
  expect(missing.body.error.code).toBe("NOT_FOUND");
});
it("describes the live endpoint in OpenAPI", async () => {
  const result = await request(createApp())
    .get("/api/v1/openapi.json")
    .expect(200);
  expect(result.body.paths["/health"].get.responses).toHaveProperty("503");
});
