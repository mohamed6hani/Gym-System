import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { MemberStatus, Prisma, type Member } from "@prisma/client";
import { nanoid } from "nanoid";
import type { PrismaClient } from "@prisma/client";

export const SESSION_COOKIE = "gym.sid";
export const EXPIRING_SOON_WINDOW_DAYS = 7;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, "../..");
const databaseUrl = (process.env.DATABASE_URL || "file:./prisma/data/gym.db").replace(/^"(.*)"$/, "$1");
export const DB_PATH = path.resolve(ROOT_DIR, databaseUrl.slice("file:".length));
export const DATA_DIR = path.dirname(DB_PATH);
export const BACKUP_DIR = path.resolve(ROOT_DIR, process.env.BACKUP_DIR || "backups");

export function ensureDirectories() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

export function startOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

export function endOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(23, 59, 59, 999);
  return next;
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function parseDateInput(value?: string | null) {
  if (!value) return null;
  const candidate = new Date(`${value}T12:00:00`);
  if (Number.isNaN(candidate.getTime())) return null;
  return candidate;
}

export function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function deriveMemberStatus(member: Pick<Member, "membershipEnd" | "archivedAt">) {
  if (member.archivedAt) return MemberStatus.ARCHIVED;
  if (!member.membershipEnd) return MemberStatus.ACTIVE;

  const today = startOfDay(new Date());
  const membershipEnd = startOfDay(member.membershipEnd);
  if (membershipEnd < today) return MemberStatus.OVERDUE;

  const warningBoundary = addDays(today, EXPIRING_SOON_WINDOW_DAYS);
  if (membershipEnd <= warningBoundary) return MemberStatus.EXPIRING_SOON;

  return MemberStatus.ACTIVE;
}

export async function syncMemberStatuses(prisma: PrismaClient) {
  const members = await prisma.member.findMany({
    select: {
      id: true,
      membershipEnd: true,
      archivedAt: true,
      status: true,
    },
  });

  const updates = members
    .map((member) => {
      const nextStatus = deriveMemberStatus(member);
      if (nextStatus === member.status) return null;
      return prisma.member.update({
        where: { id: member.id },
        data: { status: nextStatus },
      });
    })
    .filter(Boolean) as Prisma.PrismaPromise<unknown>[];

  if (updates.length) {
    await prisma.$transaction(updates);
  }
}

export async function hashPassword(value: string) {
  return bcrypt.hash(value, 10);
}

export async function verifyPassword(value: string, hash: string) {
  return bcrypt.compare(value, hash);
}

export function generateQrToken() {
  return `gym-member-${nanoid(14)}`;
}

export function createReceiptNumber() {
  return `RCPT-${dateKey(new Date()).replace(/-/g, "")}-${nanoid(6).toUpperCase()}`;
}

export function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const escape = (value: unknown) => {
    const text = value == null ? "" : String(value);
    if (/[",\n]/.test(text)) {
      return `"${text.replace(/"/g, "\"\"")}"`;
    }
    return text;
  };

  const body = rows.map((row) => headers.map((header) => escape(row[header])).join(","));
  return [headers.join(","), ...body].join("\n");
}

export function normalizePlanName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function maybeBackupDatabase() {
  ensureDirectories();
  if (!fs.existsSync(DB_PATH)) return null;

  const today = dateKey(new Date());
  const backupFile = path.join(BACKUP_DIR, `pulse-desk-${today}.db`);
  if (!fs.existsSync(backupFile)) {
    fs.copyFileSync(DB_PATH, backupFile);
  }
  return backupFile;
}

export function serializeUser(user: { id: string; fullName: string; username: string; role: string }) {
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    role: user.role,
  };
}
