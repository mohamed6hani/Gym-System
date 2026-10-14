import "dotenv/config";
import path from "node:path";

const rawUrl = (process.env.DATABASE_URL || "file:./prisma/data/gym.db").replace(/^"(.*)"$/, "$1");
if (rawUrl.startsWith("file:./") || rawUrl.startsWith("file:../")) {
  const absolutePath = path.resolve(process.cwd(), rawUrl.slice("file:".length)).replace(/\\/g, "/");
  process.env.DATABASE_URL = `file:${absolutePath}`;
} else {
  process.env.DATABASE_URL = rawUrl;
}

import { PrismaClient } from "@prisma/client";

declare global {
  var __gymPrisma: PrismaClient | undefined;
}

export const prisma = globalThis.__gymPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.__gymPrisma = prisma;
}
