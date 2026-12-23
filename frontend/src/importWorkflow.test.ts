import { describe, expect, it, vi } from "vitest";

import { formatApiError } from "./api";
import { handleFileInputChange, runImportDataset } from "./importWorkflow";
import type {
  DatasetPayload,
  EvaluationResponse,
  ScenarioSnapshot,
  Selection,
} from "./types";

function makeValidPayload(): DatasetPayload {
  return {
    id: "diamond",
    name: "4-Node Diamond DAG",
    mode: "imported",
    description: "Valid test DAG",
    source_note: "Imported fixture",
    nodes: [
      { id: "S0", B: 0.7, outlet: false },
      { id: "T", B: 0.0, outlet: true },
    ],
    edges: [{ source: "S0", target: "T", S: 0.5, tau: 1.0 }],
  };
}

function makeEvaluation(): EvaluationResponse {
  return {
    dataset_id: "diamond",
    mode: "imported",
    provenance: "Imported fixture",
    risks: [
      { id: "S0", risk: 0.7, rank: 1, local_disturbance: 0.7, outlet: false },
      { id: "T", risk: 0.35, rank: 2, local_disturbance: 0.0, outlet: true },
    ],
    contributions: [
      { source: "S0", target: "T", R_source: 0.7, S: 0.5, tau: 1.0, Q: 0.35 },
    ],
    summary: {
      highest_risk_node: "S0",
      highest_risk: 0.7,
      outlet_risks: { T: 0.35 },
      node_count: 2,
      edge_count: 1,
    },
    metadata: {},
  };
}

describe("import workflow state clearing and file input reset", () => {
  it("resets file input value to empty string on change so re-importing the same filename retriggers", () => {
    const file = new File(["{}"], "network.json", { type: "application/json" });
    const input = {
      files: [file],
      value: "C:\\fakepath\\network.json",
    };
    const onImport = vi.fn();

    handleFileInputChange(input, onImport);

    expect(input.value).toBe("");
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(onImport).toHaveBeenCalledWith(file);

    // Simulating a second selection of the exact same filename after fixing the file
    input.value = "C:\\fakepath\\network.json";
    handleFileInputChange(input, onImport);

    expect(input.value).toBe("");
    expect(onImport).toHaveBeenCalledTimes(2);
  });

  it("still resets file input value when no file is chosen", () => {
    const input = { files: [], value: "C:\\fakepath\\old.json" };
    const onImport = vi.fn();

    handleFileInputChange(input, onImport);

    expect(input.value).toBe("");
    expect(onImport).not.toHaveBeenCalled();
  });

  it("clears dataset, evaluation, baseline, selection, and dirty state after a rejected 422 import", async () => {
    const validDataset = makeValidPayload();
    const priorEvaluation = makeEvaluation();
    const state: {
      dataset: DatasetPayload | null;
      pristine: DatasetPayload | null;
      evaluation: EvaluationResponse | null;
      baseline: ScenarioSnapshot | null;
      selection: Selection;
      dirty: boolean;
      activeView: "network" | "comparison";
      status: string;
    } = {
      dataset: validDataset,
      pristine: validDataset,
      evaluation: priorEvaluation,
      baseline: {
        label: "Initial evaluated scenario",
        dataset: validDataset,
        evaluation: priorEvaluation,
      },
      selection: { type: "node", id: "T" },
      dirty: true,
      activeView: "comparison",
      status: "Evaluation complete · 2 ranked nodes",
    };

    const cancelWalkthrough = vi.fn();
    const runEvaluation = vi.fn();

    const rejectedDetail = formatApiError(
      {
        detail: [
          {
            type: "value_error",
            loc: ["body", "edges", 0],
            msg: "Value error, Ambiguous edge susceptibility input: provide either explicit S or primitive L and C, not both",
          },
        ],
      },
      422,
    );

    const badFile = {
      name: "invalid_dual_slc.json",
      text: async () =>
        JSON.stringify({
          id: "bad",
          name: "Bad Dual",
          mode: "imported",
          nodes: [
            { id: "A", B: 0.5, outlet: false },
            { id: "B", B: 0.0, outlet: true },
          ],
          edges: [{ source: "A", target: "B", S: 0.5, L: 10, C: 20, tau: 1 }],
        }),
    };

    const ok = await runImportDataset(badFile, {
      validateDataset: async () => {
        throw new Error(rejectedDetail);
      },
      runEvaluation,
      cancelWalkthrough,
      setDataset: (v) => { state.dataset = v; },
      setPristine: (v) => { state.pristine = v; },
      setEvaluation: (v) => { state.evaluation = v; },
      setBaseline: (v) => { state.baseline = v; },
      setSelection: (v) => { state.selection = v; },
      setDirty: (v) => { state.dirty = v; },
      setActiveView: (v) => { state.activeView = v; },
      setStatus: (v) => { state.status = v; },
    });

    expect(ok).toBe(false);
    expect(cancelWalkthrough).toHaveBeenCalledTimes(1);
    expect(runEvaluation).not.toHaveBeenCalled();
    expect(state.dataset).toBeNull();
    expect(state.pristine).toBeNull();
    expect(state.evaluation).toBeNull();
    expect(state.baseline).toBeNull();
    expect(state.selection).toBeNull();
    expect(state.dirty).toBe(false);
    expect(state.activeView).toBe("network");
    expect(state.status).toBe(
      "edges.0: Ambiguous edge susceptibility input: provide either explicit S or primitive L and C, not both",
    );
    expect(state.status).not.toContain("[object Object]");
  });

  it("also clears stale right-panel state on malformed JSON (e.g. bare NaN)", async () => {
    const validDataset = makeValidPayload();
    const priorEvaluation = makeEvaluation();
    let evaluation: EvaluationResponse | null = priorEvaluation;
    let baseline: ScenarioSnapshot | null = {
      label: "Baseline",
      dataset: validDataset,
      evaluation: priorEvaluation,
    };
    let selection: Selection = { type: "node", id: "S0" };
    let status = "";

    const badJsonFile = {
      name: "invalid_nan_bare.json",
      text: async () => '{"id":"bad","nodes":[{"id":"A","B":NaN}]}',
    };

    const ok = await runImportDataset(badJsonFile, {
      validateDataset: vi.fn(),
      runEvaluation: vi.fn(),
      cancelWalkthrough: vi.fn(),
      setDataset: vi.fn(),
      setPristine: vi.fn(),
      setEvaluation: (v) => { evaluation = v; },
      setBaseline: (v) => { baseline = v; },
      setSelection: (v) => { selection = v; },
      setDirty: vi.fn(),
      setActiveView: vi.fn(),
      setStatus: (v) => { status = v; },
    });

    expect(ok).toBe(false);
    expect(evaluation).toBeNull();
    expect(baseline).toBeNull();
    expect(selection).toBeNull();
    expect(status.length).toBeGreaterThan(0);
    expect(status).not.toContain("[object Object]");
  });
});
