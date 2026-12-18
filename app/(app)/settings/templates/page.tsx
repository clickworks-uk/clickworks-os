import { requireTenant } from "@/lib/auth/guards";
import { listTemplates } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, INPUT, BUTTON_QUIET } from "@/components/ui";
import { AUTOMATIONS } from "@/lib/automations/templates";
import { relative } from "@/lib/format";
import { saveTemplate } from "../actions";

/** The placeholders every template can use. */
const PLACEHOLDERS = [
  ["{{firstName}}", "the contact's first name"],
  ["{{name}}", "their full name"],
  ["{{business}}", "your business name"],
  ["{{businessPhone}}", "your phone number"],
  ["{{bookingWhen}}", "the appointment date and time"],
  ["{{bookingSubject}}", "what the job is"],
  ["{{reference}}", "the invoice reference"],
  ["{{amount}}", "the amount, formatted in pounds"],
  ["{{dueDate}}", "the invoice due date"],
  ["{{reviewLink}}", "your review link"],
];

export default async function TemplatesPage() {
  const { tenantId } = await requireTenant();
  const saved = await listTemplates(tenantId);
  const byKey = new Map(saved.map((row) => [row.key, row]));

  return (
    <>
      <PageHeader
        title="Message templates"
        description="What each workflow says. Make it sound like you."
        breadcrumb={[{ label: "Settings", href: "/settings" }]}
      />

      <Panel title="Placeholders">
        <dl className="grid gap-x-6 gap-y-2 px-5 py-4 text-[13px] sm:grid-cols-2">
          {PLACEHOLDERS.map(([token, meaning]) => (
            <div key={token} className="flex items-baseline gap-2">
              <dt className="font-mono text-[12px] text-ink">{token}</dt>
              <dd className="text-ink-muted">{meaning}</dd>
            </div>
          ))}
        </dl>
        <p className="border-t border-line px-5 py-3 text-[12px] leading-relaxed text-ink-muted">
          A placeholder with nothing behind it becomes an empty space, never
          the raw token — a customer reading &ldquo;Hi {"{{name}}"}&rdquo; is
          worse than one reading &ldquo;Hi&rdquo;.
        </p>
      </Panel>

      {AUTOMATIONS.map((spec) => {
        const template = byKey.get(spec.key);
        return (
          <Panel key={spec.key} className="mt-5" title={spec.label} description={spec.what}>
            <form action={saveTemplate} className="space-y-3 px-5 py-4">
              <input type="hidden" name="key" value={spec.key} />

              {spec.subject !== undefined ? (
                <label className="block">
                  <span className="text-[13px] font-medium text-ink">Subject</span>
                  <input
                    name="subject"
                    defaultValue={template?.subject ?? spec.subject}
                    className={`${INPUT} mt-1.5`}
                  />
                </label>
              ) : null}

              <label className="block">
                <span className="text-[13px] font-medium text-ink">Message</span>
                <textarea
                  name="body"
                  rows={4}
                  defaultValue={template?.body ?? spec.body}
                  className={`${INPUT} mt-1.5`}
                />
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" className={BUTTON_QUIET}>
                  Save
                </button>
                {template ? (
                  <span className="text-[12px] text-ink-muted">
                    Edited {relative(template.updatedAt)}
                  </span>
                ) : (
                  <span className="text-[12px] text-ink-muted">
                    Still the default wording
                  </span>
                )}
              </div>
            </form>
          </Panel>
        );
      })}
    </>
  );
}
