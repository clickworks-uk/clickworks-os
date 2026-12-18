import { requireTenant } from "@/lib/auth/guards";
import { listKnowledge } from "@/lib/queries";
import { PageHeader } from "@/components/PageHeader";
import { Panel, Empty, INPUT, BUTTON, BUTTON_QUIET } from "@/components/ui";
import { relative } from "@/lib/format";
import { addNote, updateNote, removeNote } from "./actions";

export default async function KnowledgePage() {
  const { tenantId } = await requireTenant();
  const notes = await listKnowledge(tenantId);

  const words = notes.reduce(
    (total, note) => total + note.body.trim().split(/\s+/).length,
    0,
  );

  return (
    <>
      <PageHeader
        title="Knowledge"
        description="What the assistant is allowed to know about the business."
      />

      <Panel title="Add something">
        <form action={addNote} className="space-y-3 px-5 py-4">
          <label className="block">
            <span className="sr-only">Title</span>
            <input
              name="title"
              required
              placeholder="Services and prices, opening hours, common questions…"
              className={INPUT}
            />
          </label>
          <label className="block">
            <span className="sr-only">What it says</span>
            <textarea
              name="body"
              required
              rows={5}
              placeholder="One fact per line reads best."
              className={INPUT}
            />
          </label>
          <button type="submit" className={BUTTON}>
            Add
          </button>
        </form>
      </Panel>

      <Panel
        className="mt-5"
        title="What it knows"
        description={
          notes.length
            ? `${notes.length} ${notes.length === 1 ? "note" : "notes"}, about ${words} words.`
            : undefined
        }
      >
        {notes.length === 0 ? (
          <Empty>
            Nothing yet. Without this the assistant can read the diary and the
            pipeline, but it cannot answer what a service costs.
          </Empty>
        ) : (
          <ul>
            {notes.map((note) => (
              <li key={note.id} className="border-b border-line px-5 py-4 last:border-b-0">
                <form action={updateNote} className="space-y-2">
                  <input type="hidden" name="noteId" value={note.id} />
                  <label className="block">
                    <span className="sr-only">Title</span>
                    <input
                      name="title"
                      defaultValue={note.title}
                      className="w-full rounded-lg border border-transparent bg-transparent px-0 py-1 font-retro text-[16px] tracking-tight text-ink outline-none hover:border-line focus:border-accent focus:px-3"
                    />
                  </label>
                  <label className="block">
                    <span className="sr-only">What it says</span>
                    <textarea
                      name="body"
                      defaultValue={note.body}
                      rows={Math.min(10, note.body.split("\n").length + 1)}
                      className="w-full rounded-lg border border-line bg-paper-soft px-3 py-2 text-[13px] leading-relaxed text-ink outline-none focus:border-accent"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="submit" className={BUTTON_QUIET}>
                      Save
                    </button>
                    <span className="text-[12px] text-ink-muted">
                      Updated {relative(note.updatedAt)}
                    </span>
                  </div>
                </form>

                <form action={removeNote} className="mt-2">
                  <input type="hidden" name="noteId" value={note.id} />
                  <button
                    type="submit"
                    className="text-[12px] text-ink-muted underline underline-offset-2 hover:text-bad"
                  >
                    Remove this note
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
