import Anthropic from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import { outbox } from "@/lib/db/schema";
import {
  bookingsTomorrow,
  coldLeads,
  getContact,
  getTenant,
  listContacts,
  listKnowledge,
  overdueInvoices,
} from "@/lib/queries";
import { channelIsLive } from "@/lib/automations/engine";
import { dateAndTime, money, relative, STAGE_LABELS } from "@/lib/format";

/*
  The assistant.

  Two decisions shape this file.

  It reads the business's data from a brief assembled here, not from a
  database connection handed to the model. One business's pipeline, diary
  and knowledge fit comfortably in a prompt, so there is no vector store to
  keep in sync — and, more usefully, an owner can read exactly what the
  assistant was told, which is not true of embeddings.

  It has exactly one tool, and that tool cannot send. `draft_message` writes
  to the Outbox as a draft, where a person approves it like any other. The
  model has no way to reach a customer on its own, by construction rather
  than by instruction — an instruction is something a prompt can argue with.
*/

const MODEL = "claude-sonnet-5-5";

export type AssistantReply = {
  text: string;
  /** Anything it drafted, so the UI can link straight to the Outbox. */
  drafted: { id: string; to: string; body: string }[];
};

export function assistantConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Everything the model is allowed to know, assembled fresh each turn. */
async function brief(tenantId: string): Promise<string> {
  const [tenant, contacts, cold, overdue, soon, knowledge] = await Promise.all([
    getTenant(tenantId),
    listContacts(tenantId),
    coldLeads(tenantId),
    overdueInvoices(tenantId),
    bookingsTomorrow(tenantId),
    listKnowledge(tenantId),
  ]);

  const stages = new Map<string, number>();
  for (const contact of contacts) {
    stages.set(contact.stage, (stages.get(contact.stage) ?? 0) + 1);
  }

  const lines: string[] = [];

  lines.push(`BUSINESS: ${tenant?.name ?? "Unknown"}`);
  if (tenant?.contactPhone) lines.push(`Phone: ${tenant.contactPhone}`);
  if (tenant?.openingHours) lines.push(`Opening hours: ${tenant.openingHours}`);
  if (tenant?.plan === "demo") {
    lines.push("NOTE: this is a demo business. The data is invented.");
  }

  lines.push("", "PIPELINE:");
  for (const [stage, count] of stages) {
    lines.push(`- ${STAGE_LABELS[stage] ?? stage}: ${count}`);
  }

  lines.push("", `CONTACTS (${contacts.length}):`);
  for (const contact of contacts.slice(0, 60)) {
    const parts = [
      `id=${contact.id}`,
      contact.name,
      STAGE_LABELS[contact.stage] ?? contact.stage,
      contact.phone ? `phone ${contact.phone}` : "no phone",
      contact.email ? `email ${contact.email}` : "no email",
      contact.valuePence ? money(contact.valuePence) : "no value",
      contact.lastContactedAt
        ? `last contacted ${relative(contact.lastContactedAt)}`
        : "never contacted",
    ];
    if (contact.notes) parts.push(`notes: ${contact.notes}`);
    lines.push(`- ${parts.join(" | ")}`);
  }

  lines.push("", `GONE COLD (${cold.length}):`);
  for (const contact of cold) {
    lines.push(`- ${contact.name} (id=${contact.id})`);
  }

  lines.push("", `OVERDUE INVOICES (${overdue.length}):`);
  for (const invoice of overdue) {
    lines.push(
      `- ${invoice.reference} ${money(invoice.amountPence, invoice.currency)}, ` +
        `due ${relative(invoice.dueOn!)}, chased ${invoice.chaseCount} times`,
    );
  }

  lines.push("", `NEXT 36 HOURS (${soon.length}):`);
  for (const booking of soon) {
    lines.push(
      `- ${dateAndTime(booking.startsAt)} ${booking.subject}` +
        (booking.contactName ? ` for ${booking.contactName}` : ""),
    );
  }

  if (knowledge.length) {
    lines.push("", "WHAT THE BUSINESS HAS TOLD YOU:");
    for (const note of knowledge) {
      lines.push(`## ${note.title}`, note.body);
    }
  }

  return lines.join("\n");
}

const SYSTEM = `You are the assistant inside ClickWorks OS, used by the owner of a small UK business.

You answer from the brief you are given and from nothing else. If the brief does not contain the answer, say so plainly and say what would need to be added to the knowledge base — never guess at a price, an opening time or a customer's details.

You cannot send anything. The draft_message tool writes a draft to the Outbox, where the owner reads it and decides. Say so when you draft: tell them it is waiting for approval.

House style: British English, £ for money, times in Europe/London. Short sentences. No bullet lists unless they asked for a list. Do not open with "Certainly" or "I'd be happy to". Do not invent numbers, results or testimonials.

When asked what needs attention, lead with whatever is costing money or losing a customer: a lead nobody has answered, an overdue invoice, a job tomorrow nobody has confirmed.`;

const DRAFT_TOOL: Anthropic.Tool = {
  name: "draft_message",
  description:
    "Write a message to a contact and put it in the Outbox as a draft. " +
    "It is NOT sent — the owner approves it first. Use the contact's id " +
    "exactly as it appears in the brief.",
  input_schema: {
    type: "object",
    properties: {
      contact_id: { type: "string", description: "The contact's id from the brief." },
      channel: {
        type: "string",
        enum: ["whatsapp", "sms", "email"],
        description: "How to send it. Use email only if they have an email address.",
      },
      subject: { type: "string", description: "Subject line, email only." },
      body: { type: "string", description: "The message itself, ready to send." },
    },
    required: ["contact_id", "channel", "body"],
  },
};

/** Runs the tool the model asked for. The only state it can touch. */
async function draftMessage(
  tenantId: string,
  input: Record<string, unknown>,
): Promise<{ result: string; drafted?: AssistantReply["drafted"][number] }> {
  const contactId = String(input.contact_id ?? "");
  const channel = String(input.channel ?? "whatsapp");
  const body = String(input.body ?? "").trim();

  if (!contactId || !body) return { result: "Missing a contact id or a message." };
  if (channel !== "whatsapp" && channel !== "sms" && channel !== "email") {
    return { result: "That is not a channel I can use." };
  }

  // The tenant filter is the guard: a contact id the model invented, or one
  // belonging to another business, finds nothing and writes nothing.
  const contact = await getContact(tenantId, contactId);
  if (!contact) return { result: "No such contact in this business." };

  const toAddress = channel === "email" ? contact.email : contact.phone;
  if (!toAddress) {
    return {
      result: `${contact.name} has no ${channel === "email" ? "email address" : "phone number"}, so that message cannot be drafted.`,
    };
  }

  const [draft] = await db
    .insert(outbox)
    .values({
      tenantId,
      contactId: contact.id,
      channel,
      toAddress,
      subject: input.subject ? String(input.subject) : null,
      body,
      status: "draft",
      author: "assistant",
      mock: !channelIsLive(channel),
    })
    .returning({ id: outbox.id });

  return {
    result: `Drafted. It is in the Outbox waiting for approval, to ${toAddress}.`,
    drafted: { id: draft.id, to: contact.name, body },
  };
}

/**
 * One turn of the conversation.
 *
 * The tool loop runs at most twice: a small business question does not need
 * more, and a bound means a confused model cannot spin.
 */
export async function ask(
  tenantId: string,
  history: { role: "user" | "assistant"; content: string }[],
  question: string,
): Promise<AssistantReply> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return {
      text:
        "The assistant is not switched on for this deployment yet — it needs " +
        "an ANTHROPIC_API_KEY. Everything else on the dashboard still works.",
      drafted: [],
    };
  }

  const client = new Anthropic({ apiKey });
  const drafted: AssistantReply["drafted"] = [];

  const messages: Anthropic.MessageParam[] = [
    ...history.slice(-10).map((turn) => ({
      role: turn.role,
      content: turn.content,
    })),
    {
      role: "user" as const,
      content: `${question}\n\n<brief>\n${await brief(tenantId)}\n</brief>`,
    },
  ];

  for (let round = 0; round < 2; round++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1500,
      system: SYSTEM,
      tools: [DRAFT_TOOL],
      messages,
    });

    // A refusal has no content worth reading, so check it before parsing.
    if (response.stop_reason === "refusal") {
      return {
        text: "I would rather not answer that one. Ask me about the business instead.",
        drafted,
      };
    }

    const toolUses = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );

    if (toolUses.length === 0) {
      const text = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();
      return { text: text || "I did not have anything to add.", drafted };
    }

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const use of toolUses) {
      const outcome =
        use.name === "draft_message"
          ? await draftMessage(tenantId, use.input as Record<string, unknown>)
          : { result: "I do not have that tool." };

      if (outcome.drafted) drafted.push(outcome.drafted);
      results.push({
        type: "tool_result",
        tool_use_id: use.id,
        content: outcome.result,
      });
    }

    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: results });
  }

  return {
    text: "I drafted what I could — it is in the Outbox waiting for you.",
    drafted,
  };
}
