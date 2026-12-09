import * as Crypto from "expo-crypto";\nimport { sessionStore, type EmployeeCredentials } from "./session";

const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/+$/, "");

export type UserRole = "owner" | "manager" | "supervisor";
export interface AuthSession {
  ok: true;
  token: string;
  role: UserRole;
  cid: string;
  company: string;
  name: string;
  email: string;
  hasBackup: boolean;
}
export interface StaffCompanyChoice { c: string; name: string }\nexport interface EmployeeSchedule { ok: true; name: string; shifts: Array<{ d: string; i: string; o: string; m?: number; w?: string[] }>; off: string[]; leave: boolean; upd?: string; fixes?: Array<{ d: string; i: string; o: string }> }\nexport interface EmployeePayslipList { ok: true; list: unknown[] }
export interface StaffEntry {
  ok: true;
  c: string;
  company: string;
  hasPin: boolean;
}
export interface ManagerData {
  ok: true;
  same?: boolean;
  rev: number;
  role: UserRole;
  fixes: Array<{ id: string; k: string; name: string; d: string; i: string; o: string; note: string; at: string }>;
  company?: string;
  has?: boolean;
  staff?: Record<string, unknown>;
  weeks?: Record<string, unknown>;
  branches?: Record<string, unknown>;
  settings?: Record<string, unknown>;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly payload?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function messageFor(code?: string): string {
  const messages: Record<string, string> = {
    wrong: "بيانات تسجيل الدخول غير صحيحة.",
    wrongpassword: "انتهت صلاحية الجلسة. سجّل الدخول مرة أخرى.",
    locked: "تم إيقاف المحاولة مؤقتاً بسبب محاولات كثيرة.",
    notfound: "لم يتم العثور على الحساب أو الموظف.",
    stale: "البيانات اتغيرت على جهاز آخر. حدّث البيانات وحاول مرة أخرى.",
    notallowed: "ليس لديك صلاحية لتنفيذ هذا الإجراء.",
    emailtaken: "البريد الإلكتروني مستخدم بالفعل.",
    phonetaken: "رقم الهاتف مستخدم بالفعل.",
  };
  return (code && messages[code]) || "حصلت مشكلة أثناء الاتصال. حاول مرة أخرى.";
}

export class MyShiftsApi {
  constructor(private readonly baseUrl = API_BASE_URL) {
    if (!baseUrl) {
      throw new Error("Set EXPO_PUBLIC_API_BASE_URL to the deployed MyShifts API URL.");
    }
  }

  private async request<T>(
    path: string,
    options: { method?: string; body?: unknown; auth?: boolean; bearerToken?: string } = {},
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (options.auth !== false) {
      const token = await sessionStore.read();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    if (options.bearerToken) headers.Authorization = `Bearer ${options.bearerToken}`;

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/${path.replace(/^\/+/, "")}`, {
        method: options.method || "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      throw new ApiError("تعذر الاتصال بالإنترنت. تحقق من الاتصال وحاول مجدداً.", 0, "network");
    }

    const contentType = response.headers.get("content-type") || "";
    const payload: unknown = contentType.includes("application/json")
      ? await response.json().catch(() => ({}))
      : await response.text().catch(() => "");

    if (!response.ok) {
      const code =
        payload && typeof payload === "object" && "error" in payload
          ? String((payload as { error: unknown }).error)
          : undefined;
      if (response.status === 401 && options.auth !== false) {
        await sessionStore.clear();
      }
      throw new ApiError(messageFor(code), response.status, code, payload);
    }
    return payload as T;
  }

  async login(id: string, password: string): Promise<AuthSession> {
    const result = await this.request<AuthSession>("auth/login", {
      method: "POST",
      body: { id: id.trim(), password },
      auth: false,
    });
    await sessionStore.write(result.token);
    return result;
  }

  async signup(input: {
    company: string;
    name: string;
    email: string;
    phone?: string;
    password: string;
    legacy?: string;
  }): Promise<AuthSession> {
    const result = await this.request<AuthSession>("auth/signup", {
      method: "POST",
      body: input,
      auth: false,
    });
    await sessionStore.write(result.token);
    return result;
  }

  async logout(): Promise<void> {
    try {
      await this.request<{ ok: true }>("auth/logout", { method: "POST" });
    } finally {
      await sessionStore.clear();
    }
  }

  getManagerData(revision?: number): Promise<ManagerData> {
    const query = revision === undefined ? "" : `?rev=${encodeURIComponent(String(revision))}`;
    return this.request<ManagerData>(`data${query}`);
  }

  getTeam(): Promise<{ ok: true; company: string; myRole: UserRole; members: Array<Record<string, unknown>> }> {
    return this.request("team");
  }

  getStatus(): Promise<{ ok: true; pending: number; pendingSince: number | null; status: Record<string, unknown> }> {
    return this.request("status");
  }

  sendPendingNotifications(): Promise<{ ok: true; people: number; sent: number }> {
    return this.request("notify-now", { method: "POST", body: {} });
  }

  enterAsEmployee(phone: string, companyId?: string): Promise<StaffEntry | { ok: true; choose: StaffCompanyChoice[] }> {
    return this.request("enter", {
      method: "POST",
      body: { phone, ...(companyId ? { c: companyId } : {}) },
      auth: false,
    });
  }

  getEmployeeSchedule(phone: string, companyId: string, employeeToken: string): Promise<Record<string, unknown>> {
    return this.request(
      `schedule?phone=${encodeURIComponent(phone)}&c=${encodeURIComponent(companyId)}`,
      { auth: false, bearerToken: employeeToken },
    ).then((data) => data);
  }

  getEmployeePayslips(phone: string, companyId: string, employeeToken: string): Promise<{ ok: true; list: unknown[] }> {
    return this.request(`payslips?phone=${encodeURIComponent(phone)}&c=${encodeURIComponent(companyId)}`, { auth: false, bearerToken: employeeToken });
  }
}

export const api = API_BASE_URL ? new MyShiftsApi(API_BASE_URL) : null;
