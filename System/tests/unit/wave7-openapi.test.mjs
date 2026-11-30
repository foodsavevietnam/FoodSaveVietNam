import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const spec = JSON.parse(readFileSync(path.join(ROOT, "System", "api-contract", "openapi.json"), "utf8"));

const REQUIRED = [
  ["/app/config", "get"],
  ["/push/devices", "post"],
  ["/push/devices", "delete"],
  ["/orders", "post"],
  ["/orders/complaints", "post"],
  ["/partner/withdrawals", "post"],
  ["/health", "get"]
];

test("spec là OpenAPI 3.1 với server /api/v1", () => {
  assert.match(spec.openapi, /^3\.1/);
  assert.equal(spec.servers[0].url, "/api/v1");
  assert.match(spec.info.description, /additive-only/);
});

test("có đủ path và method của app mobile", () => {
  for (const [route, method] of REQUIRED) {
    assert.ok(spec.paths[route]?.[method], `thiếu ${method.toUpperCase()} ${route}`);
  }
});

test("có securitySchemes bearer và endpoint công khai không đòi đăng nhập", () => {
  assert.equal(spec.components.securitySchemes.bearerAuth.scheme, "bearer");
  assert.deepEqual(spec.paths["/app/config"].get.security, []);
  assert.deepEqual(spec.paths["/health"].get.security, []);
  assert.deepEqual(spec.paths["/orders"].post.security, [{ bearerAuth: [] }]);
});

test("3 POST có tham số header Idempotency-Key và response 409/422", () => {
  const param = spec.components.parameters.IdempotencyKey;
  assert.equal(param.name, "Idempotency-Key");
  assert.equal(param.in, "header");
  assert.equal(param.required, false);
  assert.equal(param.schema.minLength, 8);
  assert.equal(param.schema.maxLength, 255);
  for (const route of ["/orders", "/orders/complaints", "/partner/withdrawals"]) {
    const op = spec.paths[route].post;
    assert.ok(op.parameters.some((p) => p.$ref === "#/components/parameters/IdempotencyKey"), `${route} thiếu Idempotency-Key`);
    assert.ok(op.responses["409"] && op.responses["422"], `${route} thiếu 409/422`);
    assert.ok(op.responses["201"].headers["Idempotent-Replayed"], `${route} thiếu header Idempotent-Replayed`);
  }
});

test("/app/config khai báo header X-App-Version và X-Platform", () => {
  const names = spec.paths["/app/config"].get.parameters.map((p) => p.name);
  assert.deepEqual(names, ["X-App-Version", "X-Platform"]);
});

test("spec đồng bộ với Zod schema (gen-openapi --check)", () => {
  const result = spawnSync(process.execPath, [path.join(ROOT, "System", "scripts", "gen-openapi.mjs"), "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
});
