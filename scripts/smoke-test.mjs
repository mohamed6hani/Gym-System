import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import ExcelJS from "exceljs";

const projectRoot = process.cwd();
const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), "gym-system-smoke-"));
const probe = net.createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const port = probe.address().port;
await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
const env = {
  ...process.env,
  DATABASE_URL: `file:${path.join(temporaryRoot, "gym.db").replace(/\\/g, "/")}`,
  BACKUP_DIR: path.join(temporaryRoot, "backups"),
  PORT: String(port),
  HOST: "127.0.0.1",
  NODE_ENV: "test",
};
const base = `http://127.0.0.1:${port}`;
const password = randomBytes(18).toString("base64url");
let server;
let serverOutput = "";
let checks = 0;

async function request(route, { status = 200, cookie, body, method = "GET" } = {}) {
  const isForm = body instanceof FormData;
  const response = await fetch(`${base}${route}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, status, `${method} ${route}`);
  checks++;
  const content = response.headers.get("content-type") || "";
  return {
    data: content.includes("application/json") ? await response.json() : await response.text(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}

try {
  execFileSync(process.execPath, ["scripts/db-init.mjs"], { cwd: projectRoot, env, stdio: "inherit" });
  server = spawn(process.execPath, ["dist/server/index.js"], { cwd: projectRoot, env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });
  const deadline = Date.now() + 20000;
  while (true) {
    try {
      const ready = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (ready.ok) break;
    } catch {}
    if (server.exitCode !== null || Date.now() > deadline) throw new Error("API did not start.");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  assert.equal((await request("/api/health")).data.setupComplete, false);
  assert.equal((await request("/api/auth/session")).data.needsSetup, true);
  await request("/api/members", { status: 401 });
  assert.match((await request("/")).data, /<div id="root"><\/div>/);

  const setup = await request("/api/setup", {
    method: "POST", status: 201,
    body: {
      gymNameAr: "نادي تجريبي", gymNameEn: "Smoke Test Gym",
      ownerName: "Test Owner", ownerUsername: "owner", ownerPassword: password,
      receptionistName: "Test Reception", receptionistUsername: "reception", receptionistPassword: password,
      loadDemoData: true,
    },
  });
  const owner = setup.cookie;
  assert.ok(owner);
  assert.equal(setup.data.user.role, "OWNER");
  await request("/api/setup", { method: "POST", body: {}, status: 409 });
  const plans = (await request("/api/plans", { cookie: owner })).data;
  assert.equal(plans.length, 16);
  const plan = plans.find((item) => item.durationDays === 30);
  const today = new Date().toISOString().slice(0, 10);
  const member = (await request("/api/members", {
    method: "POST", cookie: owner, status: 201,
    body: { fullName: "Integration Member", phone: "TEST-0001", planId: plan.id, membershipStart: today },
  })).data;
  assert.ok(member.membershipEnd);
  await request("/api/members", { method: "POST", cookie: owner, body: {}, status: 400 });
  await request("/api/plans", {
    method: "POST", cookie: owner, status: 201,
    body: { name: "Smoke Plan", durationDays: 10, price: 100 },
  });
  const reception = (await request("/api/auth/login", {
    method: "POST", body: { username: "reception", password },
  })).cookie;
  assert.ok(reception);
  await request("/api/plans", {
    method: "POST", cookie: reception, status: 403,
    body: { name: "Forbidden Plan", durationDays: 10, price: 100 },
  });
  await request("/api/export/members", { method: "POST", cookie: reception, status: 403 });
  assert.ok((await request("/api/members", { cookie: reception })).data.some((item) => item.id === member.id));
  await request("/api/checkins", { method: "POST", cookie: reception, status: 201, body: { memberId: member.id } });
  const payment = (await request("/api/payments", {
    method: "POST", cookie: reception, status: 201, body: { memberId: member.id, amount: 100, method: "cash" },
  })).data.payment;
  assert.match(payment.receiptNumber, /^RCPT-/);
  const renewed = (await request("/api/renewals", {
    method: "POST", cookie: reception, status: 201,
    body: { memberId: member.id, planId: plan.id, renewalDate: today, amount: 100, method: "cash" },
  })).data;
  assert.ok(renewed.renewal.paymentReceiptNumber);
  await request(`/api/members/${member.id}`, { method: "PATCH", cookie: owner, body: { archived: true } });
  await request("/api/checkins", { method: "POST", cookie: reception, status: 400, body: { memberId: member.id } });
  await request("/api/renewals", {
    method: "POST", cookie: reception, status: 400, body: { memberId: member.id, planId: plan.id },
  });
  const expired = (await request("/api/members", {
    method: "POST", cookie: owner, status: 201,
    body: { fullName: "Expired Member", phone: "TEST-0002", membershipEnd: "2020-01-01" },
  })).data;
  await request("/api/checkins", { method: "POST", cookie: reception, status: 409, body: { token: expired.qrToken } });
  await request("/api/checkins", {
    method: "POST", cookie: reception, status: 201, body: { token: expired.qrToken, overrideReason: "Integration test" },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Members");
  sheet.addRow(["ID", "Name", "Phone Number", "Membership Plan", "Notes"]);
  sheet.addRow(["SMOKE-001", "Imported Member", "TEST-0003", plan.name, "Generated test fixture"]);
  sheet.addRow(["SMOKE-002", "", "", plan.name, "Invalid test fixture"]);
  const upload = new FormData();
  upload.append("file", new Blob([await workbook.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }), "smoke-members.xlsx");
  const preview = (await request("/api/import/members", { method: "POST", cookie: owner, body: upload })).data;
  assert.deepEqual(preview.stats, { total: 2, valid: 1, blocked: 1 });
  const imported = (await request("/api/import/members", {
    method: "POST", cookie: owner, body: { previewToken: preview.previewToken },
  })).data;
  assert.equal(imported.importedCount, 1);
  assert.equal(imported.skippedCount, 1);
  const csv = (await request("/api/export/members", { method: "POST", cookie: owner })).data;
  assert.match(csv, /Imported Member/);
  const summary = (await request("/api/reports/summary", { cookie: owner })).data;
  assert.ok(summary.stats.paymentsTodayAmount >= 200);
  assert.ok(summary.stats.checkInsToday >= 2);
  assert.ok((await fs.readdir(path.join(temporaryRoot, "backups"))).some((name) => name.endsWith(".db")));
  await request("/api/auth/logout", { method: "POST", cookie: owner });
  await request("/api/members", { cookie: owner, status: 401 });
  console.log(`API smoke test passed: ${checks} requests; temporary database isolated and cleaned.`);
} catch (error) {
  console.error(serverOutput);
  throw error;
} finally {
  if (server && server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  await fs.rm(temporaryRoot, { recursive: true, force: true });
}
