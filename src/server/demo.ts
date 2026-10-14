import { Role, type PrismaClient } from "@prisma/client";
import { addDays, createReceiptNumber, generateQrToken, hashPassword } from "./utils.js";

type SetupPayload = {
  gymNameAr: string;
  gymNameEn: string;
  phone?: string;
  address?: string;
  ownerName: string;
  ownerUsername: string;
  ownerPassword: string;
  receptionistName: string;
  receptionistUsername: string;
  receptionistPassword: string;
  plans?: Array<{ name: string; durationDays: number; price: number }>;
  loadDemoData?: boolean;
};

const durationOptions = [
  { key: "1m", labelEn: "1 Month", labelAr: "شهر واحد", durationDays: 30, basePrice: 650 },
  { key: "3m", labelEn: "3 Months", labelAr: "3 شهور", durationDays: 90, basePrice: 1750 },
  { key: "6m", labelEn: "6 Months", labelAr: "6 شهور", durationDays: 180, basePrice: 3300 },
  { key: "12m", labelEn: "12 Months", labelAr: "12 شهر", durationDays: 365, basePrice: 6200 },
] as const;

const tierOptions = [
  { key: "standard", labelEn: "Standard", labelAr: "ستاندرد", multiplier: 1 },
  { key: "silver", labelEn: "Silver Plan", labelAr: "سيلفر", multiplier: 1.2 },
  { key: "golden", labelEn: "Golden Plan", labelAr: "جولدن", multiplier: 1.42 },
  { key: "diamond", labelEn: "Diamond Plan", labelAr: "دايموند", multiplier: 1.65 },
] as const;

function roundedPlanPrice(amount: number) {
  return Math.round(amount / 50) * 50;
}

const defaultPlans = durationOptions.flatMap((duration) =>
  tierOptions.map((tier) => ({
    name: `${tier.labelEn} - ${duration.labelEn} / ${tier.labelAr} - ${duration.labelAr}`,
    durationDays: duration.durationDays,
    price: roundedPlanPrice(duration.basePrice * tier.multiplier),
  })),
);

export async function buildSetup(prisma: PrismaClient, payload: SetupPayload) {
  const ownerPasswordHash = await hashPassword(payload.ownerPassword);
  const receptionistPasswordHash = await hashPassword(payload.receptionistPassword);

  const config = await prisma.appConfig.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      gymNameAr: payload.gymNameAr,
      gymNameEn: payload.gymNameEn,
      phone: payload.phone,
      address: payload.address,
      isSetupComplete: true,
      demoLoaded: Boolean(payload.loadDemoData),
    },
    update: {
      gymNameAr: payload.gymNameAr,
      gymNameEn: payload.gymNameEn,
      phone: payload.phone,
      address: payload.address,
      isSetupComplete: true,
      demoLoaded: Boolean(payload.loadDemoData),
    },
  });

  const owner = await prisma.user.create({
    data: {
      fullName: payload.ownerName,
      username: payload.ownerUsername.toLowerCase(),
      passwordHash: ownerPasswordHash,
      role: Role.OWNER,
    },
  });

  const receptionist = await prisma.user.create({
    data: {
      fullName: payload.receptionistName,
      username: payload.receptionistUsername.toLowerCase(),
      passwordHash: receptionistPasswordHash,
      role: Role.RECEPTIONIST,
    },
  });

  const plans = await Promise.all(
    (payload.plans?.length ? payload.plans : defaultPlans).map((plan) =>
      prisma.plan.create({
        data: {
          name: plan.name,
          durationDays: plan.durationDays,
          price: plan.price,
        },
      }),
    ),
  );

  if (payload.loadDemoData) {
    await seedDemoData(prisma, plans, owner.id, receptionist.id);
  }

  return { config, owner, receptionist, plans };
}

async function seedDemoData(
  prisma: PrismaClient,
  plans: Array<{ id: string; durationDays: number; price: number }>,
  ownerId: string,
  receptionistId: string,
) {
  const today = new Date();
  const monthly = plans.find((plan) => plan.durationDays <= 45) ?? plans[0];
  const quarterly = plans.find((plan) => plan.durationDays >= 75 && plan.durationDays < 150) ?? monthly;
  const annual = plans.find((plan) => plan.durationDays >= 330) ?? quarterly ?? monthly;

  const members = await Promise.all([
    prisma.member.create({
      data: {
        legacyId: "101",
        fullName: "Ahmed Nabil",
        phone: "01010000001",
        note: "Morning strength program",
        planId: quarterly.id,
        membershipStart: addDays(today, -60),
        membershipEnd: addDays(today, 30),
        qrToken: generateQrToken(),
      },
    }),
    prisma.member.create({
      data: {
        legacyId: "102",
        fullName: "Mariam Adel",
        phone: "01010000002",
        note: "Ladies class package",
        planId: monthly.id,
        membershipStart: addDays(today, -29),
        membershipEnd: addDays(today, 1),
        qrToken: generateQrToken(),
      },
    }),
    prisma.member.create({
      data: {
        legacyId: "103",
        fullName: "Youssef Hossam",
        phone: "01010000003",
        note: "Expired last week",
        planId: monthly.id,
        membershipStart: addDays(today, -40),
        membershipEnd: addDays(today, -7),
        qrToken: generateQrToken(),
      },
    }),
    prisma.member.create({
      data: {
        legacyId: "104",
        fullName: "Salma Tarek",
        phone: "01010000004",
        note: "PT add-on",
        planId: annual.id,
        membershipStart: addDays(today, -100),
        membershipEnd: addDays(today, 265),
        qrToken: generateQrToken(),
      },
    }),
  ]);

  const paymentA = await prisma.payment.create({
    data: {
      memberId: members[0].id,
      amount: quarterly.price,
      method: "cash",
      note: "Quarterly renewal at front desk",
      receiptNumber: createReceiptNumber(),
      recordedAt: addDays(today, -2),
      recordedById: receptionistId,
    },
  });

  const paymentB = await prisma.payment.create({
    data: {
      memberId: members[1].id,
      amount: monthly.price,
      method: "card",
      note: "New member activation",
      receiptNumber: createReceiptNumber(),
      recordedAt: today,
      recordedById: receptionistId,
    },
  });

  await prisma.renewal.create({
    data: {
      memberId: members[0].id,
      planId: quarterly.id,
      oldEndDate: addDays(today, -60),
      newEndDate: addDays(today, 30),
      paymentId: paymentA.id,
      createdAt: addDays(today, -2),
      recordedById: ownerId,
    },
  });

  await prisma.renewal.create({
    data: {
      memberId: members[1].id,
      planId: monthly.id,
      oldEndDate: addDays(today, -29),
      newEndDate: addDays(today, 1),
      paymentId: paymentB.id,
      createdAt: today,
      recordedById: receptionistId,
    },
  });

  await prisma.checkIn.createMany({
    data: [
      {
        memberId: members[0].id,
        source: "QR",
        handledById: receptionistId,
        checkedInAt: today,
      },
      {
        memberId: members[1].id,
        source: "MANUAL",
        handledById: receptionistId,
        checkedInAt: today,
      },
    ],
  });
}
