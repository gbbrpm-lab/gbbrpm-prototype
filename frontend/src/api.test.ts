import { afterEach, describe, expect, it, vi } from "vitest";

import { api, formatApiError, formatApiErrorDetail } from "./api";
import type { DatasetPayload } from "./types";

const samplePayload: DatasetPayload = {
  id: "test-net",
  name: "Test Net",
  mode: "imported",
  description: "",
  source_note: "",
  nodes: [
    { id: "A", B: 0.5, outlet: false },
    { id: "B", B: 0.0, outlet: true },
  ],
  edges: [{ source: "A", target: "B", S: 0.5, tau: 1.0 }],
};

describe("API error formatting", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("formats FastAPI Pydantic 422 detail arrays cleanly without [object Object]", () => {
    const dualErrorBody = {
      detail: [
        {
          type: "value_error",
          loc: ["body", "edges", 0],
          msg: "Value error, Ambiguous edge susceptibility input: provide either explicit S or primitive L and C, not both",
        },
      ],
    };

    const message = formatApiError(dualErrorBody, 422);
    expect(message).toBe(
      "edges.0: Ambiguous edge susceptibility input: provide either explicit S or primitive L and C, not both",
    );
    expect(message).not.toContain("[object Object]");
  });

  it("formats multiple Pydantic 422 errors including non-finite and out-of-range fields", () => {
    const multiErrorBody = {
      detail: [
        {
          type: "finite_number",
          loc: ["body", "nodes", 0, "B"],
          msg: "Input should be a finite number",
        },
        {
          type: "less_than_equal",
          loc: ["body", "edges", 1, "S"],
          msg: "Input should be less than or equal to 1",
        },
      ],
    };

    const message = formatApiError(multiErrorBody, 422);
    expect(message).toBe(
      "nodes.0.B: Input should be a finite number; edges.1.S: Input should be less than or equal to 1",
    );
    expect(message).not.toContain("[object Object]");
  });

  it("preserves plain string error details from service-layer ValueErrors", () => {
    const message = formatApiError(
      { detail: "GBBRPM v1 requires a directed acyclic graph" },
      422,
    );
    expect(message).toBe("GBBRPM v1 requires a directed acyclic graph");
  });

  it("serializes arbitrary object details without [object Object]", () => {
    expect(formatApiErrorDetail({ message: "Custom object message" })).toBe(
      "Custom object message",
    );
    const fallbackObj = formatApiError({ detail: { code: "E422", field: "B" } }, 422);
    expect(fallbackObj).toBe('{"code":"E422","field":"B"}');
    expect(fallbackObj).not.toContain("[object Object]");
  });

  it("falls back to HTTP status when body or detail is absent or empty", () => {
    expect(formatApiError(null, 422)).toBe("Request failed with 422");
    expect(formatApiError({ detail: [] }, 422)).toBe("Request failed with 422");
    expect(formatApiError({ detail: {} }, 500)).toBe("Request failed with 500");
  });

  it("throws formatted validation messages from api.validateDataset on HTTP 422", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
        json: async () => ({
          detail: [
            {
              type: "finite_number",
              loc: ["body", "edges", 0, "S"],
              msg: "Input should be a finite number",
            },
          ],
        }),
      }),
    );

    await expect(api.validateDataset(samplePayload)).rejects.toThrow(
      "edges.0.S: Input should be a finite number",
    );
  });
});
