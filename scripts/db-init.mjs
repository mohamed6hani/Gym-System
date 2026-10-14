import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const cwd = process.cwd();
const rawUrl = (process.env.DATABASE_URL || "file:./prisma/data/gym.db").replace(/^"(.*)"$/, "$1");

if (!rawUrl.startsWith("file:")) {
  throw new Error("DATABASE_URL must point to a local SQLite file.");
}

const filePath = rawUrl.slice("file:".length);
const resolvedDbPath = path.resolve(cwd, filePath);
const databaseUrl = `file:${resolvedDbPath.replace(/\\/g, "/")}`;
const prismaCli = path.resolve(cwd, "node_modules/prisma/build/index.js");
fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });

const diffArgs = fs.existsSync(resolvedDbPath)
  ? ["--from-url", databaseUrl]
  : ["--from-empty"];

const diff = execFileSync(process.execPath, [
  prismaCli, "migrate", "diff", ...diffArgs,
  "--to-schema-datamodel", "prisma/schema.prisma", "--script",
], {
  cwd,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
});

if (!diff.trim() || diff.includes("This is an empty migration")) {
  console.log("Database schema already up to date.");
  process.exit(0);
}

execFileSync(process.execPath, [prismaCli, "db", "execute", "--stdin", "--url", databaseUrl], {
  cwd,
  encoding: "utf8",
  input: diff,
  stdio: ["pipe", "inherit", "inherit"],
});

console.log("Local database schema initialized.");
