import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { root, workdir, apiUrl, localStatus } from "../../../scripts/verification-env.mjs";
import { fixtures, credentials, authenticatedClient } from "../../../scripts/verification-seed.mjs";
import { assertRuntimeProvenance } from "../../../scripts/verification-provenance.mjs";

const baseUrl = "http://127.0.0.1:3100";
const evidenceDirectory = join(root, "docs/specs/evidence");
const evidence = { startedAt: new Date().toISOString(), checks: [], errors: [], cleanup: [] };
const owner = fixtures.users.find((user) => user.role === "owner");
const other = fixtures.users.find((user) => user.role === "other");
const status = localStatus();
const admin = createClient(apiUrl, status.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
let browser;
let page;
let stage = "runtime provenance";
let originalRole;
let roleChanged = false;
let budgetId;
const check = (name) => { evidence.checks.push(name); console.log(`PASS: ${name}`); };
const dbResult = ({ data, error }) => { assert.equal(error, null); return data; };
const provenance = () => assertRuntimeProvenance({ projectRoot: root, mode: "web", registryDirectory: workdir, baseUrl, expectedRunId: evidence.runtime?.runId });

try {
  evidence.runtime = await provenance();
  originalRole = dbResult(await admin.from("profiles").select("role").eq("id", owner.id).single()).role;
  dbResult(await admin.from("profiles").update({ role: "premium" }).eq("id", owner.id));
  roleChanged = true;
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(90000);
  page.on("pageerror", (error) => evidence.errors.push(error.message));
  evidence.network = [];
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.pathname.startsWith("/auth/") || url.pathname.startsWith("/api/")) {
      evidence.network.push({ path: url.pathname, method: response.request().method(), status: response.status() });
    }
  });
  stage = "open login";
  await page.goto(`${baseUrl}/auth/login`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { state: "visible" });
  await page.getByRole("button", { name: "Sign In", exact: true }).waitFor({ state: "visible" });
  await page.fill('input[type="email"]', owner.email);
  await page.fill('input[type="password"]', credentials().password);
  assert.equal(await page.locator('input[type="email"]').inputValue(), owner.email);
  stage = "initial login submit";
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      stage = `login navigation ${attempt + 1}`;
      await page.waitForURL((url) => !url.pathname.startsWith("/auth/login"), { timeout: 30000 });
      break;
    } catch (error) {
      if (attempt === 1) throw error;
      stage = "retry login submit";
      await page.getByRole("button", { name: "Sign In", exact: true }).click();
    }
  }
  check("Real owner login using local Supabase session");
  stage = "budget workflow";
  await page.goto(`${baseUrl}/financial/budget`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Create Budget", exact: true }).click();
  await page.locator("#budget-category").selectOption("pets");
  await page.locator("#budget-amount").fill("125.25");
  await page.locator("#budget-form-period").selectOption("biweekly");
  await page.locator("#budget-alert").fill("0");
  await page.locator("#budget-rollover").check();
  const createdResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/financial/budgets" && response.request().method() === "POST");
  await page.getByRole("button", { name: "Save Budget", exact: true }).click();
  const created = await createdResponse;
  assert.equal(created.status(), 201);
  const createdBody = await created.json();
  budgetId = createdBody.data.id;
  assert.equal(typeof budgetId, "string");
  const budgetName = createdBody.data.name;
  const card = () => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: budgetName, exact: true }) });
  await card().getByRole("button", { name: `Edit ${budgetName}`, exact: true }).waitFor();
  assert.equal(await page.locator("select").first().inputValue(), "biweekly");
  const stored = dbResult(await admin.from("budgets").select("*").eq("id", budgetId).single());
  assert.equal(stored.user_id, owner.id);
  assert.equal(Number(stored.amount), 125.25);
  assert.equal(stored.period, "biweekly");
  assert.equal(stored.rollover_enabled, true);
  assert.equal(Number(stored.alert_threshold), 0);
  check("Create persists amount, period, rollover, and zero alert threshold for the authenticated owner");
  check("New budget immediately appears under its selected period");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("select").first().selectOption("biweekly");
  await card().getByRole("button", { name: `Edit ${budgetName}`, exact: true }).click();
  assert.equal(await page.locator("#budget-amount").inputValue(), "125.25");
  assert.equal(await page.locator("#budget-alert").inputValue(), "0");
  assert.equal(await page.locator("#budget-rollover").isChecked(), true);
  check("Reload reads persisted budget values");
  await page.locator("#budget-amount").fill("600");
  const editedResponse = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/financial/budgets/${budgetId}` && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Save Budget", exact: true }).click();
  assert.equal((await editedResponse).status(), 200);
  await page.locator("#budget-amount").waitFor({ state: "hidden" });
  assert.equal(Number(dbResult(await admin.from("budgets").select("amount").eq("id", budgetId).single()).amount), 600);
  check("Edit persists the new amount");

  stage = "invalid budget API payloads";
  const ownerClient = await authenticatedClient(owner);
  const { data: { session: ownerSession } } = await ownerClient.auth.getSession();
  assert.ok(ownerSession?.access_token);
  const ownerHeaders = {
    Authorization: `Bearer ${ownerSession.access_token}`,
    "Content-Type": "application/json",
  };
  const ownerBudgets = async () => dbResult(await admin.from("budgets")
    .select("*").eq("user_id", owner.id).order("id"));
  const beforeInvalidRequests = await ownerBudgets();
  const validInput = { name: "Invalid request verification", category: "pets", budgetedAmount: 25, period: "monthly" };
  const invalidFields = [
    { name: "   " },
    { budgetedAmount: "25" },
    { budgetedAmount: 0 },
    { budgetedAmount: 1.001 },
    { budgetedAmount: 10000000000000 },
    { period: "daily" },
    { rolloverEnabled: "false" },
    { alertThreshold: 80.5 },
  ];
  for (const method of ["POST", "PATCH"]) {
    const url = `${baseUrl}/api/financial/budgets${method === "PATCH" ? `/${budgetId}` : ""}`;
    const invalidBodies = [
      "{", "null", "[]",
      ...invalidFields.map(fields => JSON.stringify(method === "POST" ? { ...validInput, ...fields } : fields)),
      ...(method === "PATCH" ? ["{}", JSON.stringify({ isActive: "false" })] : []),
    ];
    for (const body of invalidBodies) {
      const response = await fetch(url, { method, headers: ownerHeaders, body });
      assert.equal(response.status, 400, `${method} must reject invalid payload ${body}`);
      assert.equal(typeof (await response.json()).error, "string");
    }
    assert.deepEqual(await ownerBudgets(), beforeInvalidRequests);
    check(`${method} rejects ${invalidBodies.length} invalid payloads without changing the database`);
  }

  stage = "account isolation";
  const foreignClient = await authenticatedClient(other);
  const { data: { session } } = await foreignClient.auth.getSession();
  const headers = { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" };
  const foreignPatch = await fetch(`${baseUrl}/api/financial/budgets/${budgetId}`, { method: "PATCH", headers, body: JSON.stringify({ budgetedAmount: 999 }) });
  assert.equal(foreignPatch.status, 404);
  const foreignDelete = await fetch(`${baseUrl}/api/financial/budgets/${budgetId}`, { method: "DELETE", headers });
  assert.equal(foreignDelete.status, 404);
  const foreignRead = await fetch(`${baseUrl}/api/financial/budgets?period=biweekly&activeOnly=true`, { headers });
  assert.equal(foreignRead.status, 200);
  assert.equal((await foreignRead.json()).data.some((budget) => budget.id === budgetId), false);
  assert.equal(Number(dbResult(await admin.from("budgets").select("amount").eq("id", budgetId).single()).amount), 600);
  check("Second authenticated account cannot read, update, or delete the owner's budget");

  await page.goto(`${baseUrl}/credit-builder/budget`, { waitUntil: "domcontentloaded" });
  await page.locator("select").first().selectOption("biweekly");
  await card().getByRole("button", { name: `Edit ${budgetName}`, exact: true }).click();
  assert.equal(await page.locator("#budget-amount").inputValue(), "600");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  check("Credit-builder budget entry point reads the same persisted data");
  await page.screenshot({ path: join(evidenceDirectory, "verification-budget-browser.png"), fullPage: true });
  await card().getByRole("button", { name: `Delete ${budgetName}`, exact: true }).click();
  const deletedResponse = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/financial/budgets/${budgetId}` && response.request().method() === "DELETE");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  assert.equal((await deletedResponse).status(), 200);
  assert.equal(dbResult(await admin.from("budgets").select("id").eq("id", budgetId)).length, 0);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("select").first().selectOption("biweekly");
  await page.getByRole("button", { name: "Create Your First Budget", exact: true }).waitFor();
  assert.equal(await card().count(), 0);
  check("Confirmed delete removes the database row and remains deleted after reload");
  await provenance();
  check("Runtime provenance matches the current source before and after the workflow");
  assert.deepEqual(evidence.errors, []);
} catch (error) {
  evidence.errors.push(error.message);
  evidence.failureStage = stage;
  if (page && !page.isClosed()) {
    evidence.failurePath = new URL(page.url()).pathname;
    evidence.visibleButtons = await page.getByRole("button").allTextContents().catch(() => []);
    await page.screenshot({ path: join(evidenceDirectory, "verification-budget-browser-failure.png"), fullPage: true }).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (budgetId) {
    const { error } = await admin.from("budgets").delete().eq("id", budgetId).eq("user_id", owner.id);
    if (error) { evidence.errors.push("Failed to clean up verification budget"); process.exitCode = 1; }
    else evidence.cleanup.push("Verification budget removed");
  }
  if (roleChanged) {
    const { error } = await admin.from("profiles").update({ role: originalRole }).eq("id", owner.id);
    if (error) { evidence.errors.push("Failed to restore fixture profile role"); process.exitCode = 1; }
    else evidence.cleanup.push("Fixture profile role restored");
  }
  evidence.finishedAt = new Date().toISOString();
  evidence.status = evidence.errors.length ? "FAIL" : "PASS";
  writeFileSync(join(evidenceDirectory, "verification-budget-browser.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify({ status: evidence.status, checks: evidence.checks.length, errors: evidence.errors, cleanup: evidence.cleanup }));
}
