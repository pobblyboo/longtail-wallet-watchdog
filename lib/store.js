/**
 * Wallet Watchdog — best-effort store for snapshots + briefs.
 *
 * Snapshots (facts) and briefs are kept per wallet so the dashboard can
 * show history and the change detector can compare scans. Storage is a
 * JSON file per wallet under data/briefs/ and data/snapshots/; on
 * serverless (Vercel) the filesystem is read-only except /tmp, so writes
 * fall back to an in-memory cache and to WATCHDOG_DATA_DIR when set.
 * Nothing here is critical-path: a store failure never fails a scan.
 */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

function baseDir() {
  if (process.env.WATCHDOG_DATA_DIR) return process.env.WATCHDOG_DATA_DIR;
  if (process.env.VERCEL) return path.join(os.tmpdir(), "wallet-watchdog-data");
  return path.join(process.cwd(), "data");
}

const memory = { briefs: new Map(), snapshots: new Map() };

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function writeJson(file, value) {
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(value, null, 2), "utf8");
    return true;
  } catch {
    return false;
  }
}

function safeName(address) {
  return address.replace(/[^A-Za-z0-9]/g, "_");
}

export async function saveSnapshot(address, facts) {
  memory.snapshots.set(address, facts);
  const file = path.join(baseDir(), "snapshots", `${safeName(address)}.json`);
  await writeJson(file, facts);
}

export async function loadSnapshot(address) {
  if (memory.snapshots.has(address)) return memory.snapshots.get(address);
  const file = path.join(baseDir(), "snapshots", `${safeName(address)}.json`);
  const facts = await readJson(file);
  if (facts) memory.snapshots.set(address, facts);
  return facts;
}

export async function saveBrief(address, brief) {
  const prev = (await loadBriefs(address)) ?? [];
  const next = [brief, ...prev].slice(0, 20);
  memory.briefs.set(address, next);
  const file = path.join(baseDir(), "briefs", `${safeName(address)}.json`);
  await writeJson(file, next);
}

export async function loadBriefs(address) {
  if (memory.briefs.has(address)) return memory.briefs.get(address);
  const file = path.join(baseDir(), "briefs", `${safeName(address)}.json`);
  const list = await readJson(file);
  if (Array.isArray(list)) {
    memory.briefs.set(address, list);
    return list;
  }
  return [];
}

export async function loadAllBriefs() {
  const out = {};
  for (const address of memory.briefs.keys()) {
    out[address] = memory.briefs.get(address);
  }
  try {
    const dir = path.join(baseDir(), "briefs");
    const files = await fs.readdir(dir);
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      const list = await readJson(path.join(dir, f));
      if (Array.isArray(list) && list.length > 0) {
        const addr = list[0].address;
        if (addr && !out[addr]) out[addr] = list;
      }
    }
  } catch {
    // no briefs on disk yet — memory only
  }
  return out;
}
