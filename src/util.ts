import { spawn, type SpawnOptions } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { z } from "zod";

interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

interface ExecOptions extends SpawnOptions {
  timeoutMs?: number;
}

export function exec(cmd: string, args: string[], opts: ExecOptions = {}): Promise<ExecResult> {
  const { timeoutMs, ...spawnOpts } = opts;
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(cmd, args, {
      ...spawnOpts,
      stdio: spawnOpts.stdio ?? ["ignore", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let timedOut = false;
    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill("SIGKILL");
        }, timeoutMs)
      : undefined;
    child.stdout?.on("data", (d: Buffer) => out.push(d));
    child.stderr?.on("data", (d: Buffer) => err.push(d));
    const finish = (code: number, extraErr = "") => {
      if (timer) clearTimeout(timer);
      resolve({
        code,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8") + extraErr,
        timedOut,
        durationMs: Math.round(performance.now() - started),
      });
    };
    child.on("error", (e) => finish(127, `${e.message}\n`));
    child.on("close", (code) => finish(code ?? -1));
  });
}

export function execBuffer(cmd: string, args: string[], timeoutMs = 60_000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (d: Buffer) => out.push(d));
    child.stderr.on("data", (d: Buffer) => err.push(d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(out));
      else
        reject(new Error(`${cmd} exited ${code}: ${Buffer.concat(err).toString().slice(-2000)}`));
    });
  });
}

export const sha256 = (data: string | Buffer): string =>
  createHash("sha256").update(data).digest("hex");

async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
}

export async function writeText(file: string, text: string): Promise<void> {
  await ensureDir(dirname(file));
  await writeFile(file, text);
}

export async function writeJson(file: string, data: unknown): Promise<void> {
  await writeText(file, `${JSON.stringify(data, null, 2)}\n`);
}

export async function readJson<T extends z.ZodTypeAny>(
  file: string,
  schema: T,
): Promise<z.infer<T>> {
  return schema.parse(JSON.parse(await readFile(file, "utf8")));
}

export async function readJsonIfExists<T extends z.ZodTypeAny>(
  file: string,
  schema: T,
): Promise<z.infer<T> | undefined> {
  return existsSync(file) ? readJson(file, schema) : undefined;
}

export async function listFiles(dir: string, pattern?: RegExp): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && (!pattern || pattern.test(e.name)))
    .map((e) => e.name)
    .sort();
}

export async function listDirs(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort();
}

export function ratio(num: number, den: number): number | null {
  return den > 0 ? num / den : null;
}

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text =
    typeof value === "number"
      ? Number.isInteger(value)
        ? String(value)
        : value.toFixed(4)
      : typeof value === "string"
        ? value
        : JSON.stringify(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv<T extends Record<string, unknown>>(
  rows: T[],
  columns?: (keyof T & string)[],
): string {
  const cols = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return `${[cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n")}\n`;
}

export async function writeCsv<T extends Record<string, unknown>>(
  file: string,
  rows: T[],
  columns?: (keyof T & string)[],
) {
  await writeText(file, toCsv(rows, columns));
}
