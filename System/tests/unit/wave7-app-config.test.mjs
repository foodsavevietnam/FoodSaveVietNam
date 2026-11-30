import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";

// Đặt biến môi trường giả TRƯỚC khi nạp bất kỳ module dist/ nào
Object.assign(process.env, {
  NODE_ENV: "test",
  SUPABASE_URL: "http://127.0.0.1:9",
  SUPABASE_ANON_KEY: "test-anon-SECRETVALUE",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-SECRETVALUE",
  CORS_ORIGINS: "http://localhost",
  DATABASE_URL: "postgres://x:x@127.0.0.1:9/x",
  LOG_LEVEL: "error",
  AUTOMATION_ENABLED: "false"
});
delete process.env.APP_MIN_VERSION_IOS;
delete process.env.APP_MIN_VERSION_ANDROID;
delete process.env.APP_LATEST_VERSION;
delete process.env.APP_MAINTENANCE_MODE;

const require = createRequire(import.meta.url);
require("../../../dist/config/postgres").isPostgresAvailable = async () => false;
const { app } = require("../../../dist/app");
const { env } = require("../../../dist/config/env");
const { parseSemver, compareSemver } = require("../../../dist/utils/semver");

const defaults = {
  APP_MIN_VERSION_IOS: env.APP_MIN_VERSION_IOS,
  APP_MIN_VERSION_ANDROID: env.APP_MIN_VERSION_ANDROID,
  APP_LATEST_VERSION: env.APP_LATEST_VERSION,
  APP_MAINTENANCE_MODE: env.APP_MAINTENANCE_MODE
};

let server;
let baseUrl;

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (!server) return;
  await new Promise((resolve) => server.close(() => resolve()));
});

const resetEnv = () => Object.assign(env, defaults);
const getConfig = async (headers = {}) => {
  const res = await fetch(`${baseUrl}/api/v1/app/config`, { headers });
  return { res, body: await res.json() };
};

test("APP 1: mặc định 1.0.0, không bảo trì, update false, không cần đăng nhập", async () => {
  resetEnv();
  const { res, body } = await getConfig();
  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.min_version_ios, "1.0.0");
  assert.equal(body.data.min_version_android, "1.0.0");
  assert.equal(body.data.latest_version, "1.0.0");
  assert.equal(body.data.maintenance_mode, false);
  assert.deepEqual(body.data.update, { required: false, recommended: false });
  assert.equal(typeof body.data.feature_flags.push_enabled, "boolean");
  assert.equal(res.headers.get("cache-control"), "public, max-age=300");
});

test("APP 2: force-update ios và android theo min/latest riêng", async () => {
  Object.assign(env, { APP_MIN_VERSION_IOS: "2.0.0", APP_MIN_VERSION_ANDROID: "1.5.0", APP_LATEST_VERSION: "2.1.0" });
  try {
    let r = await getConfig({ "X-App-Version": "1.9.9", "X-Platform": "ios" });
    assert.deepEqual(r.body.data.update, { required: true, recommended: true });
    r = await getConfig({ "X-App-Version": "1.9.9", "X-Platform": "android" });
    assert.deepEqual(r.body.data.update, { required: false, recommended: true });
    r = await getConfig({ "X-App-Version": "1.4.0", "X-Platform": "android" });
    assert.deepEqual(r.body.data.update, { required: true, recommended: true });
    r = await getConfig({ "X-App-Version": "2.0.0", "X-Platform": "ios" });
    assert.deepEqual(r.body.data.update, { required: false, recommended: true });
    r = await getConfig({ "X-App-Version": "2.1.0", "X-Platform": "IOS" });
    assert.deepEqual(r.body.data.update, { required: false, recommended: false });
    assert.equal(r.res.headers.get("cache-control"), "no-store, private");
    assert.match(r.res.headers.get("vary") ?? "", /X-App-Version/i);
    assert.match(r.res.headers.get("vary") ?? "", /X-Platform/i);
  } finally {
    resetEnv();
  }
});

test("APP 3: header sai hoặc thiếu nền tảng thì update false, không lỗi 4xx", async () => {
  Object.assign(env, { APP_MIN_VERSION_IOS: "2.0.0", APP_LATEST_VERSION: "2.1.0" });
  try {
    for (const headers of [
      { "X-App-Version": "abc", "X-Platform": "ios" },
      { "X-App-Version": "1.0", "X-Platform": "ios" },
      { "X-App-Version": "1.0.0-beta", "X-Platform": "ios" },
      { "X-App-Version": "1.0.0", "X-Platform": "windows" },
      { "X-App-Version": "1.0.0" },
      { "X-Platform": "ios" }
    ]) {
      const { res, body } = await getConfig(headers);
      assert.equal(res.status, 200, JSON.stringify(headers));
      assert.deepEqual(body.data.update, { required: false, recommended: false }, JSON.stringify(headers));
    }
  } finally {
    resetEnv();
  }
});

test("APP 4: maintenance_mode bật được qua env", async () => {
  env.APP_MAINTENANCE_MODE = true;
  try {
    const { body } = await getConfig();
    assert.equal(body.data.maintenance_mode, true);
  } finally {
    resetEnv();
  }
});

test("APP 5: semver parse và compare", () => {
  assert.deepEqual([...parseSemver("1.2.3")], [1, 2, 3]);
  for (const bad of ["", "1", "1.2", "1.2.3.4", "a.b.c", "1.2.x", "v1.2.3", "1.2.3-rc1", "-1.0.0", null, undefined, 5]) {
    assert.equal(parseSemver(bad), null, String(bad));
  }
  assert.equal(compareSemver("1.2.3", "1.2.3"), 0);
  assert.equal(compareSemver("1.2.3", "1.2.4"), -1);
  assert.equal(compareSemver("1.10.0", "1.9.0"), 1);
  assert.equal(compareSemver("2.0.0", "1.99.99"), 1);
  assert.equal(compareSemver("1.0.0", "x"), null);
});

test("APP 6: body không chứa khóa bí mật hay URL nội bộ", async () => {
  const { res } = await getConfig();
  const text = JSON.stringify(await (await fetch(`${baseUrl}/api/v1/app/config`)).json());
  assert.equal(res.status, 200);
  for (const forbidden of ["SECRETVALUE", "test-anon", "test-service", "127.0.0.1", "postgres://", "supabase", "key", "secret"]) {
    assert.ok(!text.toLowerCase().includes(forbidden.toLowerCase()), `lộ "${forbidden}"`);
  }
  const { body } = await getConfig();
  assert.deepEqual(Object.keys(body.data).sort(), ["enabled_payment_methods", "feature_flags", "latest_version", "maintenance_mode", "min_version_android", "min_version_ios", "update"]);
  for (const v of Object.values(body.data.feature_flags)) assert.equal(typeof v, "boolean");
});
