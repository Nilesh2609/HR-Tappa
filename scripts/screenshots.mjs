#!/usr/bin/env node
// Screenshots of HR-Tappa with sample data, signed in as admin / manager / worker.
// LOCAL ONLY: starts a throwaway Convex backend on this machine plus `next dev` with Clerk
// swapped for a local test sign-in, then drives Chromium with Playwright.
// Never touches the live or dev cloud databases. See docs/screenshots.md.
//
//   node scripts/screenshots.mjs <outDir> [--roles admin,worker] [--routes /admin,/me]
//        [--viewports phone,laptop] [--config shots.json] [--keep-running]

import { spawn, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

// ---------- options ----------

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const value = argv[i + 1];
  argv.splice(i, 2);
  return value;
};
const has = (name) => {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return false;
  argv.splice(i, 1);
  return true;
};
const keepRunning = has("keep-running");
const rolesOpt = flag("roles");
const routesOpt = flag("routes");
const viewportsOpt = flag("viewports");
const configOpt = flag("config");
// --lang en|de: the app language (a saved-language cookie); default = the app's default.
const langOpt = flag("lang");
const BACKEND_PORT = Number(flag("backend-port") ?? 3218);
const NEXT_PORT = Number(flag("port") ?? 3123);
const ISSUER_PORT = Number(flag("issuer-port") ?? BACKEND_PORT + 2);
const outDir = argv[0];
if (!outDir) {
  console.error(
    "Usage: node scripts/screenshots.mjs <outDir> [--roles admin,manager,worker,public]\n" +
      "       [--routes /admin,/me] [--viewports phone,laptop] [--config shots.json] [--keep-running]",
  );
  process.exit(1);
}

const VIEWPORTS = {
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true },
  laptop: { width: 1440, height: 900, isMobile: false, hasTouch: false },
  // Extra widths for layout checks (not in the default run): --viewports phone360,w768,…
  phone360: { width: 360, height: 780, isMobile: true, hasTouch: true },
  w768: { width: 768, height: 1024, isMobile: false, hasTouch: false },
  w1024: { width: 1024, height: 800, isMobile: false, hasTouch: false },
  w1280: { width: 1280, height: 800, isMobile: false, hasTouch: false },
};

// Default list. `{token:Hotel}` becomes that place's sticker token. `reseed: true` = the page
// changes data (a tap clocks in/out), so the sample data is reset before each visit.
const DEFAULT_SHOTS = [
  { role: "admin", path: "/admin" },
  { role: "admin", path: "/admin/timesheet" },
  { role: "admin", path: "/admin/employees" },
  { role: "admin", path: "/admin/sticker" },
  { role: "admin", path: "/schedule" },
  { role: "admin", path: "/me" },
  { role: "manager", path: "/schedule" },
  { role: "manager", path: "/me" },
  { role: "worker", path: "/me" },
  { role: "worker", path: "/tap?t={token:Hotel}", reseed: true },
  { role: "public", path: "/sign-in" },
  { role: "public", path: "/not-registered" },
];

let shots = configOpt
  ? JSON.parse(fs.readFileSync(path.resolve(configOpt), "utf8"))
  : DEFAULT_SHOTS;
if (rolesOpt) {
  const roles = rolesOpt.split(",");
  shots = shots.filter((s) => roles.includes(s.role));
}
if (routesOpt) {
  const routes = routesOpt.split(",");
  shots = shots.filter((s) => routes.includes(s.path.split("?")[0]));
}
const viewports = (viewportsOpt ?? "phone,laptop").split(",");
for (const v of viewports) {
  if (!VIEWPORTS[v]) throw new Error(
      `Unknown viewport ${v} (${Object.keys(VIEWPORTS).join(", ")})`,
    );
}

// ---------- helpers ----------

const STATE = path.join(os.homedir(), ".cache", "hr-tappa-screenshots");
const children = [];
const log = (...a) => console.log("[shots]", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// `next dev` rewrites tsconfig.json (adds the .next-local type folders) and AGENTS.md on start.
// Those are shared project files, so we put them back exactly as they were.
const touchedByNext = ["tsconfig.json", "AGENTS.md"].map((f) =>
  path.join(ROOT, f),
);
const originals = new Map();
function snapshotProjectFiles() {
  for (const f of touchedByNext) {
    if (fs.existsSync(f)) originals.set(f, fs.readFileSync(f));
  }
}
function restoreProjectFiles() {
  for (const [f, content] of originals) {
    try {
      if (!fs.readFileSync(f).equals(content)) fs.writeFileSync(f, content);
    } catch {
      // file removed meanwhile: leave it
    }
  }
}

function cleanup() {
  restoreProjectFiles();
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM"); // whole process group (next dev spawns workers)
    } catch {
      try {
        child.kill("SIGTERM");
      } catch {
        // already gone
      }
    }
  }
}
process.on("exit", cleanup);
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    cleanup();
    process.exit(130);
  });
}

function start(cmd, args, opts) {
  const logFile = fs.openSync(opts.log, "w");
  const child = spawn(cmd, args, {
    cwd: opts.cwd ?? ROOT,
    env: opts.env ?? process.env,
    stdio: ["ignore", logFile, logFile],
    detached: true,
  });
  children.push(child);
  return child;
}

async function waitFor(url, what, timeoutMs, ok = (r) => r.ok) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      if (ok(await fetch(url))) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error(`${what} did not start (${url}); see logs in ${STATE}`);
}

function b64url(input) {
  return Buffer.from(input).toString("base64url");
}

// ---------- 1. Convex backend binary (same cache folder as `npx convex dev --local`) ----------

async function backendBinary() {
  const dir = path.join(os.homedir(), ".cache", "convex", "binaries");
  const existing = fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((v) => fs.existsSync(path.join(dir, v, "convex-local-backend")))
        .sort()
    : [];
  if (existing.length > 0) {
    return path.join(dir, existing.at(-1), "convex-local-backend");
  }
  if (process.platform !== "linux" && process.platform !== "darwin") {
    throw new Error("Only Linux and macOS are supported.");
  }
  const res = await fetch(
    "https://version.convex.dev/v1/local_backend_version",
  );
  const { version } = await res.json();
  const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
  const target =
    process.platform === "linux"
      ? `${arch}-unknown-linux-gnu`
      : `${arch}-apple-darwin`;
  const zipUrl = `https://github.com/get-convex/convex-backend/releases/download/${version}/convex-local-backend-${target}.zip`;
  log(`downloading Convex local backend ${version} (~65 MB) …`);
  const zip = await fetch(zipUrl);
  if (!zip.ok) throw new Error(`Download failed: ${zip.status} ${zipUrl}`);
  const dest = path.join(dir, version);
  fs.mkdirSync(dest, { recursive: true });
  const zipPath = path.join(dest, "backend.zip");
  fs.writeFileSync(zipPath, Buffer.from(await zip.arrayBuffer()));
  execFileSync("unzip", ["-o", zipPath, "-d", dest], { stdio: "ignore" });
  fs.rmSync(zipPath);
  const bin = path.join(dest, "convex-local-backend");
  fs.chmodSync(bin, 0o755);
  return bin;
}

// ---------- 2. start everything ----------

async function startBackend() {
  const bin = await backendBinary();
  const dataDir = path.join(STATE, "backend");
  fs.rmSync(dataDir, { recursive: true, force: true }); // fresh database every run
  fs.mkdirSync(dataDir, { recursive: true });
  const name = "hr-tappa-screenshots";
  const secret = crypto.randomBytes(32).toString("hex");
  const adminKey = execFileSync(bin, [
    "keygen",
    "admin-key",
    "--instance-name",
    name,
    "--instance-secret",
    secret,
  ])
    .toString()
    .trim();
  start(
    bin,
    [
      "--port",
      String(BACKEND_PORT),
      "--site-proxy-port",
      String(BACKEND_PORT + 1),
      "--instance-name",
      name,
      "--instance-secret",
      secret,
      "--local-storage",
      path.join(dataDir, "storage"),
      path.join(dataDir, "db.sqlite3"),
    ],
    { log: path.join(STATE, "backend.log") },
  );
  const url = `http://127.0.0.1:${BACKEND_PORT}`;
  await waitFor(`${url}/instance_name`, "Convex local backend", 60_000);
  log(`Convex local backend at ${url}`);
  return { url, adminKey };
}

async function setEnv(backend, name, value) {
  const res = await fetch(`${backend.url}/api/update_environment_variables`, {
    method: "POST",
    headers: {
      Authorization: `Convex ${backend.adminKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ changes: [{ name, value }] }),
  });
  if (!res.ok) throw new Error(`Setting ${name} failed: ${await res.text()}`);
}

function deployFunctions(backend) {
  // --env-file makes the CLI use ONLY this file (it ignores .env.local and any cloud deployment).
  const envFile = path.join(STATE, "local.env");
  fs.writeFileSync(
    envFile,
    `CONVEX_SELF_HOSTED_URL=${backend.url}\nCONVEX_SELF_HOSTED_ADMIN_KEY=${backend.adminKey}\n`,
  );
  log("pushing Convex functions to the local backend …");
  execFileSync(
    "npx",
    [
      "convex",
      "deploy",
      "--env-file",
      envFile,
      "--codegen",
      "disable",
      "--typecheck",
      "disable",
    ],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, CONVEX_DEPLOY_KEY: "" },
    },
  );
}

async function runSeed(backend, args = {}) {
  return await runInternal(backend, "localSeed:seed", args);
}

async function runInternal(backend, name, args = {}) {
  const { ConvexHttpClient } = await import("convex/browser");
  const client = new ConvexHttpClient(backend.url);
  client.setAdminAuth(backend.adminKey);
  // Internal mutation: callable here only because we hold the local backend's admin key.
  return await client.mutation(name, args);
}

/**
 * A tiny sign-in issuer on this machine (stands in for Clerk). The local Convex backend gets
 * CLERK_JWT_ISSUER_DOMAIN = this address, so the unchanged convex/auth.config.ts trusts it:
 * Convex reads /.well-known/openid-configuration, then the public key from /jwks. Test tokens
 * are signed with a one-off key made here, so nothing outside this run can make one.
 */
async function startIssuer() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwk = {
    ...publicKey.export({ format: "jwk" }),
    kid: "local",
    alg: "RS256",
    use: "sig",
  };
  const issuer = `http://127.0.0.1:${ISSUER_PORT}`;
  const docs = {
    "/.well-known/openid-configuration": {
      issuer,
      jwks_uri: `${issuer}/jwks`,
      authorization_endpoint: `${issuer}/authorize`,
      response_types_supported: ["id_token"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
    },
    "/jwks": { keys: [jwk] },
  };
  const server = http.createServer((req, res) => {
    const doc = docs[(req.url ?? "").split("?")[0]];
    res.writeHead(doc ? 200 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify(doc ?? { error: "not found" }));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(ISSUER_PORT, "127.0.0.1", resolve);
  });
  server.unref(); // don't keep the script alive on its own
  log(`local sign-in issuer at ${issuer}`);

  const tokenFor = (email, name) => {
    const header = b64url(
      JSON.stringify({ alg: "RS256", typ: "JWT", kid: "local" }),
    );
    const nowSec = Math.floor(Date.now() / 1000);
    const payload = b64url(
      JSON.stringify({
        iss: issuer,
        aud: "convex",
        sub: `local:${email}`,
        email,
        email_verified: true,
        name,
        iat: nowSec,
        exp: nowSec + 12 * 3600,
      }),
    );
    const sig = crypto
      .sign("RSA-SHA256", Buffer.from(`${header}.${payload}`), privateKey)
      .toString("base64url");
    return `${header}.${payload}.${sig}`;
  };
  return { issuer, tokenFor };
}

async function startNext(backendUrl) {
  log("starting next dev (first page compile can take a minute) …");
  snapshotProjectFiles();
  start(
    path.join(ROOT, "node_modules", ".bin", "next"),
    ["dev", "--port", String(NEXT_PORT)],
    {
      log: path.join(STATE, "next.log"),
      env: {
        ...process.env,
        NEXT_PUBLIC_LOCAL_AUTH: "1",
        NEXT_PUBLIC_CONVEX_URL: backendUrl,
        // Placeholders so nothing reads real keys; the Clerk stand-in ignores them.
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
        CLERK_SECRET_KEY: "",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  );
  // "localhost", not 127.0.0.1: next dev only serves its dev scripts to localhost by default.
  const url = `http://localhost:${NEXT_PORT}`;
  await waitFor(
    `${url}/not-registered`,
    "next dev",
    180_000,
    (r) => r.status < 500,
  );
  restoreProjectFiles();
  log(`app at ${url}`);
  return url;
}

// ---------- 3. screenshots ----------

function loadPlaywright() {
  const candidates = [
    "playwright",
    "/opt/node-tools/node_modules/playwright",
    ...(process.env.NODE_PATH ?? "")
      .split(":")
      .filter(Boolean)
      .map((p) => path.join(p, "playwright")),
  ];
  try {
    const globalRoot = execFileSync("npm", ["root", "-g"]).toString().trim();
    candidates.push(path.join(globalRoot, "playwright"));
  } catch {
    // no npm global root
  }
  for (const c of candidates) {
    try {
      return require(c);
    } catch {
      // try the next one
    }
  }
  throw new Error(
    "Playwright not found (install it globally: npm i -g playwright).",
  );
}

/** Waits until the page shows real content: no "Loading…" placeholders, no "loading…" text. */
async function settle(page) {
  await page
    .waitForFunction(
      () => {
        const busy = [...document.querySelectorAll('[role="status"]')].some(
          (el) => /loading/i.test(el.textContent ?? ""),
        );
        const text = document.body?.innerText ?? "";
        return (
          !busy && !/^\s*loading…?\s*$/im.test(text) && text.trim().length > 0
        );
      },
      undefined,
      { timeout: 45_000 },
    )
    .catch(() => log("  (still loading after 45s, taking the shot anyway)"));
  await page.evaluate(() => document.fonts?.ready);
  await sleep(700);
}

/**
 * One small Playwright step from a config entry (to open a dialog, press a button …).
 * Selectors are Playwright selectors, e.g. "role=button[name='Not coming today']" or "text=Undo".
 *   {"click": sel, "nth": 0} | {"fill": sel, "value": "…"} | {"check": sel} | {"upload": sel, "file": "path"}
 *   {"hover": sel} (shows a tooltip)
 *   {"waitFor": sel} | {"wait": ms} | {"press": "Escape"} | {"scrollTo": sel}
 *   {"mutate": "localSeed:nudge", "args": {…}}  change data behind the page's back
 *   {"newTab": "/tap?t={token:Hotel}"}           open a page in a second tab (same sign-in),
 *                                                 let it load, close it
 */
async function runStep(page, step, env) {
  const loc = (sel) => {
    const l = page.locator(sel);
    return step.nth === undefined ? l.first() : l.nth(step.nth);
  };
  if (step.click) await loc(step.click).click({ timeout: 15_000 });
  else if (step.fill)
    await loc(step.fill).fill(step.value ?? "", { timeout: 15_000 });
  else if (step.check) await loc(step.check).check({ timeout: 15_000 });
  else if (step.hover) await loc(step.hover).hover({ timeout: 15_000 });
  // {"upload": sel, "file": "path"}: picks a file in a (hidden) file input, e.g. a photo.
  else if (step.upload) await loc(step.upload).setInputFiles(step.file);
  else if (step.waitFor) await loc(step.waitFor).waitFor({ timeout: 20_000 });
  else if (step.scrollTo)
    await loc(step.scrollTo).scrollIntoViewIfNeeded({ timeout: 15_000 });
  else if (step.press) await page.keyboard.press(step.press);
  else if (step.wait) await sleep(step.wait);
  else if (step.mutate)
    await runInternal(env.backend, step.mutate, step.args ?? {});
  else if (step.newTab) {
    const other = await page.context().newPage();
    await other.goto(env.appUrl + env.route(step.newTab), {
      waitUntil: "load",
    });
    await settle(other);
    await sleep(1500);
    await other.close();
  } else throw new Error(`Unknown step ${JSON.stringify(step)}`);
  await sleep(step.wait && Object.keys(step).length === 1 ? 0 : 400);
}

function fileName(shot, viewport) {
  const slug =
    shot.name ??
    (shot.path
      .split("?")[0]
      .replace(/^\/|\/$/g, "")
      .replace(/\//g, "-") ||
      "home");
  return `${shot.role}_${slug}_${viewport}.png`;
}

async function main() {
  fs.mkdirSync(STATE, { recursive: true });
  const out = path.resolve(outDir);
  fs.mkdirSync(out, { recursive: true });

  const backend = await startBackend();
  const keys = await startIssuer();
  // Before the push: convex/auth.config.ts reads it (same variable as on the cloud deployments).
  await setEnv(backend, "CLERK_JWT_ISSUER_DOMAIN", keys.issuer);
  deployFunctions(backend);
  let seed = await runSeed(backend);
  log("sample data loaded");
  const appUrl = await startNext(backend.url);

  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const names = {
    admin: "Katharina Berg",
    manager: "Stefan Maier",
    worker: "Sabrina Wolf",
  };
  const problems = [];

  for (const shot of shots) {
    for (const vpName of viewports) {
      if (shot.viewports && !shot.viewports.includes(vpName)) continue;
      const vp = VIEWPORTS[vpName];
      if (shot.reseed || shot.seed)
        seed = await runSeed(backend, shot.seed ?? {});
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
        isMobile: vp.isMobile,
        hasTouch: vp.hasTouch,
        locale: "en-GB",
        timezoneId: "Europe/Berlin",
      });
      if (shot.role !== "public") {
        // role "stranger" = signed in with an email that isn't on the staff list.
        const email =
          shot.email ??
          (shot.role === "stranger"
            ? "new.person@example.com"
            : seed.emails[shot.role]);
        if (!email) throw new Error(`Unknown role ${shot.role}`);
        const token = keys.tokenFor(email, names[shot.role] ?? "New Person");
        await context.addInitScript((t) => {
          window.localStorage.setItem("hr-tappa-local-token", t);
        }, token);
        // Server pages (e.g. /not-registered) read the same token from a cookie.
        await context.addCookies([
          { name: "hr-tappa-local-token", value: token, url: appUrl },
        ]);
      }
      if (shot.lang ?? langOpt) {
        await context.addCookies([
          { name: "hr-tappa-lang", value: shot.lang ?? langOpt, url: appUrl },
        ]);
      }
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const fill = (p) =>
        p.replace(/\{token:(\w+)\}/g, (_, place) => seed.tokens[place]);
      const route = fill(shot.path);
      // "dropAnswers": n = the first n mutations reach the server, but their answers are lost
      // on the way back (a weak signal), e.g. to show "Try again" → "Already saved".
      let drop = shot.dropAnswers ?? 0;
      if (drop > 0) {
        await page.route(`${backend.url}/api/mutation*`, async (r) => {
          if (drop <= 0) return r.continue();
          drop--;
          await r.fetch();
          await r.abort("failed");
        });
      }
      await page.goto(appUrl + route, { waitUntil: "load", timeout: 180_000 });
      await settle(page);
      try {
        for (const step of shot.steps ?? [])
          await runStep(page, step, { backend, appUrl, route: fill });
      } catch (e) {
        problems.push(
          `${shot.role} ${route} ${vpName}: step failed: ${e.message.split("\n")[0]}`,
        );
      }
      // The dev-only "Issues" badge (e.g. after an expected error message) isn't part of the app.
      await page.evaluate(() =>
        document.querySelectorAll("nextjs-portal").forEach((e) => e.remove()),
      );
      const file = path.join(out, fileName(shot, vpName));
      // Grow the window to the page's full height instead of `fullPage`, so fixed parts
      // (the laptop sidebar) reach the bottom of the picture like on a real screen.
      const fullHeight = await page.evaluate(
        () => document.documentElement.scrollHeight,
      );
      if (shot.fullPage !== false && fullHeight > vp.height) {
        await page.setViewportSize({ width: vp.width, height: fullHeight });
        await sleep(400);
      }
      await page.screenshot({ path: file });
      const landed = new URL(page.url()).pathname;
      const note =
        landed !== route.split("?")[0] ? ` (landed on ${landed})` : "";
      log(`${path.relative(process.cwd(), file)}${note}`);
      if (errors.length)
        problems.push(`${shot.role} ${route} ${vpName}: ${errors.join(" | ")}`);
      await context.close();
    }
  }
  await browser.close();
  if (problems.length) {
    log("page errors:");
    for (const p of problems) log("  " + p);
  }
  log(`done: ${out}`);
  if (keepRunning) {
    log(`still running (Ctrl+C to stop): app ${appUrl}, Convex ${backend.url}`);
    await new Promise(() => {});
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error("[shots] failed:", e.message ?? e);
    process.exit(1);
  },
);
