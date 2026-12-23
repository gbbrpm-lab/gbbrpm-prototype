import type {
  DatasetPayload,
  DatasetSummary,
  EvaluationResponse,
} from "./types";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000/api";

interface ValidationIssue {
  loc?: unknown[];
  msg?: unknown;
  type?: unknown;
}

function formatValidationLocation(loc: unknown[]): string {
  const segments = loc.length > 0 && loc[0] === "body" ? loc.slice(1) : loc;
  return segments
    .filter((segment) => segment !== null && segment !== undefined && segment !== "")
    .map((segment) => String(segment))
    .join(".");
}

function formatValidationIssue(item: unknown): string {
  if (typeof item === "string") {
    return item.trim();
  }
  if (item && typeof item === "object") {
    const issue = item as ValidationIssue;
    if (typeof issue.msg === "string" && issue.msg.trim().length > 0) {
      const cleanMessage = issue.msg.trim().replace(/^Value error,\s*/i, "");
      const location = Array.isArray(issue.loc)
        ? formatValidationLocation(issue.loc)
        : "";
      return location ? `${location}: ${cleanMessage}` : cleanMessage;
    }
    try {
      return JSON.stringify(item);
    } catch {
      return "Invalid input";
    }
  }
  return item == null ? "" : String(item);
}

export function formatApiErrorDetail(detail: unknown): string | null {
  if (typeof detail === "string") {
    const trimmed = detail.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(detail)) {
    const parts = detail
      .map(formatValidationIssue)
      .filter((part) => part.length > 0);
    return parts.length > 0 ? parts.join("; ") : null;
  }
  if (detail && typeof detail === "object") {
    const record = detail as Record<string, unknown>;
    if (typeof record.msg === "string" && record.msg.trim().length > 0) {
      return record.msg.trim();
    }
    if (typeof record.message === "string" && record.message.trim().length > 0) {
      return record.message.trim();
    }
    try {
      const serialized = JSON.stringify(detail);
      return serialized && serialized !== "{}" ? serialized : null;
    } catch {
      return null;
    }
  }
  if (detail !== null && detail !== undefined) {
    return String(detail);
  }
  return null;
}

export function formatApiError(body: unknown, status: number): string {
  const detail =
    body && typeof body === "object" && "detail" in body
      ? formatApiErrorDetail((body as { detail?: unknown }).detail)
      : null;
  return detail ?? `Request failed with ${status}`;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(formatApiError(body, response.status));
  }
  return response.json() as Promise<T>;
}

export const api = {
  listDatasets: () => request<DatasetSummary[]>("/datasets"),
  getDataset: (id: string) => request<DatasetPayload>(`/datasets/${id}`),
  validateDataset: (dataset: DatasetPayload) =>
    request("/datasets/validate", {
      method: "POST",
      body: JSON.stringify(dataset),
    }),
  evaluate: (dataset: DatasetPayload) =>
    request<EvaluationResponse>("/evaluate", {
      method: "POST",
      body: JSON.stringify(dataset),
    }),
};
