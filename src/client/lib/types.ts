export type Lang = "ar" | "en";

export type SessionUser = {
  id: string;
  fullName: string;
  username: string;
  role: "OWNER" | "RECEPTIONIST";
};

export type AppConfig = {
  id: number;
  gymNameAr?: string | null;
  gymNameEn?: string | null;
  phone?: string | null;
  address?: string | null;
  currency: string;
  locale: string;
  isSetupComplete: boolean;
  demoLoaded: boolean;
};

export type SessionPayload = {
  needsSetup: boolean;
  config: AppConfig | null;
  user: SessionUser | null;
};

export type Plan = {
  id: string;
  name: string;
  durationDays: number;
  price: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Member = {
  id: string;
  legacyId: string | null;
  fullName: string;
  phone: string;
  note: string;
  planId: string | null;
  planName: string;
  planPrice: number;
  membershipStart: string | null;
  membershipEnd: string | null;
  status: "ACTIVE" | "EXPIRING_SOON" | "OVERDUE" | "ARCHIVED";
  qrToken: string;
  createdAt: string;
  updatedAt: string;
};

export type Summary = {
  stats: {
    activeMembers: number;
    expiringSoon: number;
    overdue: number;
    paymentsTodayAmount: number;
    paymentsTodayCount: number;
    checkInsToday: number;
  };
  expiringSoon: Member[];
  overdue: Member[];
  recentPayments: Array<{
    id: string;
    memberName: string;
    amount: number;
    method: string;
    note: string;
    recordedAt: string;
    recordedBy: string;
    receiptNumber: string;
  }>;
  recentCheckIns: Array<{
    id: string;
    memberName: string;
    checkedInAt: string;
    source: "QR" | "MANUAL";
    overrideReason: string;
    handledBy: string;
  }>;
};

export type PaymentResult = {
  payment: {
    id: string;
    memberName: string;
    amount: number;
    method: string;
    note: string;
    recordedAt: string;
    recordedBy: string;
    receiptNumber: string;
  };
};

export type RenewalResult = {
  member: Member;
  renewal: {
    id: string;
    planName: string;
    oldEndDate: string | null;
    newEndDate: string;
    paymentReceiptNumber: string | null;
    amount: number;
    method: string;
  };
};

export type CheckInResult = {
  id: string;
  memberName: string;
  checkedInAt: string;
  source: "QR" | "MANUAL";
  overrideReason: string;
  handledBy: string;
};

export type ImportPreview = {
  previewToken: string;
  rows: Array<{
    legacyId: string;
    fullName: string;
    phone: string;
    note: string;
    planName: string;
    planId: string | null;
    warnings: string[];
    canImport: boolean;
  }>;
  stats: {
    total: number;
    valid: number;
    blocked: number;
  };
};

export type ImportCommitResult = {
  importedCount: number;
  skippedCount: number;
  imported: string[];
  skipped: Array<{ fullName: string; reason: string }>;
};
