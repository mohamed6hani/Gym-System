import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import ExcelJS from "exceljs";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { CheckInSource, MemberStatus, Role, type Member, type Plan, type User } from "@prisma/client";
import { nanoid } from "nanoid";
import { prisma } from "./prisma.js";
import { buildSetup } from "./demo.js";
import {
  BACKUP_DIR,
  ROOT_DIR,
  SESSION_COOKIE,
  addDays,
  createReceiptNumber,
  dateKey,
  deriveMemberStatus,
  endOfDay,
  generateQrToken,
  maybeBackupDatabase,
  normalizePlanName,
  parseDateInput,
  serializeUser,
  startOfDay,
  syncMemberStatuses,
  toCsv,
  verifyPassword,
} from "./utils.js";

const app = express();
const upload = multer({ storage: multer.memoryStorage() });
const previewCache = new Map<string, ImportPreview>();
const PORT = Number(process.env.PORT ?? 4100);
const HOST = process.env.HOST ?? "127.0.0.1";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientIndex = path.resolve(__dirname, "../client/index.html");
const clientAssets = path.resolve(__dirname, "../client");

type AuthedRequest = Request & {
  user?: User;
};

type ImportPreviewRow = {
  legacyId: string;
  fullName: string;
  phone: string;
  note: string;
  planName: string;
  planId: string | null;
  warnings: string[];
  canImport: boolean;
};

type ImportPreview = {
  token: string;
  createdAt: number;
  rows: ImportPreviewRow[];
};

function jsonError(res: Response, status: number, message: string, extra: Record<string, unknown> = {}) {
  res.status(status).json({ message, ...extra });
}

async function ensureConfig() {
  return prisma.appConfig.upsert({
    where: { id: 1 },
    create: { id: 1 },
    update: {},
  });
}

function sessionCookie(res: Response, token: string | null) {
  if (!token) {
    res.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      sameSite: "lax",
    });
    return;
  }

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 24 * 7,
  });
}

async function currentUser(req: Request) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { token },
    include: { user: true },
  });

  if (!session) return null;
  if (session.expiresAt < new Date() || !session.user.isActive) {
    await prisma.session.deleteMany({ where: { token } });
    return null;
  }

  return session.user;
}

async function createSession(userId: string, res: Response) {
  const token = nanoid(40);
  await prisma.session.create({
    data: {
      token,
      userId,
      expiresAt: addDays(new Date(), 7),
    },
  });
  sessionCookie(res, token);
}

function requireAuth(roles?: Role[]) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = await currentUser(req);
    if (!user) {
      return jsonError(res, 401, "Please sign in to continue.");
    }
    if (roles?.length && !roles.includes(user.role)) {
      return jsonError(res, 403, "You do not have access to this action.");
    }
    req.user = user;
    next();
  };
}

function memberView(member: Member & { plan?: Plan | null }) {
  return {
    id: member.id,
    legacyId: member.legacyId,
    fullName: member.fullName,
    phone: member.phone,
    note: member.note ?? "",
    planId: member.planId,
    planName: member.plan?.name ?? "",
    planPrice: member.plan?.price ?? 0,
    membershipStart: member.membershipStart?.toISOString() ?? null,
    membershipEnd: member.membershipEnd?.toISOString() ?? null,
    status: member.status,
    qrToken: member.qrToken,
    createdAt: member.createdAt.toISOString(),
    updatedAt: member.updatedAt.toISOString(),
  };
}

async function summaryPayload() {
  await syncMemberStatuses(prisma);
  const today = new Date();
  const todayStart = startOfDay(today);
  const todayEnd = endOfDay(today);

  const [members, paymentsToday, checkInsToday, recentPayments, recentCheckIns] = await Promise.all([
    prisma.member.findMany({
      include: { plan: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.payment.findMany({
      where: { recordedAt: { gte: todayStart, lte: todayEnd } },
    }),
    prisma.checkIn.findMany({
      where: { checkedInAt: { gte: todayStart, lte: todayEnd } },
    }),
    prisma.payment.findMany({
      take: 6,
      orderBy: { recordedAt: "desc" },
      include: { member: true, recordedBy: true },
    }),
    prisma.checkIn.findMany({
      take: 6,
      orderBy: { checkedInAt: "desc" },
      include: { member: true, handledBy: true },
    }),
  ]);

  const activeMembers = members.filter(
    (member) => member.status === MemberStatus.ACTIVE || member.status === MemberStatus.EXPIRING_SOON,
  );
  const expiringSoon = members.filter((member) => member.status === MemberStatus.EXPIRING_SOON);
  const overdue = members.filter((member) => member.status === MemberStatus.OVERDUE);

  return {
    stats: {
      activeMembers: activeMembers.length,
      expiringSoon: expiringSoon.length,
      overdue: overdue.length,
      paymentsTodayAmount: paymentsToday.reduce((sum, item) => sum + item.amount, 0),
      paymentsTodayCount: paymentsToday.length,
      checkInsToday: checkInsToday.length,
    },
    expiringSoon: expiringSoon.slice(0, 6).map(memberView),
    overdue: overdue.slice(0, 6).map(memberView),
    recentPayments: recentPayments.map((payment) => ({
      id: payment.id,
      memberName: payment.member.fullName,
      amount: payment.amount,
      method: payment.method,
      note: payment.note ?? "",
      recordedAt: payment.recordedAt.toISOString(),
      recordedBy: payment.recordedBy.fullName,
      receiptNumber: payment.receiptNumber,
    })),
    recentCheckIns: recentCheckIns.map((checkIn) => ({
      id: checkIn.id,
      memberName: checkIn.member.fullName,
      checkedInAt: checkIn.checkedInAt.toISOString(),
      source: checkIn.source,
      overrideReason: checkIn.overrideReason ?? "",
      handledBy: checkIn.handledBy.fullName,
    })),
  };
}

async function exportEntity(entity: string) {
  if (entity === "members") {
    const members = await prisma.member.findMany({
      include: { plan: true },
      orderBy: { fullName: "asc" },
    });
    return {
      filename: `members-${dateKey(new Date())}.csv`,
      csv: toCsv(
        members.map((member) => ({
          legacyId: member.legacyId ?? "",
          fullName: member.fullName,
          phone: member.phone,
          plan: member.plan?.name ?? "",
          status: member.status,
          membershipStart: member.membershipStart?.toISOString() ?? "",
          membershipEnd: member.membershipEnd?.toISOString() ?? "",
          note: member.note ?? "",
        })),
      ),
    };
  }

  if (entity === "payments") {
    const payments = await prisma.payment.findMany({
      include: { member: true, recordedBy: true },
      orderBy: { recordedAt: "desc" },
    });
    return {
      filename: `payments-${dateKey(new Date())}.csv`,
      csv: toCsv(
        payments.map((payment) => ({
          receiptNumber: payment.receiptNumber,
          member: payment.member.fullName,
          amount: payment.amount,
          method: payment.method,
          recordedAt: payment.recordedAt.toISOString(),
          recordedBy: payment.recordedBy.fullName,
          note: payment.note ?? "",
        })),
      ),
    };
  }

  if (entity === "checkins") {
    const checkins = await prisma.checkIn.findMany({
      include: { member: true, handledBy: true },
      orderBy: { checkedInAt: "desc" },
    });
    return {
      filename: `checkins-${dateKey(new Date())}.csv`,
      csv: toCsv(
        checkins.map((checkIn) => ({
          member: checkIn.member.fullName,
          checkedInAt: checkIn.checkedInAt.toISOString(),
          source: checkIn.source,
          overrideReason: checkIn.overrideReason ?? "",
          handledBy: checkIn.handledBy.fullName,
        })),
      ),
    };
  }

  return null;
}

function statusOrArchive(payload: { membershipEnd?: string | null; archived?: boolean }) {
  if (payload.archived) return MemberStatus.ARCHIVED;
  return deriveMemberStatus({
    membershipEnd: parseDateInput(payload.membershipEnd ?? null),
    archivedAt: null,
  } as Member);
}

async function resolveMemberPlanId(payload: {
  planId?: unknown;
  planSelection?: { name?: unknown; durationDays?: unknown; price?: unknown; isActive?: unknown } | null;
}) {
  const requestedPlanId = payload.planId === "" || payload.planId == null ? null : String(payload.planId);
  const planSelection =
    payload.planSelection && typeof payload.planSelection === "object" ? payload.planSelection : null;
  const selectionName = String(planSelection?.name ?? "").trim();
  const normalizedSelectionName = normalizePlanName(selectionName);
  const selectionDurationDays = Number(planSelection?.durationDays ?? 0);
  const selectionPrice = Number(planSelection?.price ?? 0);
  const selectionIsActive = planSelection?.isActive == null ? true : Boolean(planSelection.isActive);
  const hasSelection =
    Boolean(normalizedSelectionName) &&
    Number.isFinite(selectionDurationDays) &&
    selectionDurationDays > 0 &&
    Number.isFinite(selectionPrice) &&
    selectionPrice >= 0;

  const requestedPlan = requestedPlanId ? await prisma.plan.findUnique({ where: { id: requestedPlanId } }) : null;

  if (
    hasSelection &&
    requestedPlan &&
    normalizePlanName(requestedPlan.name) === normalizedSelectionName &&
    requestedPlan.durationDays === selectionDurationDays &&
    requestedPlan.price === selectionPrice
  ) {
    return requestedPlan.id;
  }

  if (!hasSelection) {
    return requestedPlan?.id ?? null;
  }

  const candidatePlans = await prisma.plan.findMany({
    where: {
      durationDays: selectionDurationDays,
      price: selectionPrice,
    },
    orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
  });

  const matchedPlan =
    candidatePlans.find((plan) => normalizePlanName(plan.name) === normalizedSelectionName) ?? null;

  if (matchedPlan) {
    return matchedPlan.id;
  }

  const createdPlan = await prisma.plan.create({
    data: {
      name: selectionName,
      durationDays: selectionDurationDays,
      price: selectionPrice,
      isActive: selectionIsActive,
    },
  });

  return createdPlan.id;
}

app.use(express.json({ limit: "5mb" }));
app.use(cookieParser());

app.get("/api/health", async (_req, res) => {
  maybeBackupDatabase();
  const config = await ensureConfig();
  res.json({
    ok: true,
    setupComplete: config.isSetupComplete,
    backupDirectory: BACKUP_DIR,
  });
});

app.get("/api/auth/session", async (req, res) => {
  const config = await ensureConfig();
  const user = await currentUser(req);
  res.json({
    needsSetup: !config.isSetupComplete,
    config,
    user: user ? serializeUser(user) : null,
  });
});

app.post("/api/setup", async (req, res) => {
  const config = await ensureConfig();
  if (config.isSetupComplete) {
    return jsonError(res, 409, "The gym is already configured.");
  }

  const payload = req.body ?? {};
  const ownerUsername = String(payload.ownerUsername ?? "").trim().toLowerCase();
  const receptionistUsername = String(payload.receptionistUsername ?? "").trim().toLowerCase();
  if (!payload.gymNameAr || !payload.gymNameEn || !payload.ownerName || !ownerUsername || !payload.ownerPassword) {
    return jsonError(res, 400, "Gym names and owner credentials are required.");
  }
  if (!payload.receptionistName || !receptionistUsername || !payload.receptionistPassword) {
    return jsonError(res, 400, "Receptionist credentials are required for the pilot workflow.");
  }

  try {
    const result = await buildSetup(prisma, {
      gymNameAr: String(payload.gymNameAr),
      gymNameEn: String(payload.gymNameEn),
      phone: String(payload.phone ?? ""),
      address: String(payload.address ?? ""),
      ownerName: String(payload.ownerName),
      ownerUsername,
      ownerPassword: String(payload.ownerPassword),
      receptionistName: String(payload.receptionistName),
      receptionistUsername,
      receptionistPassword: String(payload.receptionistPassword),
      loadDemoData: Boolean(payload.loadDemoData),
      plans: Array.isArray(payload.plans)
        ? payload.plans.map((plan: Record<string, unknown>) => ({
            name: String(plan.name ?? ""),
            durationDays: Number(plan.durationDays ?? 0),
            price: Number(plan.price ?? 0),
          }))
        : undefined,
    });

    await createSession(result.owner.id, res);
    maybeBackupDatabase();

    res.status(201).json({
      needsSetup: false,
      config: result.config,
      user: serializeUser(result.owner),
    });
  } catch (error) {
    jsonError(res, 500, "Setup failed. Please try again.", {
      details: error instanceof Error ? error.message : String(error),
    });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const username = String(req.body?.username ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");
  if (!username || !password) {
    return jsonError(res, 400, "Username and password are required.");
  }

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    return jsonError(res, 401, "Invalid credentials.");
  }

  const passwordOk = await verifyPassword(password, user.passwordHash);
  if (!passwordOk) {
    return jsonError(res, 401, "Invalid credentials.");
  }

  await prisma.session.deleteMany({
    where: {
      userId: user.id,
      expiresAt: { lt: new Date() },
    },
  });

  await createSession(user.id, res);
  const config = await ensureConfig();

  res.json({
    needsSetup: false,
    config,
    user: serializeUser(user),
  });
});

app.post("/api/auth/logout", async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
    await prisma.session.deleteMany({ where: { token } });
  }
  sessionCookie(res, null);
  res.json({ ok: true });
});

app.get("/api/plans", requireAuth(), async (_req: AuthedRequest, res) => {
  const plans = await prisma.plan.findMany({ orderBy: { durationDays: "asc" } });
  res.json(
    plans.map((plan) => ({
      id: plan.id,
      name: plan.name,
      durationDays: plan.durationDays,
      price: plan.price,
      isActive: plan.isActive,
      createdAt: plan.createdAt.toISOString(),
      updatedAt: plan.updatedAt.toISOString(),
    })),
  );
});

app.post("/api/plans", requireAuth([Role.OWNER]), async (req: AuthedRequest, res) => {
  const name = String(req.body?.name ?? "").trim();
  const durationDays = Number(req.body?.durationDays ?? 0);
  const price = Number(req.body?.price ?? 0);

  if (!name || durationDays <= 0 || price < 0) {
    return jsonError(res, 400, "Plan name, duration, and price are required.");
  }

  const plan = await prisma.plan.create({
    data: {
      name,
      durationDays,
      price,
      isActive: req.body?.isActive !== false,
    },
  });

  res.status(201).json(plan);
});

app.patch("/api/plans/:id", requireAuth([Role.OWNER]), async (req: AuthedRequest, res) => {
  const plan = await prisma.plan.update({
    where: { id: String(req.params.id) },
    data: {
      name: req.body?.name,
      durationDays: req.body?.durationDays,
      price: req.body?.price,
      isActive: req.body?.isActive,
    },
  });

  res.json(plan);
});

app.get("/api/members", requireAuth(), async (req: AuthedRequest, res) => {
  await syncMemberStatuses(prisma);
  const query = String(req.query.q ?? "").trim();
  const status = String(req.query.status ?? "").trim();

  const members = await prisma.member.findMany({
    include: { plan: true },
    orderBy: [{ status: "asc" }, { fullName: "asc" }],
  });

  const filtered = members.filter((member) => {
    if (status && member.status !== status) return false;
    if (!query) return true;
    const haystack = `${member.fullName} ${member.phone} ${member.legacyId ?? ""}`.toLowerCase();
    return haystack.includes(query.toLowerCase());
  });

  res.json(filtered.map(memberView));
});

app.post("/api/members", requireAuth([Role.OWNER, Role.RECEPTIONIST]), async (req: AuthedRequest, res) => {
  const fullName = String(req.body?.fullName ?? "").trim();
  const phone = String(req.body?.phone ?? "").trim();
  const note = String(req.body?.note ?? "").trim();
  const planId = await resolveMemberPlanId({
    planId: req.body?.planId,
    planSelection: req.body?.planSelection,
  });
  const membershipStart = parseDateInput(req.body?.membershipStart);
  const explicitEnd = parseDateInput(req.body?.membershipEnd);
  const legacyId = String(req.body?.legacyId ?? "").trim();

  if (!fullName || !phone) {
    return jsonError(res, 400, "Member name and phone are required.");
  }

  let membershipEnd = explicitEnd;
  if (!membershipEnd && planId && membershipStart) {
    const plan = await prisma.plan.findUnique({ where: { id: planId } });
    if (plan) {
      membershipEnd = addDays(membershipStart, Math.max(plan.durationDays - 1, 0));
    }
  }

  const member = await prisma.member.create({
    data: {
      legacyId: legacyId || null,
      fullName,
      phone,
      note: note || null,
      planId,
      membershipStart,
      membershipEnd,
      status: deriveMemberStatus({
        membershipEnd,
        archivedAt: null,
      } as Member),
      qrToken: generateQrToken(),
    },
    include: { plan: true },
  });

  res.status(201).json(memberView(member));
});

app.patch("/api/members/:id", requireAuth([Role.OWNER, Role.RECEPTIONIST]), async (req: AuthedRequest, res) => {
  const existing = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) {
    return jsonError(res, 404, "Member not found.");
  }

  const archived = Boolean(req.body?.archived);
  const membershipStart = parseDateInput(req.body?.membershipStart) ?? existing.membershipStart;
  const resolvedPlanId = await resolveMemberPlanId({
    planId: req.body?.planId === "" ? null : req.body?.planId ?? existing.planId,
    planSelection: req.body?.planSelection,
  });
  let membershipEnd = parseDateInput(req.body?.membershipEnd);

  if (!membershipEnd && resolvedPlanId && membershipStart) {
    const plan = await prisma.plan.findUnique({ where: { id: resolvedPlanId } });
    if (plan) {
      membershipEnd = addDays(membershipStart, Math.max(plan.durationDays - 1, 0));
    }
  }

  membershipEnd ??= existing.membershipEnd;

  const member = await prisma.member.update({
    where: { id: String(req.params.id) },
    data: {
      legacyId: req.body?.legacyId ?? existing.legacyId,
      fullName: req.body?.fullName ?? existing.fullName,
      phone: req.body?.phone ?? existing.phone,
      note: req.body?.note ?? existing.note,
      planId: resolvedPlanId,
      membershipStart,
      membershipEnd,
      archivedAt: archived ? new Date() : null,
      status: archived
        ? MemberStatus.ARCHIVED
        : deriveMemberStatus({
            membershipEnd,
            archivedAt: null,
          } as Member),
    },
    include: { plan: true },
  });

  res.json(memberView(member));
});

app.post("/api/payments", requireAuth([Role.OWNER, Role.RECEPTIONIST]), async (req: AuthedRequest, res) => {
  const memberId = String(req.body?.memberId ?? "");
  const amount = Number(req.body?.amount ?? 0);
  if (!memberId || amount <= 0) {
    return jsonError(res, 400, "Member and payment amount are required.");
  }

  const payment = await prisma.payment.create({
    data: {
      memberId,
      amount,
      method: String(req.body?.method ?? "cash"),
      note: String(req.body?.note ?? ""),
      receiptNumber: createReceiptNumber(),
      recordedById: req.user!.id,
    },
    include: { member: true, recordedBy: true },
  });

  res.status(201).json({
    payment: {
      id: payment.id,
      memberName: payment.member.fullName,
      amount: payment.amount,
      method: payment.method,
      note: payment.note ?? "",
      recordedAt: payment.recordedAt.toISOString(),
      recordedBy: payment.recordedBy.fullName,
      receiptNumber: payment.receiptNumber,
    },
  });
});

app.post("/api/renewals", requireAuth([Role.OWNER, Role.RECEPTIONIST]), async (req: AuthedRequest, res) => {
  const memberId = String(req.body?.memberId ?? "");
  const planId = await resolveMemberPlanId({
    planId: req.body?.planId,
    planSelection: req.body?.planSelection,
  });
  const amount = Number(req.body?.amount ?? 0);

  const member = await prisma.member.findUnique({ where: { id: memberId } });
  const plan = planId ? await prisma.plan.findUnique({ where: { id: planId } }) : null;

  if (!member || !plan) {
    return jsonError(res, 404, "Member or plan not found.");
  }
  if (member.archivedAt) {
    return jsonError(res, 400, "Archived members cannot be renewed.");
  }

  const renewalDate = parseDateInput(req.body?.renewalDate) ?? parseDateInput(dateKey(new Date())) ?? new Date();
  const newEndDate = addDays(renewalDate, Math.max(plan.durationDays - 1, 0));

  let paymentId: string | undefined;
  if (amount > 0) {
    const payment = await prisma.payment.create({
      data: {
        memberId: member.id,
        amount,
        method: String(req.body?.method ?? "cash"),
        note: String(req.body?.note ?? ""),
        receiptNumber: createReceiptNumber(),
        recordedById: req.user!.id,
      },
    });
    paymentId = payment.id;
  }

  const renewal = await prisma.renewal.create({
    data: {
      memberId: member.id,
      planId: plan.id,
      oldEndDate: member.membershipEnd,
      newEndDate,
      paymentId,
      recordedById: req.user!.id,
    },
    include: {
      plan: true,
      payment: true,
    },
  });

  const updatedMember = await prisma.member.update({
    where: { id: member.id },
    data: {
      planId: plan.id,
      membershipStart: renewalDate,
      membershipEnd: newEndDate,
      status: deriveMemberStatus({
        membershipEnd: newEndDate,
        archivedAt: null,
      } as Member),
    },
    include: { plan: true },
  });

  res.status(201).json({
    member: memberView(updatedMember),
    renewal: {
      id: renewal.id,
      planName: renewal.plan.name,
      oldEndDate: renewal.oldEndDate?.toISOString() ?? null,
      newEndDate: renewal.newEndDate.toISOString(),
      paymentReceiptNumber: renewal.payment?.receiptNumber ?? null,
      amount: renewal.payment?.amount ?? 0,
      method: renewal.payment?.method ?? "",
    },
  });
});

app.post("/api/checkins", requireAuth([Role.OWNER, Role.RECEPTIONIST]), async (req: AuthedRequest, res) => {
  await syncMemberStatuses(prisma);
  const memberId = req.body?.memberId ? String(req.body.memberId) : null;
  const token = req.body?.token ? String(req.body.token) : null;
  const overrideReason = String(req.body?.overrideReason ?? "").trim();

  const member = memberId
    ? await prisma.member.findUnique({ where: { id: memberId }, include: { plan: true } })
    : await prisma.member.findUnique({ where: { qrToken: token ?? "" }, include: { plan: true } });

  if (!member) {
    return jsonError(res, 404, "Member not found.");
  }
  if (member.status === MemberStatus.ARCHIVED) {
    return jsonError(res, 400, "Archived members cannot check in.");
  }
  if (member.status === MemberStatus.OVERDUE && !overrideReason) {
    return jsonError(res, 409, "Membership has expired. Override is required.", {
      requiresOverride: true,
      member: memberView(member),
    });
  }

  const checkIn = await prisma.checkIn.create({
    data: {
      memberId: member.id,
      source: token ? CheckInSource.QR : CheckInSource.MANUAL,
      overrideReason: overrideReason || null,
      handledById: req.user!.id,
    },
    include: { member: true, handledBy: true },
  });

  res.status(201).json({
    id: checkIn.id,
    memberName: checkIn.member.fullName,
    checkedInAt: checkIn.checkedInAt.toISOString(),
    source: checkIn.source,
    overrideReason: checkIn.overrideReason ?? "",
    handledBy: checkIn.handledBy.fullName,
  });
});

app.get("/api/reports/summary", requireAuth(), async (_req: AuthedRequest, res) => {
  res.json(await summaryPayload());
});

app.post("/api/import/members", requireAuth([Role.OWNER]), upload.single("file"), async (req: AuthedRequest, res) => {
  if (req.file) {
    const workbook = new ExcelJS.Workbook();
    await (workbook.xlsx.load as (buffer: unknown) => Promise<ExcelJS.Workbook>)(req.file.buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) {
      return jsonError(res, 400, "The uploaded workbook does not contain any sheets.");
    }

    const headerRow = sheet.getRow(1);
    const headerIndex = new Map<string, number>();
    headerRow.eachCell((cell, columnIndex) => {
      headerIndex.set(String(cell.text).trim(), columnIndex);
    });

    const rows: Record<string, unknown>[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const getText = (header: string) => {
        const columnIndex = headerIndex.get(header);
        if (!columnIndex) return "";
        return row.getCell(columnIndex).text;
      };
      rows.push({
        ID: getText("ID"),
        Name: getText("Name"),
        "Phone Number": getText("Phone Number"),
        "Membership Plan": getText("Membership Plan"),
        Notes: getText("Notes"),
      });
    });
    const plans = await prisma.plan.findMany();
    const planMap = new Map(plans.map((plan) => [normalizePlanName(plan.name), plan.id]));

    const previewRows: ImportPreviewRow[] = rows.map((row) => {
      const legacyId = String(row["ID"] ?? "").trim();
      const fullName = String(row["Name"] ?? "").trim();
      const phone = String(row["Phone Number"] ?? "").trim();
      const planName = String(row["Membership Plan"] ?? "").trim();
      const note = String(row["Notes"] ?? "").trim();
      const warnings: string[] = [];
      const planId = planMap.get(normalizePlanName(planName)) ?? null;

      if (!fullName) warnings.push("Missing member name");
      if (!phone) warnings.push("Missing phone number");
      if (planName && !planId) warnings.push("Plan not found in current setup");

      return {
        legacyId,
        fullName,
        phone,
        note,
        planName,
        planId,
        warnings,
        canImport: warnings.length === 0,
      };
    });

    const token = nanoid(20);
    previewCache.set(token, { token, createdAt: Date.now(), rows: previewRows });

    return res.json({
      previewToken: token,
      rows: previewRows,
      stats: {
        total: previewRows.length,
        valid: previewRows.filter((row) => row.canImport).length,
        blocked: previewRows.filter((row) => !row.canImport).length,
      },
    });
  }

  const previewToken = String(req.body?.previewToken ?? "");
  const preview = previewCache.get(previewToken);
  if (!preview) {
    return jsonError(res, 404, "Import preview expired. Upload the file again.");
  }

  const existingMembers = await prisma.member.findMany({
    select: { legacyId: true, phone: true, fullName: true },
  });

  const imported: string[] = [];
  const skipped: Array<{ fullName: string; reason: string }> = [];

  for (const row of preview.rows) {
    if (!row.canImport || !row.planId) {
      skipped.push({ fullName: row.fullName || "(Unnamed)", reason: row.warnings.join(", ") || "Invalid row" });
      continue;
    }

    const duplicate = existingMembers.find(
      (member) =>
        (row.legacyId && member.legacyId && member.legacyId === row.legacyId) ||
        (member.phone === row.phone && member.fullName.toLowerCase() === row.fullName.toLowerCase()),
    );

    if (duplicate) {
      skipped.push({ fullName: row.fullName, reason: "Duplicate member already exists" });
      continue;
    }

    const plan = await prisma.plan.findUnique({ where: { id: row.planId } });
    const membershipStart = new Date();
    const membershipEnd = plan ? addDays(membershipStart, plan.durationDays) : null;
    const created = await prisma.member.create({
      data: {
        legacyId: row.legacyId || null,
        fullName: row.fullName,
        phone: row.phone,
        note: row.note || null,
        planId: row.planId,
        membershipStart,
        membershipEnd,
        status: deriveMemberStatus({
          membershipEnd,
          archivedAt: null,
        } as Member),
        qrToken: generateQrToken(),
      },
    });

    imported.push(created.fullName);
  }

  previewCache.delete(previewToken);

  res.json({
    importedCount: imported.length,
    skippedCount: skipped.length,
    imported,
    skipped,
  });
});

app.post("/api/export/:entity", requireAuth([Role.OWNER]), async (req: AuthedRequest, res) => {
  const exported = await exportEntity(String(req.params.entity));
  if (!exported) {
    return jsonError(res, 404, "Unknown export target.");
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${exported.filename}"`);
  res.send(exported.csv);
});

app.use((_req, _res, next) => {
  maybeBackupDatabase();
  next();
});

if (fs.existsSync(clientAssets)) {
  app.use(express.static(clientAssets));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    if (!fs.existsSync(clientIndex)) return next();
    res.sendFile(clientIndex);
  });
}

app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
  jsonError(res, 500, error.message || "Unexpected server error.");
});

ensureConfig()
  .then(() => {
    maybeBackupDatabase();
    setInterval(() => {
      maybeBackupDatabase();
    }, 1000 * 60 * 60 * 6);

    app.listen(PORT, HOST, () => {
      console.log(`PulseDesk Gym OS API running at http://${HOST}:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Failed to start server", error);
    process.exit(1);
  });
