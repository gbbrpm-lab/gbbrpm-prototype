import type {
  DatasetPayload,
  EvaluationResponse,
  ScenarioSnapshot,
  Selection,
} from "./types";

export interface FileInputLike {
  files: ArrayLike<File> | null;
  value: string;
}

export function handleFileInputChange(
  input: FileInputLike,
  onImport: (file: File) => void | Promise<void>,
): void {
  const file = input.files?.[0];
  input.value = "";
  if (file) {
    void onImport(file);
  }
}

export interface ImportWorkflowDeps {
  validateDataset: (payload: DatasetPayload) => Promise<unknown>;
  runEvaluation: (
    payload: DatasetPayload,
    captureBaseline?: boolean,
    animate?: boolean,
  ) => Promise<EvaluationResponse | null>;
  cancelWalkthrough: () => void;
  setDataset: (dataset: DatasetPayload | null) => void;
  setPristine: (dataset: DatasetPayload | null) => void;
  setEvaluation: (evaluation: EvaluationResponse | null) => void;
  setBaseline: (baseline: ScenarioSnapshot | null) => void;
  setSelection: (selection: Selection) => void;
  setDirty: (dirty: boolean) => void;
  setActiveView: (view: "network" | "comparison") => void;
  setStatus: (status: string) => void;
}

export async function runImportDataset(
  file: Pick<File, "name" | "text">,
  deps: ImportWorkflowDeps,
): Promise<boolean> {
  try {
    const parsed = JSON.parse(await file.text()) as DatasetPayload;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Imported JSON must be a dataset object");
    }
    const payload: DatasetPayload = {
      ...parsed,
      mode: "imported" as const,
      source_note: parsed.source_note || `Imported from ${file.name}`,
    };
    await deps.validateDataset(payload);
    deps.cancelWalkthrough();
    deps.setDataset(payload);
    deps.setPristine(structuredClone(payload));
    deps.setEvaluation(null);
    deps.setBaseline(null);
    deps.setSelection(null);
    deps.setDirty(false);
    deps.setStatus(`Validated ${file.name}`);
    deps.setActiveView("network");
    await deps.runEvaluation(payload, true);
    return true;
  } catch (error) {
    deps.cancelWalkthrough();
    deps.setDataset(null);
    deps.setPristine(null);
    deps.setEvaluation(null);
    deps.setBaseline(null);
    deps.setSelection(null);
    deps.setDirty(false);
    deps.setActiveView("network");
    deps.setStatus(error instanceof Error ? error.message : "Import failed");
    return false;
  }
}
