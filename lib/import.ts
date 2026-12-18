import { and, eq, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { activities, contacts } from "@/lib/db/schema";
import type { stageEnum } from "@/lib/db/schema";

/*
  Importing a client's existing contacts.

  The rule that shapes this file: an import is not a pile of new leads.

  A business arriving with four hundred customers in a spreadsheet must not
  have four hundred follow-up messages drafted at them, so nothing here
  goes near `createLead` or the automation engine. Rows are written
  straight to `contacts`, and `lastContactedAt` is set to the import time
  so the cold-lead sweep does not pounce on people the business has been
  talking to for years.

  Everything else follows from not trusting the file. A row that cannot be
  read is reported, never dropped quietly; a contact that already exists is
  updated rather than duplicated; and nothing is written until a person has
  seen what it will do.
*/

type Stage = (typeof stageEnum.enumValues)[number];

const STAGES: Stage[] = ["new", "contacted", "booked", "quoted", "won", "lost"];

/** What the importer can fill in. Anything else in the file is ignored. */
export type Field = "name" | "email" | "phone" | "stage" | "value" | "notes" | "source";

export type Mapping = Partial<Record<Field, number>>;

export type RowOutcome =
  | { line: number; action: "create"; name: string; detail: string }
  | { line: number; action: "update"; name: string; detail: string }
  | { line: number; action: "skip"; name: string; detail: string }
  | { line: number; action: "error"; name: string; detail: string };

export type Analysis = {
  headers: string[];
  mapping: Mapping;
  outcomes: RowOutcome[];
  counts: { create: number; update: number; skip: number; error: number };
};

/**
 * A CSV parser, rather than `split(",")`.
 *
 * Real exports have commas inside quoted fields, quotes escaped by
 * doubling, and line endings from whichever machine made them. Splitting
 * on commas turns one address into three columns and silently shifts every
 * field after it.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  // Strip a BOM: Excel writes one and it otherwise becomes part of the
  // first header, so "name" never matches.
  const input = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < input.length; i++) {
    const char = input[i];

    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      // Treat CRLF as one break rather than two.
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }

  // Drop rows that are entirely empty, which trailing newlines leave behind.
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

/** Guesses which column is which from the header row. */
export function detectMapping(headers: string[]): Mapping {
  const mapping: Mapping = {};
  const seen = new Set<Field>();

  const patterns: [Field, RegExp][] = [
    ["name", /^(full ?name|name|customer|client|contact)$/i],
    ["email", /^(e-?mail|email ?address)$/i],
    ["phone", /^(phone|mobile|telephone|tel|number|phone ?number)$/i],
    ["stage", /^(stage|status|pipeline)$/i],
    ["value", /^(value|amount|job ?value|quote|price|total)$/i],
    ["notes", /^(notes?|comments?|details?|description)$/i],
    ["source", /^(source|origin|how ?they ?found ?us|lead ?source)$/i],
  ];

  headers.forEach((header, index) => {
    const clean = header.trim();
    for (const [field, pattern] of patterns) {
      if (!seen.has(field) && pattern.test(clean)) {
        mapping[field] = index;
        seen.add(field);
        return;
      }
    }
  });

  return mapping;
}

function cell(row: string[], index: number | undefined): string {
  if (index === undefined) return "";
  return (row[index] ?? "").trim();
}

/** "£1,250.50" and "1250.5" both become 125050 pence. */
function toPence(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[£$€,\s]/g, "");
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.round(amount * 100);
}

function toStage(raw: string): Stage | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase().replace(/\s+/g, "_");
  return (STAGES as string[]).includes(clean) ? (clean as Stage) : null;
}

type Parsed = {
  line: number;
  name: string;
  email: string | null;
  phone: string | null;
  stage: Stage;
  valuePence: number | null;
  notes: string | null;
  source: string;
};

function readRow(row: string[], mapping: Mapping, line: number): Parsed | string {
  const name = cell(row, mapping.name);
  if (!name) return "No name in that row.";

  const email = cell(row, mapping.email).toLowerCase() || null;
  const phone = cell(row, mapping.phone) || null;
  if (!email && !phone) return `${name} has neither an email address nor a phone number.`;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return `${name}'s email address does not look like one.`;
  }

  const rawStage = cell(row, mapping.stage);
  const stage = toStage(rawStage);
  if (rawStage && !stage) {
    return `${name} has a stage this system does not have: "${rawStage}".`;
  }

  const rawValue = cell(row, mapping.value);
  const valuePence = toPence(rawValue);
  if (rawValue && valuePence === null) {
    return `${name} has a value that is not a number: "${rawValue}".`;
  }

  return {
    line,
    name,
    email,
    phone,
    // An imported contact is an existing customer, not a fresh enquiry.
    stage: stage ?? "contacted",
    valuePence,
    notes: cell(row, mapping.notes) || null,
    source: cell(row, mapping.source) || "Imported",
  };
}

/** Finds an existing contact by email, then by phone. */
async function existing(tenantId: string, parsed: Parsed) {
  const clauses = [];
  if (parsed.email) clauses.push(eq(contacts.email, parsed.email));
  if (parsed.phone) clauses.push(eq(contacts.phone, parsed.phone));
  if (clauses.length === 0) return null;

  const [row] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.tenantId, tenantId), or(...clauses)))
    .limit(1);
  return row ?? null;
}

/**
 * Works out what the file would do, without doing any of it.
 *
 * Nothing is written here. The same reading and matching runs again on
 * commit, so what the preview says is what happens.
 */
export async function analyse(
  tenantId: string,
  text: string,
  override?: Mapping,
): Promise<Analysis> {
  const rows = parseCsv(text);
  if (rows.length === 0) {
    return {
      headers: [],
      mapping: {},
      outcomes: [],
      counts: { create: 0, update: 0, skip: 0, error: 0 },
    };
  }

  const headers = rows[0].map((h) => h.trim());
  const mapping = override ?? detectMapping(headers);
  const outcomes: RowOutcome[] = [];

  // Within-file duplicates: two rows for the same person should import
  // once, not twice, and the second should say why it did not.
  const seen = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const line = i + 1;
    const parsed = readRow(rows[i], mapping, line);

    if (typeof parsed === "string") {
      outcomes.push({ line, action: "error", name: cell(rows[i], mapping.name) || "—", detail: parsed });
      continue;
    }

    const key = parsed.email ?? parsed.phone ?? "";
    if (seen.has(key)) {
      outcomes.push({
        line,
        action: "skip",
        name: parsed.name,
        detail: "Appears more than once in this file.",
      });
      continue;
    }
    seen.add(key);

    const match = await existing(tenantId, parsed);
    outcomes.push(
      match
        ? {
            line,
            action: "update",
            name: parsed.name,
            detail: `Already here as ${match.name} — missing details will be filled in.`,
          }
        : { line, action: "create", name: parsed.name, detail: "New contact." },
    );
  }

  const counts = { create: 0, update: 0, skip: 0, error: 0 };
  for (const outcome of outcomes) counts[outcome.action]++;

  return { headers, mapping, outcomes, counts };
}

export type ImportResult = { created: number; updated: number; skipped: number; failed: number };

/**
 * Applies the file.
 *
 * An update fills blanks rather than overwriting: a client's spreadsheet
 * is usually older than what the business has been typing into the OS
 * since, so the newer record wins on anything it already has.
 */
export async function commit(
  tenantId: string,
  userId: string,
  text: string,
  override?: Mapping,
): Promise<ImportResult> {
  const rows = parseCsv(text);
  if (rows.length < 2) return { created: 0, updated: 0, skipped: 0, failed: 0 };

  const headers = rows[0].map((h) => h.trim());
  const mapping = override ?? detectMapping(headers);
  const result: ImportResult = { created: 0, updated: 0, skipped: 0, failed: 0 };
  const seen = new Set<string>();
  const now = new Date();

  for (let i = 1; i < rows.length; i++) {
    const parsed = readRow(rows[i], mapping, i + 1);
    if (typeof parsed === "string") {
      result.failed++;
      continue;
    }

    const key = parsed.email ?? parsed.phone ?? "";
    if (seen.has(key)) {
      result.skipped++;
      continue;
    }
    seen.add(key);

    const match = await existing(tenantId, parsed);

    if (match) {
      await db
        .update(contacts)
        .set({
          email: match.email ?? parsed.email,
          phone: match.phone ?? parsed.phone,
          valuePence: match.valuePence ?? parsed.valuePence,
          notes: match.notes ?? parsed.notes,
        })
        .where(and(eq(contacts.id, match.id), eq(contacts.tenantId, tenantId)));
      result.updated++;
      continue;
    }

    const [created] = await db
      .insert(contacts)
      .values({
        tenantId,
        name: parsed.name,
        email: parsed.email,
        phone: parsed.phone,
        stage: parsed.stage,
        valuePence: parsed.valuePence,
        notes: parsed.notes,
        source: parsed.source,
        /*
          Set to now, not left null. An imported contact is someone the
          business already knows, and a null here would have the cold-lead
          sweep write to every one of them a fortnight from today.
        */
        lastContactedAt: now,
      })
      .returning({ id: contacts.id });

    await db.insert(activities).values({
      tenantId,
      contactId: created.id,
      kind: "note",
      body: "Imported from a file.",
      userId,
    });

    result.created++;
  }

  return result;
}
