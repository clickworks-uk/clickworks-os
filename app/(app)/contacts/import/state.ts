import type { Analysis } from "@/lib/import";

/*
  The import form's state machine, kept out of the actions file because a
  "use server" module may only export async functions — a constant
  exported from one becomes a server reference rather than the value.
*/
export type ImportState =
  | { step: "paste"; error?: string }
  | { step: "preview"; text: string; analysis: Analysis; error?: string }
  | { step: "done"; created: number; updated: number; skipped: number; failed: number };

export const initialImportState: ImportState = { step: "paste" };
