#!/usr/bin/env node
/**
 * Reproduce the browser sign-in failure with the actual error attached.
 *
 * The password grant succeeds when called directly (HTTP 200, valid
 * access_token), yet dogfood-sweep aborts with "LOGIN FAILED — still at
 * /auth/login". So the credentials are not the problem and the failure lives
 * somewhere between the form and the session cookie. This captures every
 * observable in that gap rather than guessing which one it is.
 */
import { chromium } from "playwright";
import { localStatus, apiUrl } from "./verification-env.mjs";
import { credentials, fixtures } from "./verification-seed.mjs";

const BASE = process.argv.includes("--base")
  ? process.argv[process.argv.indexOf("--base") + 1]
  : "http://127.0.0.1:3100";

const email = fixtures.users.find((u) => u.role === "owner").email;
const password = process.env.VERIFICATION_PASSWORD || credentials().password;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

const consoleErrors = [];
const authCalls = [];
const failed = [];

page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text().slice(0, 300));
});
page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 300)}`));
page.on("requestfailed", (r) =>
  failed.push(`${r.failure()?.errorText ?? "failed"} ${r.url().slice(0, 140)}`),
);
page.on("response", async (r) => {
  const u = r.url();
  if (u.includes("/auth/v1/") || u.includes("/api/auth") || u.includes("token")) {
    let body = "";
    try {
      body = (await r.text()).slice(0, 300);
    } catch {
      body = "<unreadable>";
    }
    authCalls.push({ status: r.status(), url: u.slice(0, 140), body });
  }
  if (r.status() >= 400) failed.push(`${r.status()} ${u.slice(0, 140)}`);
});

await page.goto(`${BASE}/auth/login`, { waitUntil: "domcontentloaded", timeout: 30000 });
await page.waitForTimeout(1500);

const report = { base: BASE, apiUrl, email };
report.supabaseUrlInBundle = await page.evaluate(() => {
  // What the client bundle actually believes the Supabase origin is.
  const scripts = [...document.querySelectorAll("script")].map((s) => s.src).filter(Boolean);
  return { scriptCount: scripts.length };
});

// Find the form controls the way a user would.
const emailInput = page.locator('input[type="email"], input[name="email"], #email').first();
const passwordInput = page.locator('input[type="password"], input[name="password"], #password').first();
const submit = page.locator('button[type="submit"]').first();

report.formFound = {
  email: await emailInput.count(),
  password: await passwordInput.count(),
  submit: await submit.count(),
};

if (report.formFound.email && report.formFound.password) {
  await emailInput.fill(email);
  await passwordInput.fill(password);
  await submit.click();
  // Give the client time to call auth, set cookies, and route.
  await page.waitForTimeout(6000);
}

report.finalUrl = page.url();
report.cookies = (await context.cookies()).map((c) => ({
  name: c.name,
  domain: c.domain,
  path: c.path,
  httpOnly: c.httpOnly,
  sameSite: c.sameSite,
  secure: c.secure,
  len: String(c.value ?? "").length,
}));
report.localStorageAuthKeys = await page.evaluate(() =>
  Object.keys(window.localStorage).filter((k) => k.includes("auth") || k.includes("sb-")),
);
report.visibleError = await page.evaluate(() => {
  const el = document.querySelector('[role="alert"], .error, [data-error], .text-red-500, .text-destructive');
  return el ? el.textContent.trim().slice(0, 300) : null;
});
report.authCalls = authCalls;
report.consoleErrors = [...new Set(consoleErrors)];
report.failedRequests = [...new Set(failed)];
report.verdict = report.finalUrl.includes("/auth/login") ? "LOGIN FAILED" : "LOGIN OK";

await page.screenshot({ path: "/tmp/fynvita-verify/login-diagnostic.png", fullPage: true });
console.log(JSON.stringify(report, null, 2));

await browser.close();
process.exitCode = report.verdict === "LOGIN OK" ? 0 : 1;
