import type {
  AdminOverview,
  AuditRun,
  AuditSchedule,
  BillingCheckoutResponse,
  PlanId,
  SubscriptionSummary,
  User,
  Website,
} from "@/types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
  "http://localhost:5000/api/v1";

export class ApiClientError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessTokenMemory: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessTokenMemory = token;
}

async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        accessTokenMemory = null;
        return null;
      }
      const data = (await res.json()) as { accessToken?: string };
      accessTokenMemory = data.accessToken ?? null;
      return accessTokenMemory;
    } catch {
      accessTokenMemory = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

interface RequestOptions extends RequestInit {
  skipAuthRefresh?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { skipAuthRefresh = false, headers, ...rest } = options;

  const makeHeaders = (token: string | null): HeadersInit => ({
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(headers ?? {}),
  });

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      credentials: "include",
      headers: makeHeaders(accessTokenMemory),
    });
  } catch {
    throw new ApiClientError(
      "Cannot reach the FlowPilot API server. Make sure the backend is running.",
      0,
      "NETWORK_ERROR"
    );
  }

  // Attempt single transparent token rotation on 401
  if (res.status === 401 && !skipAuthRefresh) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      res = await fetch(`${API_BASE}${path}`, {
        ...rest,
        credentials: "include",
        headers: makeHeaders(refreshed),
      });
    }
  }

  const contentType = res.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const body = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const message =
      (body && typeof body === "object" && "message" in body && typeof body.message === "string"
        ? body.message
        : null) ||
      `Request failed with status ${res.status}`;
    const code =
      body && typeof body === "object" && "code" in body && typeof body.code === "string"
        ? body.code
        : undefined;
    const details =
      body && typeof body === "object" && "details" in body ? body.details : undefined;
    throw new ApiClientError(message, res.status, code, details);
  }

  return body as T;
}

export const api = {
  auth: {
    signup: async (payload: { name: string; email: string; password: string }) => {
      return request<{ user: User; message?: string }>("/auth/signup", {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuthRefresh: true,
      });
    },
    login: async (payload: { email: string; password: string }) => {
      const data = await request<{ user: User; accessToken: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuthRefresh: true,
      });
      setAccessToken(data.accessToken);
      return data;
    },
    logout: async () => {
      try {
        await request<{ message: string }>("/auth/logout", {
          method: "POST",
          skipAuthRefresh: true,
        });
      } finally {
        setAccessToken(null);
      }
    },
    me: async () => {
      // Ensure we try refreshing if page reloaded (memory token is empty)
      if (!accessTokenMemory) {
        await tryRefreshAccessToken();
      }
      return request<{ user: User }>("/auth/me", { method: "GET" });
    },
    forgotPassword: (email: string) =>
      request<{ message: string; devResetUrl?: string; devResetToken?: string }>(
        "/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify({ email }),
          skipAuthRefresh: true,
        }
      ),
    resetPassword: (payload: { token: string; newPassword: string }) =>
      request<{ message: string }>("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuthRefresh: true,
      }),
  },

  websites: {
    list: () => request<{ websites: Website[] }>("/websites", { method: "GET" }),
    get: (id: string) =>
      request<{ website: Website; runs: AuditRun[] }>(`/websites/${id}`, {
        method: "GET",
      }),
    create: (payload: { name: string; url: string; schedule: AuditSchedule }) =>
      request<{ website: Website }>("/websites", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (
      id: string,
      payload: Partial<{ name: string; schedule: AuditSchedule; isActive: boolean }>
    ) =>
      request<{ website: Website }>(`/websites/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    remove: (id: string) =>
      request<{ message: string }>(`/websites/${id}`, { method: "DELETE" }),
    triggerAudit: (id: string) =>
      request<{ run: AuditRun; message: string }>(`/websites/${id}/audit`, {
        method: "POST",
      }),
  },

  billing: {
    summary: () =>
      request<SubscriptionSummary>("/billing/subscription", { method: "GET" }),
    createCheckout: (plan: PlanId) =>
      request<BillingCheckoutResponse>("/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ plan }),
      }),
    verifyPayment: (payload: {
      plan: PlanId;
      mode: "razorpay" | "mock";
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
      mockPaymentToken?: string;
      simulateFailure?: boolean;
    }) =>
      request<{ message: string; subscription: SubscriptionSummary }>(
        "/billing/verify",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      ),
    cancelSubscription: () =>
      request<{ message: string; subscription: SubscriptionSummary }>(
        "/billing/cancel",
        { method: "POST" }
      ),
  },

  admin: {
    overview: () => request<AdminOverview>("/admin/users", { method: "GET" }),
    setUserDisabled: (userId: string, isDisabled: boolean) =>
      request<{ user: User; message: string }>(`/admin/users/${userId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isDisabled }),
      }),
  },
};
