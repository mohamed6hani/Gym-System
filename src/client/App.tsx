import {
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useState,
  startTransition,
} from "react";
import {
  ArrowRightLeft,
  Banknote,
  BellRing,
  CalendarClock,
  Camera,
  ClipboardList,
  Database as DatabaseIcon,
  Download,
  FileSpreadsheet,
  Globe,
  LogOut,
  MoonStar,
  QrCode,
  RefreshCcw,
  ScanLine,
  ShieldCheck,
  SunMedium,
  UserRound,
  WalletCards,
} from "lucide-react";
import { ApiError, api, download } from "./lib/api";
import { roleLabel, statusLabel, t } from "./lib/i18n";
import type {
  AppConfig,
  CheckInResult,
  ImportCommitResult,
  ImportPreview,
  Lang,
  Member,
  PaymentResult,
  Plan,
  RenewalResult,
  SessionPayload,
  Summary,
} from "./lib/types";

type Flash = {
  tone: "success" | "error";
  message: string;
};

type ThemeMode = "light" | "dark";
type PlanTierKey = "standard" | "silver" | "golden" | "diamond";
type PresetPlanDurationKey = "1m" | "3m" | "6m" | "12m";
type PlanDurationKey = PresetPlanDurationKey | "custom";

type PlanCatalogItem = {
  name: string;
  durationDays: number;
  price: number;
  tierKey: PlanTierKey;
  durationKey: PlanDurationKey;
  enabled: boolean;
};

type SetupForm = {
  gymNameAr: string;
  gymNameEn: string;
  phone: string;
  address: string;
  ownerName: string;
  ownerUsername: string;
  ownerPassword: string;
  receptionistName: string;
  receptionistUsername: string;
  receptionistPassword: string;
  loadDemoData: boolean;
  plans: PlanCatalogItem[];
};

type PlanDraft = PlanCatalogItem & {
  id: string;
  isActive: boolean;
};

const presetPlanDurationOptions = [
  { key: "1m", months: 1, durationDays: 30, labelEn: "1 Month", labelAr: "شهر واحد", shortEn: "1M", shortAr: "1 شهر" },
  { key: "3m", months: 3, durationDays: 90, labelEn: "3 Months", labelAr: "3 شهور", shortEn: "3M", shortAr: "3 شهور" },
  { key: "6m", months: 6, durationDays: 180, labelEn: "6 Months", labelAr: "6 شهور", shortEn: "6M", shortAr: "6 شهور" },
  { key: "12m", months: 12, durationDays: 365, labelEn: "12 Months", labelAr: "12 شهر", shortEn: "12M", shortAr: "12 شهر" },
] as const satisfies ReadonlyArray<{
  key: PresetPlanDurationKey;
  months: number;
  durationDays: number;
  labelEn: string;
  labelAr: string;
  shortEn: string;
  shortAr: string;
}>;

const planDurationOptions = [
  ...presetPlanDurationOptions,
  {
    key: "custom",
    months: 0,
    durationDays: 30,
    labelEn: "Custom dates",
    labelAr: "تواريخ مخصصة",
    shortEn: "Custom",
    shortAr: "مخصص",
  },
] as const satisfies ReadonlyArray<{
  key: PlanDurationKey;
  months: number;
  durationDays: number;
  labelEn: string;
  labelAr: string;
  shortEn: string;
  shortAr: string;
}>;

const planTierOptions = [
  {
    key: "standard",
    labelEn: "Standard",
    labelAr: "ستاندرد",
    summaryEn: "Independent training access for members who just need the floor and equipment.",
    summaryAr: "دخول أساسي للأعضاء الذين يريدون استخدام الجيم والأجهزة فقط.",
    featuresEn: ["Open gym access", "General trainer supervision"],
    featuresAr: ["دخول كامل للجيم", "متابعة عامة من المدرب"],
  },
  {
    key: "silver",
    labelEn: "Silver Plan",
    labelAr: "سيلفر",
    summaryEn: "Adds light coaching support and periodic member follow-up.",
    summaryAr: "يضيف متابعة تدريب أساسية ولمسات coaching خفيفة للعميل.",
    featuresEn: ["Coaching check-ins", "Basic program follow-up"],
    featuresAr: ["جلسات متابعة", "متابعة أساسية للبرنامج"],
  },
  {
    key: "golden",
    labelEn: "Golden Plan",
    labelAr: "جولدن",
    summaryEn: "Full coaching support with routine updates and performance guidance.",
    summaryAr: "متابعة تدريب كاملة مع تعديل البرنامج وتوجيه الأداء.",
    featuresEn: ["Full coaching support", "Workout updates"],
    featuresAr: ["coaching كامل", "تعديلات على التمرين"],
  },
  {
    key: "diamond",
    labelEn: "Diamond Plan",
    labelAr: "دايموند",
    summaryEn: "Premium package with full coaching plus a diet plan.",
    summaryAr: "الباقة الأعلى وتشمل coaching كامل مع نظام غذائي.",
    featuresEn: ["Full coaching support", "Diet plan included"],
    featuresAr: ["coaching كامل", "نظام غذائي"],
  },
] as const satisfies ReadonlyArray<{
  key: PlanTierKey;
  labelEn: string;
  labelAr: string;
  summaryEn: string;
  summaryAr: string;
  featuresEn: readonly string[];
  featuresAr: readonly string[];
}>;

const basePlanPrices: Record<PresetPlanDurationKey, number> = {
  "1m": 650,
  "3m": 1750,
  "6m": 3300,
  "12m": 6200,
};

const tierPriceMultipliers: Record<PlanTierKey, number> = {
  standard: 1,
  silver: 1.2,
  golden: 1.42,
  diamond: 1.65,
};

function getPlanTier(tierKey: PlanTierKey) {
  return planTierOptions.find((option) => option.key === tierKey) ?? planTierOptions[0];
}

function getPlanDuration(durationKey: PlanDurationKey) {
  return planDurationOptions.find((option) => option.key === durationKey) ?? planDurationOptions[0];
}

function roundedPlanPrice(amount: number) {
  return Math.round(amount / 50) * 50;
}

function buildPlanName(tierKey: PlanTierKey, durationKey: PlanDurationKey, durationDays: number = getPlanDuration(durationKey).durationDays) {
  const tier = getPlanTier(tierKey);
  const duration = getPlanDuration(durationKey);
  if (durationKey === "custom") {
    return `${tier.labelEn} - Custom (${durationDays} Days) / ${tier.labelAr} - مخصص (${durationDays} يوم)`;
  }
  return `${tier.labelEn} - ${duration.labelEn} / ${tier.labelAr} - ${duration.labelAr}`;
}

function defaultPlanPrice(tierKey: PlanTierKey, durationKey: PlanDurationKey, durationDays: number = getPlanDuration(durationKey).durationDays) {
  if (durationKey === "custom") {
    const proratedMonthlyPrice = (basePlanPrices["1m"] / 30) * Math.max(durationDays, 1);
    return roundedPlanPrice(proratedMonthlyPrice * tierPriceMultipliers[tierKey]);
  }
  return roundedPlanPrice(basePlanPrices[durationKey] * tierPriceMultipliers[tierKey]);
}

function createPlanCatalogItem(tierKey: PlanTierKey, durationKey: PlanDurationKey): PlanCatalogItem {
  const duration = getPlanDuration(durationKey);
  return {
    name: buildPlanName(tierKey, durationKey, duration.durationDays),
    durationDays: duration.durationDays,
    price: defaultPlanPrice(tierKey, durationKey, duration.durationDays),
    tierKey,
    durationKey,
    enabled: true,
  };
}

function createStarterPlanCatalog() {
  return presetPlanDurationOptions.flatMap((duration) => planTierOptions.map((tier) => createPlanCatalogItem(tier.key, duration.key)));
}

function createDefaultSetupForm(): SetupForm {
  return {
    gymNameAr: "",
    gymNameEn: "",
    phone: "",
    address: "",
    ownerName: "",
    ownerUsername: "owner",
    ownerPassword: "",
    receptionistName: "",
    receptionistUsername: "reception",
    receptionistPassword: "",
    loadDemoData: false,
    plans: createStarterPlanCatalog(),
  };
}

function inferPlanTierKey(name: string): PlanTierKey {
  const normalized = name.toLowerCase();
  if (normalized.includes("diamond") || normalized.includes("دايموند")) return "diamond";
  if (normalized.includes("golden") || normalized.includes("gold ") || normalized.includes("جولدن")) return "golden";
  if (normalized.includes("silver") || normalized.includes("سيلفر")) return "silver";
  return "standard";
}

function inferPlanDurationKey(durationDays: number, name = ""): PlanDurationKey {
  const normalized = name.toLowerCase();
  if (normalized.includes("custom") || normalized.includes("مخصص")) return "custom";
  if (durationDays >= 330 && durationDays <= 380) return "12m";
  if (durationDays >= 165 && durationDays <= 195) return "6m";
  if (durationDays >= 80 && durationDays <= 100) return "3m";
  if (durationDays >= 25 && durationDays <= 45) return "1m";
  return "custom";
}

function createPlanDraft(plan?: Partial<Plan>): PlanDraft {
  const durationDays = plan?.durationDays ?? 30;
  const durationKey = inferPlanDurationKey(durationDays, plan?.name ?? "");
  const tierKey = inferPlanTierKey(plan?.name ?? "");

  return {
    id: plan?.id ?? "",
    name: plan?.name ?? buildPlanName(tierKey, durationKey, durationDays),
    durationDays,
    price: plan?.price ?? defaultPlanPrice(tierKey, durationKey, durationDays),
    isActive: plan?.isActive ?? true,
    tierKey,
    durationKey,
    enabled: true,
  };
}

const DAY_IN_MS = 24 * 60 * 60 * 1000;

function toUtcDateValue(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return Date.UTC(year, month - 1, day);
}

function calculateDurationDaysFromDates(startDate: string, endDate: string) {
  const start = toUtcDateValue(startDate);
  const end = toUtcDateValue(endDate);
  if (start === null || end === null || end < start) return null;
  return Math.floor((end - start) / DAY_IN_MS) + 1;
}

function calculateEndDateFromStart(startDate: string, durationDays: number) {
  const start = toUtcDateValue(startDate);
  if (start === null) return "";
  return new Date(start + (Math.max(durationDays, 1) - 1) * DAY_IN_MS).toISOString().slice(0, 10);
}

function currentDateInputValue() {
  const now = new Date();
  const shifted = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 10);
}

function findMatchingPlanInCatalog(plans: Plan[], tierKey: PlanTierKey, durationKey: PlanDurationKey, durationDays: number) {
  const matchesPlan = (plan: Plan) => {
    if (inferPlanTierKey(plan.name) !== tierKey) return false;
    if (durationKey === "custom") return plan.durationDays === durationDays;
    return inferPlanDurationKey(plan.durationDays, plan.name) === durationKey;
  };

  return plans.find((plan) => plan.isActive && matchesPlan(plan)) ?? plans.find((plan) => matchesPlan(plan)) ?? null;
}

const defaultMemberDraft = {
  id: "",
  legacyId: "",
  fullName: "",
  phone: "",
  note: "",
  planId: "",
  membershipStart: new Date().toISOString().slice(0, 10),
  membershipEnd: "",
};

const paymentMethods = [
  { value: "cash", en: "Cash", ar: "نقدي" },
  { value: "card", en: "Card", ar: "بطاقة" },
  { value: "transfer", en: "Transfer", ar: "تحويل" },
];

function formatMoney(amount: number, currency = "EGP", lang: Lang) {
  return new Intl.NumberFormat(lang === "ar" ? "ar-EG" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDate(value: string | null, lang: Lang) {
  if (!value) return "-";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
  }).format(new Date(value));
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function printDocument(title: string, body: string) {
  const popup = window.open("", "_blank", "width=960,height=760");
  if (!popup) return;

  popup.document.write(`
    <html lang="en">
      <head>
        <title>${title}</title>
        <style>
          body { font-family: "Tajawal", sans-serif; padding: 24px; background: #050505; color: #fef4b3; }
          .print-card { max-width: 720px; margin: 0 auto; background: #131313; border: 2px solid #f2c300; border-radius: 24px; padding: 24px; }
          .print-card h1, .print-card h2 { font-family: "Space Grotesk", sans-serif; margin: 0 0 12px; }
          .grid { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .metric { background: rgba(242, 195, 0, 0.12); border: 1px solid rgba(242, 195, 0, 0.28); border-radius: 16px; padding: 12px; }
          img { max-width: 100%; }
        </style>
      </head>
      <body>${body}</body>
    </html>
  `);
  popup.document.close();
  popup.focus();
  popup.print();
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    const stored = window.localStorage.getItem("pulse.lang");
    return stored === "en" ? "en" : "ar";
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const stored = window.localStorage.getItem("pulse.theme");
    if (stored === "light" || stored === "dark") return stored;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [receipt, setReceipt] = useState<PaymentResult["payment"] | RenewalResult["renewal"] | null>(null);
  const [qrMember, setQrMember] = useState<Member | null>(null);
  const [activeTab, setActiveTab] = useState("overview");

  useEffect(() => {
    window.localStorage.setItem("pulse.lang", lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  useEffect(() => {
    window.localStorage.setItem("pulse.theme", theme);
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    const timer = flash ? window.setTimeout(() => setFlash(null), 3500) : null;
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [flash]);

  async function refreshSession() {
    const payload = await api<SessionPayload>("/api/auth/session");
    startTransition(() => {
      setSession(payload);
      if (payload.user?.role === "RECEPTIONIST") {
        setActiveTab("database");
      }
    });
    return payload;
  }

  async function refreshOperationalData() {
    const [membersPayload, plansPayload, summaryPayload] = await Promise.all([
      api<Member[]>("/api/members"),
      api<Plan[]>("/api/plans"),
      api<Summary>("/api/reports/summary"),
    ]);

    startTransition(() => {
      setMembers(membersPayload);
      setPlans(plansPayload);
      setSummary(summaryPayload);
    });
  }

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const bootstrap = await refreshSession();
        if (bootstrap.user && mounted) {
          await refreshOperationalData();
        }
      } catch (error) {
        setFlash({
          tone: "error",
          message: error instanceof Error ? error.message : String(error),
        });
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  async function runAction(action: () => Promise<void>, successMessage?: string) {
    setBusy(true);
    try {
      await action();
      if (successMessage) setFlash({ tone: "success", message: successMessage });
    } catch (error) {
      setFlash({
        tone: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSetup(form: SetupForm) {
    await runAction(async () => {
      const payload = await api<SessionPayload>("/api/setup", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setSession(payload);
      await refreshOperationalData();
    }, t(lang, "setup"));
  }

  async function handleLogin(username: string, password: string) {
    await runAction(async () => {
      const payload = await api<SessionPayload>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      setSession(payload);
      await refreshOperationalData();
    }, t(lang, "login"));
  }

  async function handleLogout() {
    await runAction(async () => {
      await api("/api/auth/logout", { method: "POST" });
      setMembers([]);
      setPlans([]);
      setSummary(null);
      const payload = await refreshSession();
      setSession(payload);
    });
  }

  if (loading || !session) {
    return <SplashScreen lang={lang} />;
  }

  if (session.needsSetup) {
    return (
      <SetupScreen
        lang={lang}
        theme={theme}
        busy={busy}
        onLangToggle={() => setLang((prev) => (prev === "ar" ? "en" : "ar"))}
        onThemeToggle={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
        onSubmit={handleSetup}
      />
    );
  }

  if (!session.user || !session.config) {
    return (
      <LoginScreen
        lang={lang}
        theme={theme}
        busy={busy}
        onLangToggle={() => setLang((prev) => (prev === "ar" ? "en" : "ar"))}
        onThemeToggle={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
        onSubmit={handleLogin}
      />
    );
  }

  return (
      <DashboardScreen
        lang={lang}
        theme={theme}
      busy={busy}
      session={session}
      summary={summary}
      members={members}
      plans={plans}
      activeTab={activeTab}
      flash={flash}
      receipt={receipt}
      qrMember={qrMember}
      onLangToggle={() => setLang((prev) => (prev === "ar" ? "en" : "ar"))}
      onThemeToggle={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
      onTabChange={setActiveTab}
        onLogout={handleLogout}
        onRefresh={async () => {
          await runAction(async () => {
            await refreshOperationalData();
          });
        }}
        onSaveMember={async (payload) => {
          await runAction(async () => {
            const url = payload.id ? `/api/members/${payload.id}` : "/api/members";
          await api(url, {
            method: payload.id ? "PATCH" : "POST",
            body: JSON.stringify(payload),
          });
          await refreshOperationalData();
        }, t(lang, payload.id ? "update" : "create"));
      }}
      onArchiveMember={async (id) => {
        await runAction(async () => {
          await api(`/api/members/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ archived: true }),
          });
          await refreshOperationalData();
        }, t(lang, "archive"));
      }}
      onRecordPayment={async (payload) => {
        await runAction(async () => {
          const result = await api<PaymentResult>("/api/payments", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          setReceipt(result.payment);
          await refreshOperationalData();
        }, t(lang, "recordPayment"));
      }}
      onRenew={async (payload) => {
        await runAction(async () => {
          const result = await api<RenewalResult>("/api/renewals", {
            method: "POST",
            body: JSON.stringify(payload),
          });
          setReceipt(result.renewal);
          await refreshOperationalData();
        }, t(lang, "renewMembership"));
      }}
      onCheckin={async (payload) => {
        await runAction(async () => {
          try {
            await api<CheckInResult>("/api/checkins", {
              method: "POST",
              body: JSON.stringify(payload),
            });
          } catch (error) {
            if (error instanceof ApiError && error.status === 409) {
              const reason = window.prompt(t(lang, "needsOverride"));
              if (reason) {
                await api<CheckInResult>("/api/checkins", {
                  method: "POST",
                  body: JSON.stringify({ ...payload, overrideReason: reason }),
                });
              } else {
                throw error;
              }
            } else {
              throw error;
            }
          }
          await refreshOperationalData();
        }, t(lang, "checkin"));
      }}
      onCommitImport={async (previewToken) => {
        let result: ImportCommitResult | null = null;
        await runAction(async () => {
          result = await api<ImportCommitResult>("/api/import/members", {
            method: "POST",
            body: JSON.stringify({ previewToken }),
          });
          await refreshOperationalData();
        }, t(lang, "imported"));
        return result;
      }}
      onExport={async (entity) => {
        await runAction(async () => {
          const blob = await download(`/api/export/${entity}`, { method: "POST" });
          saveBlob(blob, `${entity}.csv`);
        });
      }}
      onShowQr={(member) => setQrMember(member)}
      onCloseReceipt={() => setReceipt(null)}
      onCloseQr={() => setQrMember(null)}
    />
  );
}

function SplashScreen({ lang }: { lang: Lang }) {
  return (
    <div className="app-shell centered-screen">
      <div className="hero-card loading-card">
        <div className="pill">{t(lang, "salesReady")}</div>
        <h1>{t(lang, "brand")}</h1>
        <p>{t(lang, "subbrand")}</p>
      </div>
    </div>
  );
}

function SetupScreen({
  lang,
  theme,
  busy,
  onLangToggle,
  onThemeToggle,
  onSubmit,
}: {
  lang: Lang;
  theme: ThemeMode;
  busy: boolean;
  onLangToggle: () => void;
  onThemeToggle: () => void;
  onSubmit: (form: SetupForm) => Promise<void>;
}) {
  const [form, setForm] = useState<SetupForm>(() => createDefaultSetupForm());
  const enabledPlans = form.plans.filter((plan) => plan.enabled);

  const updatePlan = (index: number, patch: Partial<PlanCatalogItem>) => {
    setForm((current) => {
      const plans = [...current.plans];
      plans[index] = {
        ...plans[index],
        ...patch,
      };
      return { ...current, plans };
    });
  };

  return (
    <div className="app-shell centered-screen">
      <div className="hero-grid">
        <section className="hero-card">
          <div className="hero-head">
            <div className="pill">{t(lang, "setup")}</div>
            <div className="hero-actions">
              <ThemeToggle theme={theme} lang={lang} onToggle={onThemeToggle} />
              <button className="ghost-button" type="button" onClick={onLangToggle}>
                <Globe size={16} />
                {lang === "ar" ? "EN" : "AR"}
              </button>
            </div>
          </div>
          <h1>{t(lang, "brand")}</h1>
          <p>{t(lang, "setupHelp")}</p>
          <div className="highlight-stack">
            <Highlight icon={<ShieldCheck size={18} />} title={t(lang, "gymProfile")} text={t(lang, "firstImport")} />
            <Highlight icon={<ClipboardList size={18} />} title={t(lang, "salesReady")} text={t(lang, "demoNote")} />
          </div>
        </section>

        <section className="panel panel-form">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void onSubmit({ ...form, plans: enabledPlans });
            }}
            className="form-grid"
          >
            <div className="section-title">{t(lang, "gymProfile")}</div>
            <label>
              <span>Gym name (AR)</span>
              <input value={form.gymNameAr} onChange={(e) => setForm({ ...form, gymNameAr: e.target.value })} />
            </label>
            <label>
              <span>Gym name (EN)</span>
              <input value={form.gymNameEn} onChange={(e) => setForm({ ...form, gymNameEn: e.target.value })} />
            </label>
            <label>
              <span>Phone</span>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </label>
            <label>
              <span>Address</span>
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </label>

            <div className="section-title">{t(lang, "credentials")}</div>
            <label>
              <span>{t(lang, "owner")}</span>
              <input value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} />
            </label>
            <label>
              <span>{t(lang, "owner")} username</span>
              <input value={form.ownerUsername} onChange={(e) => setForm({ ...form, ownerUsername: e.target.value })} />
            </label>
            <label>
              <span>{t(lang, "owner")} password</span>
              <input type="password" value={form.ownerPassword} onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })} />
            </label>
            <label>
              <span>{t(lang, "receptionist")}</span>
              <input value={form.receptionistName} onChange={(e) => setForm({ ...form, receptionistName: e.target.value })} />
            </label>
            <label>
              <span>{t(lang, "receptionist")} username</span>
              <input
                value={form.receptionistUsername}
                onChange={(e) => setForm({ ...form, receptionistUsername: e.target.value })}
              />
            </label>
            <label>
              <span>{t(lang, "receptionist")} password</span>
              <input
                type="password"
                value={form.receptionistPassword}
                onChange={(e) => setForm({ ...form, receptionistPassword: e.target.value })}
              />
            </label>

            <div className="section-title">{t(lang, "starterPlans")}</div>
            <div className="plan-section-copy">
              <strong>{lang === "ar" ? `${enabledPlans.length} باقة مفعلة` : `${enabledPlans.length} plans enabled`}</strong>
              <span>
                {lang === "ar"
                  ? "اختر مدد 1 و3 و6 و12 شهر مع مستويات Standard وSilver وGolden وDiamond."
                  : "Pick from 1, 3, 6, and 12 month durations across Standard, Silver, Golden, and Diamond tiers."}
              </span>
            </div>
            <div className="plan-grid">
              {form.plans.map((plan, index) => (
                <PlanCard key={`${plan.tierKey}-${plan.durationKey}`} lang={lang} plan={plan} selected={plan.enabled}>
                  <label className="plan-toggle">
                    <input
                      type="checkbox"
                      checked={plan.enabled}
                      onChange={(e) => updatePlan(index, { enabled: e.target.checked })}
                    />
                    <span>{lang === "ar" ? "عرض هذه الباقة" : "Offer this plan"}</span>
                  </label>
                  <label className="plan-price-field">
                    <span>{lang === "ar" ? "السعر" : "Price"}</span>
                    <input
                      type="number"
                      min={0}
                      value={plan.price}
                      onChange={(e) => updatePlan(index, { price: Number(e.target.value) || 0 })}
                    />
                  </label>
                </PlanCard>
              ))}
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={form.loadDemoData}
                onChange={(e) => setForm({ ...form, loadDemoData: e.target.checked })}
              />
              <span>{t(lang, "loadDemo")}</span>
            </label>

            <button className="primary-button" type="submit" disabled={busy || enabledPlans.length === 0}>
              {busy ? "..." : t(lang, "setup")}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

function LoginScreen({
  lang,
  theme,
  busy,
  onLangToggle,
  onThemeToggle,
  onSubmit,
}: {
  lang: Lang;
  theme: ThemeMode;
  busy: boolean;
  onLangToggle: () => void;
  onThemeToggle: () => void;
  onSubmit: (username: string, password: string) => Promise<void>;
}) {
  const [username, setUsername] = useState("owner");
  const [password, setPassword] = useState("");

  return (
    <div className="app-shell centered-screen">
      <div className="hero-grid">
        <section className="hero-card">
          <div className="hero-head">
            <div className="pill">{t(lang, "login")}</div>
            <div className="hero-actions">
              <ThemeToggle theme={theme} lang={lang} onToggle={onThemeToggle} />
              <button className="ghost-button" type="button" onClick={onLangToggle}>
                <Globe size={16} />
                {lang === "ar" ? "EN" : "AR"}
              </button>
            </div>
          </div>
          <h1>{t(lang, "brand")}</h1>
          <p>{t(lang, "loginHelp")}</p>
          <div className="highlight-stack">
            <Highlight icon={<WalletCards size={18} />} title={t(lang, "paymentDesk")} text={t(lang, "demoCredentials")} />
            <Highlight icon={<QrCode size={18} />} title={t(lang, "checkin")} text={t(lang, "qrHint")} />
          </div>
        </section>

        <section className="panel panel-form">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void onSubmit(username, password);
            }}
            className="form-grid"
          >
            <label>
              <span>Username</span>
              <input value={username} onChange={(e) => setUsername(e.target.value)} />
            </label>
            <label>
              <span>Password</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? "..." : t(lang, "login")}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

function DashboardScreen({
  lang,
  theme,
  busy,
  session,
  summary,
  members,
  plans,
  activeTab,
  flash,
  receipt,
  qrMember,
  onLangToggle,
  onThemeToggle,
  onTabChange,
  onLogout,
  onRefresh,
  onSaveMember,
  onArchiveMember,
  onRecordPayment,
  onRenew,
  onCheckin,
  onCommitImport,
  onExport,
  onShowQr,
  onCloseReceipt,
  onCloseQr,
}: {
  lang: Lang;
  theme: ThemeMode;
  busy: boolean;
  session: SessionPayload;
  summary: Summary | null;
  members: Member[];
  plans: Plan[];
  activeTab: string;
  flash: Flash | null;
  receipt: PaymentResult["payment"] | RenewalResult["renewal"] | null;
  qrMember: Member | null;
  onLangToggle: () => void;
  onThemeToggle: () => void;
  onTabChange: (tab: string) => void;
  onLogout: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onSaveMember: (payload: Record<string, unknown>) => Promise<void>;
  onArchiveMember: (id: string) => Promise<void>;
  onRecordPayment: (payload: Record<string, unknown>) => Promise<void>;
  onRenew: (payload: Record<string, unknown>) => Promise<void>;
  onCheckin: (payload: Record<string, unknown>) => Promise<void>;
  onCommitImport: (previewToken: string) => Promise<ImportCommitResult | null>;
  onExport: (entity: "members" | "payments" | "checkins") => Promise<void>;
  onShowQr: (member: Member) => void;
  onCloseReceipt: () => void;
  onCloseQr: () => void;
}) {
  const user = session.user!;
  const config = session.config!;
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const ownerTabs = [
    { id: "overview", label: t(lang, "overview"), icon: <ClipboardList size={16} /> },
    { id: "database", label: lang === "ar" ? "قاعدة البيانات" : "Database", icon: <DatabaseIcon size={16} /> },
    { id: "members", label: t(lang, "members"), icon: <UserRound size={16} /> },
    { id: "checkin", label: t(lang, "checkin"), icon: <ScanLine size={16} /> },
    { id: "imports", label: t(lang, "imports"), icon: <FileSpreadsheet size={16} /> },
  ];
  const tabs = user.role === "OWNER" ? ownerTabs : ownerTabs.filter((tab) => tab.id !== "imports");

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="pill">{roleLabel(lang, user.role)}</div>
          <h1>{lang === "ar" ? config.gymNameAr || config.gymNameEn : config.gymNameEn || config.gymNameAr}</h1>
          <p>{t(lang, "subbrand")}</p>
        </div>
        <div className="topbar-actions">
          <ThemeToggle theme={theme} lang={lang} onToggle={onThemeToggle} />
          <button className="ghost-button" type="button" onClick={onLangToggle}>
            <Globe size={16} />
            {lang === "ar" ? "EN" : "AR"}
          </button>
          <button className="ghost-button" type="button" onClick={() => void onRefresh()}>
            <RefreshCcw size={16} />
            Refresh
          </button>
          <button className="ghost-button danger" type="button" onClick={() => void onLogout()}>
            <LogOut size={16} />
            {t(lang, "logout")}
          </button>
        </div>
      </header>

      <nav className="tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`tab-button ${activeTab === tab.id ? "active" : ""}`}
            type="button"
            onClick={() => onTabChange(tab.id)}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </nav>

      {flash ? <div className={`flash ${flash.tone}`}>{flash.message}</div> : null}

      {activeTab === "overview" ? (
        <OverviewPanel lang={lang} config={config} summary={summary} onExport={onExport} isOwner={user.role === "OWNER"} />
      ) : null}
      {activeTab === "database" ? (
        <DatabasePanel
          lang={lang}
          members={members}
          selectedMemberId={selectedMemberId}
          onSelectMember={(memberId) => {
            setSelectedMemberId(memberId);
            onTabChange("members");
          }}
        />
      ) : null}
      {activeTab === "members" ? (
        <MembersPanel
          lang={lang}
          busy={busy}
          config={config}
          members={members}
          plans={plans}
          selectedMemberId={selectedMemberId}
          onSelectMember={setSelectedMemberId}
          onSaveMember={onSaveMember}
          onArchiveMember={onArchiveMember}
          onRecordPayment={onRecordPayment}
          onRenew={onRenew}
          onShowQr={onShowQr}
        />
      ) : null}
      {activeTab === "checkin" ? <CheckinPanel lang={lang} summary={summary} members={members} onCheckin={onCheckin} /> : null}
      {activeTab === "imports" && user.role === "OWNER" ? (
        <ImportPanel lang={lang} onCommitImport={onCommitImport} onExport={onExport} />
      ) : null}

      {receipt ? <ReceiptModal lang={lang} config={config} receipt={receipt} onClose={onCloseReceipt} /> : null}
      {qrMember ? <QrModal lang={lang} config={config} member={qrMember} onClose={onCloseQr} /> : null}
    </div>
  );
}

function OverviewPanel({
  lang,
  config,
  summary,
  onExport,
  isOwner,
}: {
  lang: Lang;
  config: AppConfig;
  summary: Summary | null;
  onExport: (entity: "members" | "payments" | "checkins") => Promise<void>;
  isOwner: boolean;
}) {
  return (
    <div className="dashboard-grid">
      <section className="metrics-grid">
        <MetricCard icon={<UserRound size={18} />} label={t(lang, "activeMembers")} value={summary?.stats.activeMembers ?? 0} />
        <MetricCard icon={<BellRing size={18} />} label={t(lang, "expiringSoon")} value={summary?.stats.expiringSoon ?? 0} />
        <MetricCard icon={<CalendarClock size={18} />} label={t(lang, "overdue")} value={summary?.stats.overdue ?? 0} />
        <MetricCard
          icon={<Banknote size={18} />}
          label={t(lang, "paymentsToday")}
          value={formatMoney(summary?.stats.paymentsTodayAmount ?? 0, config.currency, lang)}
        />
        <MetricCard icon={<ScanLine size={18} />} label={t(lang, "checkinsToday")} value={summary?.stats.checkInsToday ?? 0} />
      </section>

      <section className="grid-2">
        <Panel title={t(lang, "expiringSoon")}>
          {summary?.expiringSoon.length ? (
            <MiniTable
              rows={summary.expiringSoon.map((member) => ({
                heading: member.fullName,
                subheading: `${member.planName} • ${formatDate(member.membershipEnd, lang)}`,
                badge: statusLabel(lang, member.status),
              }))}
            />
          ) : (
            <EmptyState text={t(lang, "noData")} />
          )}
        </Panel>

        <Panel title={t(lang, "overdue")}>
          {summary?.overdue.length ? (
            <MiniTable
              rows={summary.overdue.map((member) => ({
                heading: member.fullName,
                subheading: `${member.phone} • ${formatDate(member.membershipEnd, lang)}`,
                badge: statusLabel(lang, member.status),
              }))}
            />
          ) : (
            <EmptyState text={t(lang, "noData")} />
          )}
        </Panel>
      </section>

      <section className="grid-2">
        <Panel title={t(lang, "paymentsToday")}>
          {summary?.recentPayments.length ? (
            <MiniTable
              rows={summary.recentPayments.map((payment) => ({
                heading: payment.memberName,
                subheading: `${formatMoney(payment.amount, config.currency, lang)} • ${payment.method}`,
                badge: payment.receiptNumber,
              }))}
            />
          ) : (
            <EmptyState text={t(lang, "noData")} />
          )}
        </Panel>

        <Panel title={t(lang, "checkinsToday")}>
          {summary?.recentCheckIns.length ? (
            <MiniTable
              rows={summary.recentCheckIns.map((checkIn) => ({
                heading: checkIn.memberName,
                subheading: `${formatDate(checkIn.checkedInAt, lang)} • ${checkIn.handledBy}`,
                badge: checkIn.source,
              }))}
            />
          ) : (
            <EmptyState text={t(lang, "noData")} />
          )}
        </Panel>
      </section>

      {isOwner ? (
        <Panel title={t(lang, "imports")}>
          <div className="action-row">
            <button className="secondary-button" type="button" onClick={() => void onExport("members")}>
              <Download size={16} />
              {t(lang, "exportMembers")}
            </button>
            <button className="secondary-button" type="button" onClick={() => void onExport("payments")}>
              <Download size={16} />
              {t(lang, "exportPayments")}
            </button>
            <button className="secondary-button" type="button" onClick={() => void onExport("checkins")}>
              <Download size={16} />
              {t(lang, "exportCheckins")}
            </button>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}

function DatabasePanel({
  lang,
  members,
  selectedMemberId,
  onSelectMember,
}: {
  lang: Lang;
  members: Member[];
  selectedMemberId: string;
  onSelectMember: (memberId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const deferredSearch = useDeferredValue(search);

  const filteredMembers = useMemo(
    () =>
      members.filter((member) => {
        if (statusFilter && member.status !== statusFilter) return false;
        if (!deferredSearch) return true;
        const haystack = `${member.fullName} ${member.phone} ${member.legacyId ?? ""}`.toLowerCase();
        return haystack.includes(deferredSearch.toLowerCase());
      }),
    [members, statusFilter, deferredSearch],
  );

  return (
    <div className="dashboard-grid">
      <Panel title={lang === "ar" ? "قاعدة البيانات" : "Database"}>
        <p className="panel-copy">
          {lang === "ar"
            ? "ابحث عن الأعضاء أو افتحهم يدويًا. الضغط على أي صف ينقلك مباشرة إلى مساحة Members."
            : "Search for members or look them up manually. Clicking a row opens that member in the Members workspace."}
        </p>
        <div className="toolbar">
          <input placeholder={t(lang, "searchMembers")} value={search} onChange={(e) => setSearch(e.target.value)} />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All</option>
            <option value="ACTIVE">{statusLabel(lang, "ACTIVE")}</option>
            <option value="EXPIRING_SOON">{statusLabel(lang, "EXPIRING_SOON")}</option>
            <option value="OVERDUE">{statusLabel(lang, "OVERDUE")}</option>
            <option value="ARCHIVED">{statusLabel(lang, "ARCHIVED")}</option>
          </select>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Status</th>
                <th>Plan</th>
              </tr>
            </thead>
            <tbody>
              {filteredMembers.map((member) => (
                <tr
                  key={member.id}
                  className={selectedMemberId === member.id ? "selected-row" : ""}
                  onClick={() => onSelectMember(member.id)}
                >
                  <td>{member.fullName}</td>
                  <td>{member.phone}</td>
                  <td>
                    <span className={`status-pill ${member.status.toLowerCase()}`}>{statusLabel(lang, member.status)}</span>
                  </td>
                  <td>{member.planName || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function MembersPanel({
  lang,
  busy,
  config,
  members,
  plans,
  selectedMemberId,
  onSelectMember,
  onSaveMember,
  onArchiveMember,
  onRecordPayment,
  onRenew,
  onShowQr,
}: {
  lang: Lang;
  busy: boolean;
  config: AppConfig;
  members: Member[];
  plans: Plan[];
  selectedMemberId: string;
  onSelectMember: (memberId: string) => void;
  onSaveMember: (payload: Record<string, unknown>) => Promise<void>;
  onArchiveMember: (id: string) => Promise<void>;
  onRecordPayment: (payload: Record<string, unknown>) => Promise<void>;
  onRenew: (payload: Record<string, unknown>) => Promise<void>;
  onShowQr: (member: Member) => void;
}) {
  const [draft, setDraft] = useState(defaultMemberDraft);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [paymentNote, setPaymentNote] = useState("");
  const [planDraft, setPlanDraft] = useState<PlanDraft>(() => createPlanDraft());

  const selectedMember = useMemo(() => members.find((member) => member.id === selectedMemberId) ?? null, [members, selectedMemberId]);
  const paymentAmountValue = selectedMember ? Math.max(planDraft.price || selectedMember.planPrice || 0, 0) : 0;

  useEffect(() => {
    if (!selectedMember) {
      setDraft(defaultMemberDraft);
      setPlanDraft(createPlanDraft());
      return;
    }

    const linkedPlan = plans.find((plan) => plan.id === (selectedMember.planId ?? ""));

    setDraft({
      id: selectedMember.id,
      legacyId: selectedMember.legacyId ?? "",
      fullName: selectedMember.fullName,
      phone: selectedMember.phone,
      note: selectedMember.note,
      planId: selectedMember.planId ?? "",
      membershipStart: selectedMember.membershipStart?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
      membershipEnd: selectedMember.membershipEnd?.slice(0, 10) ?? "",
    });
    if (linkedPlan) {
      setPlanDraft(createPlanDraft(linkedPlan));
      return;
    }

    const fallbackDurationDays =
      calculateDurationDaysFromDates(
        selectedMember.membershipStart?.slice(0, 10) ?? "",
        selectedMember.membershipEnd?.slice(0, 10) ?? "",
      ) ?? 30;

    setPlanDraft({
      ...createPlanDraft(),
      name: buildPlanName("standard", "custom", fallbackDurationDays),
      durationDays: fallbackDurationDays,
      price: defaultPlanPrice("standard", "custom", fallbackDurationDays),
      tierKey: "standard",
      durationKey: "custom",
    });
  }, [selectedMember, plans]);

  useEffect(() => {
    const linkedPlan = plans.find((plan) => plan.id === draft.planId);
    if (linkedPlan) {
      setPlanDraft(createPlanDraft(linkedPlan));
    }
  }, [draft.planId, plans]);

  const resolvePlanSelection = (tierKey: PlanTierKey, durationKey: PlanDurationKey, durationDays: number) => {
    const matchingPlan = findMatchingPlanInCatalog(plans, tierKey, durationKey, durationDays);
    if (matchingPlan) {
      return {
        nextPlanDraft: createPlanDraft(matchingPlan),
        nextPlanId: matchingPlan.id,
      };
    }

    return {
      nextPlanDraft: {
        ...planDraft,
        id: "",
        name: buildPlanName(tierKey, durationKey, durationDays),
        durationDays,
        price: defaultPlanPrice(tierKey, durationKey, durationDays),
        isActive: true,
        tierKey,
        durationKey,
        enabled: true,
      },
      nextPlanId: "",
    };
  };

  const applyPlanSelection = (patch: Partial<Pick<PlanDraft, "tierKey" | "durationKey">>) => {
    const tierKey = patch.tierKey ?? planDraft.tierKey;
    const durationKey = patch.durationKey ?? planDraft.durationKey;
    const nextMembershipEnd =
      durationKey === "custom"
        ? draft.membershipEnd || draft.membershipStart
        : calculateEndDateFromStart(draft.membershipStart, getPlanDuration(durationKey).durationDays);
    const nextDurationDays =
      durationKey === "custom"
        ? calculateDurationDaysFromDates(draft.membershipStart, nextMembershipEnd) ?? Math.max(planDraft.durationDays, 1)
        : getPlanDuration(durationKey).durationDays;
    const { nextPlanDraft, nextPlanId } = resolvePlanSelection(tierKey, durationKey, nextDurationDays);

    setPlanDraft(nextPlanDraft);
    setDraft((current) => ({
      ...current,
      membershipEnd: nextMembershipEnd,
      planId: nextPlanId,
    }));
  };

  const handleStartDateChange = (membershipStart: string) => {
    if (planDraft.durationKey === "custom") {
      const membershipEnd = draft.membershipEnd || membershipStart;
      const durationDays = calculateDurationDaysFromDates(membershipStart, membershipEnd) ?? Math.max(planDraft.durationDays, 1);
      const { nextPlanDraft, nextPlanId } = resolvePlanSelection(planDraft.tierKey, "custom", durationDays);
      setPlanDraft(nextPlanDraft);
      setDraft((current) => ({ ...current, membershipStart, membershipEnd, planId: nextPlanId }));
      return;
    }

    setDraft((current) => ({
      ...current,
      membershipStart,
      membershipEnd: calculateEndDateFromStart(membershipStart, planDraft.durationDays),
    }));
  };

  const handleEndDateChange = (membershipEnd: string) => {
    if (planDraft.durationKey === "custom") {
      const durationDays = calculateDurationDaysFromDates(draft.membershipStart, membershipEnd) ?? Math.max(planDraft.durationDays, 1);
      const { nextPlanDraft, nextPlanId } = resolvePlanSelection(planDraft.tierKey, "custom", durationDays);
      setPlanDraft(nextPlanDraft);
      setDraft((current) => ({ ...current, membershipEnd, planId: nextPlanId }));
      return;
    }

    setDraft((current) => ({ ...current, membershipEnd }));
  };

  const handleQuickRenew = () => {
    if (!selectedMember) return;
    const renewalDate = currentDateInputValue();
    const resolvedPlanId =
      draft.planId || findMatchingPlanInCatalog(plans, planDraft.tierKey, planDraft.durationKey, planDraft.durationDays)?.id || "";

    void onRenew({
      memberId: selectedMember.id,
      planId: resolvedPlanId,
      planSelection: {
        name: planDraft.name,
        durationDays: planDraft.durationDays,
        price: planDraft.price,
        isActive: planDraft.isActive,
      },
      renewalDate,
      amount: planDraft.price,
      method: "cash",
      note: `Quick renewal ${renewalDate}`,
    });
  };

  return (
    <div className="dashboard-grid">
      <section className="split-grid members-layout">
        <Panel title={lang === "ar" ? "Member Form" : "Member Form"}>
          <form
            className="form-grid"
            onSubmit={(event) => {
              event.preventDefault();
              const resolvedPlanId =
                draft.planId || findMatchingPlanInCatalog(plans, planDraft.tierKey, planDraft.durationKey, planDraft.durationDays)?.id || "";
              void onSaveMember({
                id: draft.id || undefined,
                legacyId: draft.legacyId,
                fullName: draft.fullName,
                phone: draft.phone,
                note: draft.note,
                planId: resolvedPlanId,
                planSelection: {
                  name: planDraft.name,
                  durationDays: planDraft.durationDays,
                  price: planDraft.price,
                  isActive: planDraft.isActive,
                },
                membershipStart: draft.membershipStart,
                membershipEnd: draft.membershipEnd || null,
              });
            }}
          >
            <label>
              <span>Legacy ID</span>
              <input value={draft.legacyId} onChange={(e) => setDraft({ ...draft, legacyId: e.target.value })} />
            </label>
            <label>
              <span>Name</span>
              <input value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} />
            </label>
            <label>
              <span>Phone</span>
              <input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
            </label>
            <div className="span-2 selector-block">
              <span className="section-label">{lang === "ar" ? "المدة" : "Duration"}</span>
              <div className="selector-grid">
                {planDurationOptions.map((duration) => (
                  <button
                    key={duration.key}
                    className={`selector-button ${planDraft.durationKey === duration.key ? "active" : ""}`}
                    type="button"
                    onClick={() => applyPlanSelection({ durationKey: duration.key })}
                  >
                    <strong>{lang === "ar" ? duration.shortAr : duration.shortEn}</strong>
                    <span>{lang === "ar" ? duration.labelAr : duration.labelEn}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="span-2 selector-block">
              <span className="section-label">{lang === "ar" ? "المستوى" : "Tier"}</span>
              <div className="selector-grid">
                {planTierOptions.map((tier) => (
                  <button
                    key={tier.key}
                    className={`selector-button selector-tier ${planDraft.tierKey === tier.key ? "active" : ""}`}
                    type="button"
                    onClick={() => applyPlanSelection({ tierKey: tier.key })}
                  >
                    <strong>{lang === "ar" ? tier.labelAr : tier.labelEn}</strong>
                    <span>{lang === "ar" ? tier.summaryAr : tier.summaryEn}</span>
                  </button>
                ))}
              </div>
            </div>
            <label>
              <span>Start date</span>
              <input
                type="date"
                value={draft.membershipStart}
                onChange={(e) => handleStartDateChange(e.target.value)}
              />
            </label>
            <label>
              <span>End date</span>
              <input type="date" value={draft.membershipEnd} onChange={(e) => handleEndDateChange(e.target.value)} />
            </label>
            <label className="span-2">
              <span>Notes</span>
              <textarea value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} rows={4} />
            </label>
            <div className="action-row">
              <button className="primary-button" type="submit" disabled={busy}>
                {draft.id ? t(lang, "update") : t(lang, "create")}
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  setDraft(defaultMemberDraft);
                  onSelectMember("");
                  setPlanDraft(createPlanDraft());
                }}
              >
                {t(lang, "reset")}
              </button>
              {selectedMember ? (
                <>
                  <button className="secondary-button" type="button" onClick={handleQuickRenew} disabled={busy}>
                    <CalendarClock size={16} />
                    {t(lang, "renewMembership")}
                  </button>
                  <button className="secondary-button" type="button" onClick={() => onShowQr(selectedMember)}>
                    <QrCode size={16} />
                    {t(lang, "printQr")}
                  </button>
                  <button className="danger-button" type="button" onClick={() => void onArchiveMember(selectedMember.id)}>
                    {t(lang, "archive")}
                  </button>
                </>
              ) : null}
            </div>
          </form>
        </Panel>

        <div className="members-side-column">
        <Panel title={lang === "ar" ? "عارض الباقة" : "Plan Viewer"}>
            <div className="member-plan-builder member-plan-builder-inline member-viewer-shell">
              <div className="plan-section-copy">
                <strong>{lang === "ar" ? "عارض الباقة" : "Plan Viewer"}</strong>
                <span>
                  {lang === "ar"
                    ? "هذه البطاقة تعرض شكل الاشتراك الحالي مع اسم العضو ورقمه."
                    : "This card previews the current membership card with the member name and ID."}
                </span>
            </div>

            <PlanCard
              lang={lang}
              plan={planDraft}
              selected
              active={planDraft.isActive}
              memberName={draft.fullName}
              memberId={draft.legacyId || draft.id}
            >
              <div className="plan-card-meta">
                <span>{planDraft.durationDays} {lang === "ar" ? "يوم" : "days"}</span>
                <span>{lang === "ar" ? "عرض فقط" : "View only"}</span>
              </div>
            </PlanCard>
          </div>
        </Panel>

        <Panel title={t(lang, "paymentDesk")}>
          {selectedMember ? (
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                void onRecordPayment({
                  memberId: selectedMember.id,
                  amount: paymentAmountValue,
                  method: paymentMethod,
                  note: paymentNote,
                });
              }}
            >
              <div className="member-inline-card">
                <strong>{selectedMember.fullName}</strong>
                <span>{selectedMember.phone}</span>
                <span>{formatMoney(paymentAmountValue, config.currency, lang)}</span>
              </div>
              <div className="payment-method-block">
                <span>Method</span>
                <div className="payment-method-group" role="group" aria-label="Payment method">
                  {paymentMethods.map((method) => (
                    <button
                      key={method.value}
                      className={`payment-method-button method-${method.value} ${paymentMethod === method.value ? "active" : ""}`}
                      type="button"
                      aria-pressed={paymentMethod === method.value}
                      onClick={() => setPaymentMethod(method.value)}
                    >
                      {lang === "ar" ? method.ar : method.en}
                    </button>
                  ))}
                </div>
              </div>
              <label className="span-2">
                <span>Note</span>
                <input value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} />
              </label>
              <button className="primary-button" type="submit" disabled={busy || paymentAmountValue <= 0}>
                {t(lang, "recordPayment")}
              </button>
            </form>
          ) : (
            <EmptyState text={t(lang, "noData")} />
          )}
        </Panel>
        </div>
      </section>

    </div>
  );
}

function PlansPanel({
  lang,
  plans,
  onSavePlan,
}: {
  lang: Lang;
  plans: Plan[];
  onSavePlan: (payload: Partial<Plan> & { name: string; durationDays: number; price: number }) => Promise<void>;
}) {
  const [draft, setDraft] = useState<PlanDraft>(() => createPlanDraft());

  const updateDraftSelection = (patch: Partial<Pick<PlanDraft, "tierKey" | "durationKey">>) => {
    setDraft((current) => {
      const tierKey = patch.tierKey ?? current.tierKey;
      const durationKey = patch.durationKey ?? current.durationKey;
      const duration = getPlanDuration(durationKey);
      return {
        ...current,
        ...patch,
        name: buildPlanName(tierKey, durationKey),
        durationDays: duration.durationDays,
        price: defaultPlanPrice(tierKey, durationKey),
      };
    });
  };

  const loadPlanIntoDraft = (plan: Plan) => {
    setDraft(createPlanDraft(plan));
  };

  return (
    <div className="dashboard-grid">
      <section className="split-grid plan-layout">
        <Panel title={t(lang, "plans")}>
          <div className="plan-section-copy">
            <strong>{lang === "ar" ? "الباقات الحالية" : "Current plan catalog"}</strong>
            <span>
              {lang === "ar"
                ? "اضغط على أي كارت لتعديل السعر أو الحالة أو الاسم."
                : "Click any card to edit its price, active state, or stored plan name."}
            </span>
          </div>
          {plans.length ? (
            <div className="plan-grid">
              {plans.map((plan) => (
                <PlanCard
                  key={plan.id}
                  lang={lang}
                  plan={createPlanDraft(plan)}
                  selected={draft.id === plan.id}
                  active={plan.isActive}
                  onClick={() => loadPlanIntoDraft(plan)}
                >
                  <div className="plan-card-meta">
                    <span>{plan.durationDays} {lang === "ar" ? "يوم" : "days"}</span>
                    <span>{plan.isActive ? (lang === "ar" ? "نشطة" : "Active") : (lang === "ar" ? "موقوفة" : "Inactive")}</span>
                  </div>
                </PlanCard>
              ))}
            </div>
          ) : (
            <EmptyState text={t(lang, "noData")} />
          )}
        </Panel>

        <Panel title={lang === "ar" ? "Plan Builder" : "Plan Builder"}>
          <div className="builder-stack">
            <div className="selector-block">
              <span className="section-label">{lang === "ar" ? "المدة" : "Duration"}</span>
              <div className="selector-grid">
                {planDurationOptions.map((duration) => (
                  <button
                    key={duration.key}
                    className={`selector-button ${draft.durationKey === duration.key ? "active" : ""}`}
                    type="button"
                    onClick={() => updateDraftSelection({ durationKey: duration.key })}
                  >
                    <strong>{lang === "ar" ? duration.shortAr : duration.shortEn}</strong>
                    <span>{lang === "ar" ? duration.labelAr : duration.labelEn}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="selector-block">
              <span className="section-label">{lang === "ar" ? "المستوى" : "Tier"}</span>
              <div className="selector-grid">
                {planTierOptions.map((tier) => (
                  <button
                    key={tier.key}
                    className={`selector-button selector-tier ${draft.tierKey === tier.key ? "active" : ""}`}
                    type="button"
                    onClick={() => updateDraftSelection({ tierKey: tier.key })}
                  >
                    <strong>{lang === "ar" ? tier.labelAr : tier.labelEn}</strong>
                    <span>{lang === "ar" ? tier.summaryAr : tier.summaryEn}</span>
                  </button>
                ))}
              </div>
            </div>

            <PlanCard lang={lang} plan={draft} selected active={draft.isActive}>
              <div className="plan-card-meta">
                <span>{draft.durationDays} {lang === "ar" ? "يوم" : "days"}</span>
                <span>{draft.id ? (lang === "ar" ? "تحديث باقة موجودة" : "Updating existing plan") : (lang === "ar" ? "باقة جديدة" : "New plan")}</span>
              </div>
            </PlanCard>

            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                void onSavePlan(draft);
              }}
            >
              <label>
                <span>{lang === "ar" ? "اسم الباقة" : "Plan name"}</span>
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </label>
              <label>
                <span>{lang === "ar" ? "السعر" : "Price"}</span>
                <input type="number" value={draft.price} onChange={(e) => setDraft({ ...draft, price: Number(e.target.value) || 0 })} />
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={draft.isActive}
                  onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
                />
                <span>{lang === "ar" ? "الباقة مفعلة" : "Plan is active"}</span>
              </label>
              <div className="action-row">
                <button className="primary-button" type="submit">{draft.id ? t(lang, "update") : t(lang, "create")}</button>
                <button className="secondary-button" type="button" onClick={() => setDraft(createPlanDraft())}>
                  {t(lang, "reset")}
                </button>
              </div>
            </form>
          </div>
        </Panel>
      </section>
    </div>
  );
}

function CheckinPanel({
  lang,
  summary,
  members,
  onCheckin,
}: {
  lang: Lang;
  summary: Summary | null;
  members: Member[];
  onCheckin: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const [manualQuery, setManualQuery] = useState("");
  const [scannerOn, setScannerOn] = useState(false);

  const matches = useMemo(() => {
    if (!manualQuery) return members.slice(0, 8);
    return members.filter((member) => {
      const haystack = `${member.fullName} ${member.phone} ${member.legacyId ?? ""}`.toLowerCase();
      return haystack.includes(manualQuery.toLowerCase());
    });
  }, [members, manualQuery]);

  return (
    <div className="dashboard-grid">
      <section className="split-grid">
        <Panel title={t(lang, "qrScanner")}>
          <p className="panel-copy">{t(lang, "scanReady")}</p>
          <div className="action-row">
            <button className="primary-button" type="button" onClick={() => setScannerOn((value) => !value)}>
              <Camera size={16} />
              {scannerOn ? "Stop camera" : "Start camera"}
            </button>
          </div>
          {scannerOn ? <QrScanner active={scannerOn} onRead={(token) => void onCheckin({ token })} /> : null}
        </Panel>

        <Panel title={t(lang, "manualCheckin")}>
          <p className="panel-copy">{t(lang, "qrHint")}</p>
          <input placeholder={t(lang, "searchMembers")} value={manualQuery} onChange={(e) => setManualQuery(e.target.value)} />
          <div className="list-stack compact">
            {matches.map((member) => (
              <button key={member.id} className="list-card button-card" type="button" onClick={() => void onCheckin({ memberId: member.id })}>
                <div>
                  <strong>{member.fullName}</strong>
                  <span>{member.phone}</span>
                </div>
                <span className={`status-pill ${member.status.toLowerCase()}`}>{statusLabel(lang, member.status)}</span>
              </button>
            ))}
          </div>
        </Panel>
      </section>

      <Panel title={t(lang, "checkinsToday")}>
        {summary?.recentCheckIns.length ? (
          <MiniTable
            rows={summary.recentCheckIns.map((checkIn) => ({
              heading: checkIn.memberName,
              subheading: `${formatDate(checkIn.checkedInAt, lang)} • ${checkIn.handledBy}`,
              badge: checkIn.source,
            }))}
          />
        ) : (
          <EmptyState text={t(lang, "noData")} />
        )}
      </Panel>
    </div>
  );
}

function ImportPanel({
  lang,
  onCommitImport,
  onExport,
}: {
  lang: Lang;
  onCommitImport: (previewToken: string) => Promise<ImportCommitResult | null>;
  onExport: (entity: "members" | "payments" | "checkins") => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [commitResult, setCommitResult] = useState<ImportCommitResult | null>(null);

  return (
    <div className="dashboard-grid">
      <Panel title={t(lang, "imports")}>
        <p className="panel-copy">{t(lang, "importHint")}</p>
        <div className="action-row">
          <input type="file" accept=".xlsx,.xls" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button
            className="primary-button"
            type="button"
            disabled={!file}
            onClick={async () => {
              if (!file) return;
              const form = new FormData();
              form.append("file", file);
              const result = await api<ImportPreview>("/api/import/members", { method: "POST", body: form });
              setPreview(result);
              setCommitResult(null);
            }}
          >
            {t(lang, "previewImport")}
          </button>
        </div>
        {preview ? (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Plan</th>
                    <th>Warnings</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={`${row.legacyId}-${row.fullName}`}>
                      <td>{row.legacyId}</td>
                      <td>{row.fullName}</td>
                      <td>{row.phone}</td>
                      <td>{row.planName}</td>
                      <td>{row.warnings.join(", ") || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="action-row">
              <button
                className="primary-button"
                type="button"
                onClick={async () => {
                  const result = await onCommitImport(preview.previewToken);
                  setCommitResult(result);
                }}
              >
                {t(lang, "commitImport")}
              </button>
            </div>
          </>
        ) : null}
        {commitResult ? (
          <div className="highlight-stack">
            <Highlight
              icon={<ArrowRightLeft size={18} />}
              title={`${commitResult.importedCount} imported`}
              text={`${commitResult.skippedCount} skipped`}
            />
          </div>
        ) : null}
      </Panel>

      <Panel title={t(lang, "imports")}>
        <div className="action-row">
          <button className="secondary-button" type="button" onClick={() => void onExport("members")}>
            <Download size={16} />
            {t(lang, "exportMembers")}
          </button>
          <button className="secondary-button" type="button" onClick={() => void onExport("payments")}>
            <Download size={16} />
            {t(lang, "exportPayments")}
          </button>
          <button className="secondary-button" type="button" onClick={() => void onExport("checkins")}>
            <Download size={16} />
            {t(lang, "exportCheckins")}
          </button>
        </div>
      </Panel>
    </div>
  );
}

function ReceiptModal({
  lang,
  config,
  receipt,
  onClose,
}: {
  lang: Lang;
  config: AppConfig;
  receipt: PaymentResult["payment"] | RenewalResult["renewal"];
  onClose: () => void;
}) {
  const isPayment = "receiptNumber" in receipt;

  return (
    <Modal onClose={onClose}>
      <div className="modal-card">
        <h2>{isPayment ? t(lang, "recordPayment") : t(lang, "renewMembership")}</h2>
        <div className="detail-stack">
          {"memberName" in receipt ? <DetailItem label="Member" value={receipt.memberName} /> : null}
          {"planName" in receipt ? <DetailItem label="Plan" value={receipt.planName} /> : null}
          {"amount" in receipt ? <DetailItem label="Amount" value={formatMoney(receipt.amount, config.currency, lang)} /> : null}
          {"method" in receipt ? <DetailItem label="Method" value={receipt.method} /> : null}
          {"recordedAt" in receipt ? <DetailItem label="Date" value={formatDate(receipt.recordedAt, lang)} /> : null}
          {"receiptNumber" in receipt ? <DetailItem label="Receipt" value={receipt.receiptNumber} /> : null}
          {"paymentReceiptNumber" in receipt && receipt.paymentReceiptNumber ? (
            <DetailItem label="Receipt" value={receipt.paymentReceiptNumber} />
          ) : null}
        </div>
        <div className="action-row">
          <button
            className="primary-button"
            type="button"
            onClick={() =>
              printDocument(
                "Receipt",
                `
                  <div class="print-card">
                    <h1>${config.gymNameEn || config.gymNameAr}</h1>
                    <h2>${isPayment ? "Payment receipt" : "Renewal receipt"}</h2>
                    <div class="grid">
                      <div class="metric"><strong>Amount</strong><div>${"amount" in receipt ? receipt.amount : ""}</div></div>
                      <div class="metric"><strong>Method</strong><div>${"method" in receipt ? receipt.method : ""}</div></div>
                    </div>
                    <p>${"memberName" in receipt ? receipt.memberName : ""}</p>
                    <p>${"receiptNumber" in receipt ? receipt.receiptNumber : "paymentReceiptNumber" in receipt ? receipt.paymentReceiptNumber : ""}</p>
                  </div>
                `,
              )
            }
          >
            Print
          </button>
          <button className="secondary-button" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

function QrModal({
  lang,
  config,
  member,
  onClose,
}: {
  lang: Lang;
  config: AppConfig;
  member: Member;
  onClose: () => void;
}) {
  const [qrSrc, setQrSrc] = useState("");
  const memberCardId = member.legacyId?.trim() || member.id.slice(0, 8).toUpperCase();

  useEffect(() => {
    let alive = true;
    void import("qrcode").then((module) => {
      void module.toDataURL(member.qrToken, { margin: 1, width: 280 }).then((result) => {
        if (alive) setQrSrc(result);
      });
    });
    return () => {
      alive = false;
    };
  }, [member]);

  return (
    <Modal onClose={onClose}>
      <div className="modal-card">
        <h2>{t(lang, "printQr")}</h2>
        <div className="qr-card">
          <h3>{config.gymNameEn || config.gymNameAr}</h3>
          <div className="qr-member-meta">
            <strong>{member.fullName}</strong>
            <span className="qr-member-id">{lang === "ar" ? `رقم العضو: ${memberCardId}` : `Member ID: ${memberCardId}`}</span>
          </div>
          <p>{member.planName || "Guest"}</p>
          {qrSrc ? <img src={qrSrc} alt={member.fullName} className="qr-image" /> : null}
          <code>{member.qrToken}</code>
        </div>
        <div className="action-row">
          <button
            className="primary-button"
            type="button"
            onClick={() =>
              printDocument(
                "QR Card",
                `
                <div class="print-card">
                  <h1>${config.gymNameEn || config.gymNameAr}</h1>
                  <h2>${member.fullName}</h2>
                  <p>${lang === "ar" ? "رقم العضو" : "Member ID"}: ${memberCardId}</p>
                  <p>${member.planName}</p>
                  <img src="${qrSrc}" alt="${member.fullName}" />
                  <p>${member.qrToken}</p>
                </div>
              `,
              )
            }
          >
            Print
          </button>
          <button className="secondary-button" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

function QrScanner({
  active,
  onRead,
}: {
  active: boolean;
  onRead: (token: string) => void;
}) {
  const rawId = useId();
  const regionId = rawId.replace(/:/g, "");
  const onReadEvent = useEffectEvent(onRead);

  useEffect(() => {
    if (!active) return;

    let mounted = true;
    let scanner: {
      render: (onSuccess: (decodedText: string) => void, onError: (message: string) => void) => void;
      clear: () => Promise<void>;
    } | null = null;

    void import("html5-qrcode").then(({ Html5QrcodeScanner }) => {
      if (!mounted) return;
      scanner = new Html5QrcodeScanner(
        regionId,
        { fps: 10, qrbox: { width: 220, height: 220 } },
        false,
      );
      scanner.render(
        (decodedText: string) => {
          onReadEvent(decodedText);
          void scanner?.clear().catch(() => {});
        },
        () => {},
      );
    });

    return () => {
      mounted = false;
      if (scanner) {
        void scanner.clear().catch(() => {});
      }
      const mountNode = document.getElementById(regionId);
      if (mountNode) mountNode.innerHTML = "";
    };
  }, [active, regionId]);

  return <div id={regionId} className="scanner-box" />;
}

function MetricCard({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <article className="metric-card">
      <div className="metric-icon">{icon}</div>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function Highlight({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <article className="highlight-card">
      <div className="metric-icon">{icon}</div>
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
    </article>
  );
}

function ThemeToggle({ theme, lang, onToggle }: { theme: ThemeMode; lang: Lang; onToggle: () => void }) {
  const isDark = theme === "dark";

  return (
    <button className="ghost-button theme-toggle" type="button" onClick={onToggle}>
      {isDark ? <SunMedium size={16} /> : <MoonStar size={16} />}
      {lang === "ar" ? (isDark ? "فاتح" : "داكن") : isDark ? "Light" : "Dark"}
    </button>
  );
}

function PlanCard({
  lang,
  plan,
  active = true,
  selected = false,
  onClick,
  memberName,
  memberId,
  children,
}: {
  lang: Lang;
  plan: Pick<PlanCatalogItem, "name" | "durationDays" | "price" | "tierKey" | "durationKey">;
  active?: boolean;
  selected?: boolean;
  onClick?: () => void;
  memberName?: string;
  memberId?: string;
  children?: ReactNode;
}) {
  const tier = getPlanTier(plan.tierKey);
  const duration = getPlanDuration(plan.durationKey);
  const title = lang === "ar" ? `${tier.labelAr} ${duration.labelAr}` : `${tier.labelEn} ${duration.labelEn}`;
  const summary = lang === "ar" ? tier.summaryAr : tier.summaryEn;
  const features = lang === "ar" ? tier.featuresAr : tier.featuresEn;
  const isDiamond = plan.tierKey === "diamond";
  const showMemberMeta = memberName !== undefined || memberId !== undefined;
  const resolvedMemberName = memberName?.trim() || (lang === "ar" ? "اسم العميل" : "Client name");
  const resolvedMemberId = memberId?.trim() || (lang === "ar" ? "غير محدد" : "Not assigned");

  const handlePointerMove = (event: ReactMouseEvent<HTMLElement>) => {
    const card = event.currentTarget;
    const rect = card.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const rotateY = ((x / rect.width) - 0.5) * 16;
    const rotateX = (0.5 - y / rect.height) * 14;

    card.style.setProperty("--pointer-x", `${x}px`);
    card.style.setProperty("--pointer-y", `${y}px`);
    card.style.setProperty("--rotate-x", `${rotateX.toFixed(2)}deg`);
    card.style.setProperty("--rotate-y", `${rotateY.toFixed(2)}deg`);
    card.style.setProperty("--glow-strength", "1");
  };

  const handlePointerLeave = (event: ReactMouseEvent<HTMLElement>) => {
    const card = event.currentTarget;
    card.style.setProperty("--pointer-x", "50%");
    card.style.setProperty("--pointer-y", "50%");
    card.style.setProperty("--rotate-x", "0deg");
    card.style.setProperty("--rotate-y", "0deg");
    card.style.setProperty("--glow-strength", "0");
  };

  return (
    <article
      className={`plan-card tier-${plan.tierKey} ${selected ? "selected" : ""} ${active ? "" : "inactive"} ${onClick ? "interactive" : ""}`}
      onClick={onClick}
      onMouseMove={handlePointerMove}
      onMouseLeave={handlePointerLeave}
    >
      <div className="plan-card-shine" aria-hidden="true" />
      {isDiamond ? (
        <div className="plan-card-sparkles" aria-hidden="true">
          <span className="sparkle sparkle-a" />
          <span className="sparkle sparkle-b" />
          <span className="sparkle sparkle-c" />
        </div>
      ) : null}
      {showMemberMeta ? (
        <div className="plan-member-meta">
          <span className="plan-member-label">{lang === "ar" ? "بطاقة العميل" : "Client card"}</span>
          <strong>{resolvedMemberName}</strong>
          <span className="plan-member-id">{lang === "ar" ? `رقم العضو: ${resolvedMemberId}` : `Member ID: ${resolvedMemberId}`}</span>
        </div>
      ) : null}
      <div className="plan-card-top">
        <span className="plan-tier-badge">{lang === "ar" ? tier.labelAr : tier.labelEn}</span>
        <span className="plan-duration-badge">{lang === "ar" ? duration.labelAr : duration.labelEn}</span>
      </div>
      <div className="plan-card-copy">
        <h3>{title}</h3>
        <p>{summary}</p>
      </div>
      <div className="plan-benefits">
        {features.map((feature) => (
          <span className="plan-benefit" key={`${title}-${feature}`}>
            {feature}
          </span>
        ))}
      </div>
      <div className="plan-card-bottom">
        <strong>{formatMoney(plan.price, "EGP", lang)}</strong>
        <span>{plan.name}</span>
      </div>
      {children ? <div className="plan-card-controls">{children}</div> : null}
    </article>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function MiniTable({ rows }: { rows: Array<{ heading: string; subheading: string; badge: string }> }) {
  return (
    <div className="list-stack">
      {rows.map((row, index) => (
        <div className="list-card" key={`${row.heading}-${index}`}>
          <div>
            <strong>{row.heading}</strong>
            <span>{row.subheading}</span>
          </div>
          <span className="mini-badge">{row.badge}</span>
        </div>
      ))}
    </div>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-state">{text}</div>;
}

function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-shell" onClick={(event) => event.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
