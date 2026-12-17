import { format } from "date-fns";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { dayStamp, parseStamp } from "../format";
import { useStore } from "../store";
import type { Note } from "../types";

/** A note list: notes are kept, not completed, so there is no checkbox here. */
export function NotesView({ listId }: { listId: string }) {
  const { lists, reload } = useStore();
  const list = lists.find((item) => item.id === listId);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setNotes(null);
    setOpenId(null);
    setError(null);
    api<Note[]>(`/api/notes?listId=${encodeURIComponent(listId)}`)
      .then((rows) => {
        if (live) setNotes(rows);
      })
      .catch((err: Error) => {
        if (!live) return;
        setError(err.message);
        setNotes([]);
      });
    return () => {
      live = false;
    };
  }, [listId]);

  const ordered = useMemo(() => {
    if (!notes) return null;
    return [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [notes]);

  const open = notes?.find((note) => note.id === openId) ?? null;

  async function create(template?: { title: string; content: string }) {
    try {
      const created = await api<Note>("/api/notes", {
        method: "POST",
        body: JSON.stringify({ listId, title: template?.title ?? "", content: template?.content ?? "" }),
      });
      setNotes((prev) => [created, ...(prev ?? [])]);
      setOpenId(created.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create note");
    }
  }

  function saved(updated: Note) {
    setNotes((prev) => prev?.map((note) => (note.id === updated.id ? updated : note)) ?? [updated]);
  }

  async function remove(note: Note) {
    await api(`/api/notes/${note.id}`, { method: "DELETE" });
    setNotes((prev) => prev?.filter((item) => item.id !== note.id) ?? null);
    setOpenId(null);
    await reload();
  }

  if (open) {
    return <NoteEditor key={open.id} note={open} onBack={() => setOpenId(null)} onSaved={saved} onDelete={remove} />;
  }

  return (
    <div className="note-page">
      <header className="view-head">
        <h1>
          <span className="emoji">{list?.emoji || "📝"}</span> {list?.name ?? "Notes"}
        </h1>
        {notes && notes.length > 0 && <span className="count">{notes.length === 1 ? "1 note" : `${notes.length} notes`}</span>}
      </header>
      {error && <p className="error">{error}</p>}
      <div className="note-main">
        <button type="button" className="note-add" onClick={() => void create()}>
          <span className="plus">+</span> Add note
        </button>
        {!notes ? (
          <p className="empty">Loading…</p>
        ) : notes.length === 0 ? (
          <div className="note-empty">
            <span className="note-empty-icon">📝</span>
            <strong>No notes yet</strong>
            <p>Start from a template or write your own.</p>
            <div className="note-templates">
              {TEMPLATES.map((template) => (
                <button key={template.title} type="button" className="note-template" onClick={() => void create(template)}>
                  <span>{template.icon}</span>
                  <strong>{template.title}</strong>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="note-list">
            {(ordered ?? []).map((note) => (
              <button key={note.id} type="button" className="note-row" onClick={() => setOpenId(note.id)}>
                <span className="note-row-icon" aria-hidden="true">📝</span>
                <span className="note-row-title">{note.title.trim() || "Untitled"}</span>
                <span className="note-row-side">
                  {note.pinned && <i className="pin" aria-label="Pinned">★</i>}
                  <time dateTime={note.updatedAt}>{editedLabel(note.updatedAt)}</time>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function NoteEditor({
  note,
  onBack,
  onSaved,
  onDelete,
}: {
  note: Note;
  onBack: () => void;
  onSaved: (note: Note) => void;
  onDelete: (note: Note) => Promise<void>;
}) {
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const latest = useRef({ title, content });
  const dirty = useRef(false);
  latest.current = { title, content };

  async function save(values: { title: string; content: string }) {
    if (values.title === note.title && values.content === note.content) return;
    setStatus("saving");
    try {
      const updated = await api<Note>(`/api/notes/${note.id}`, {
        method: "PATCH",
        body: JSON.stringify(values),
      });
      dirty.current = false;
      onSaved(updated);
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  useEffect(() => {
    if (title === note.title && content === note.content) {
      dirty.current = false;
      return;
    }
    dirty.current = true;
    const handle = setTimeout(() => void save({ title, content }), 700);
    return () => clearTimeout(handle);
    // save is recreated with note, which only changes after a successful write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, content, note.title, note.content]);

  // Leaving for the sidebar unmounts the editor before the debounce fires, so
  // the last keystrokes are flushed here instead of being dropped.
  useEffect(() => {
    return () => {
      if (!dirty.current) return;
      void api<Note>(`/api/notes/${note.id}`, {
        method: "PATCH",
        body: JSON.stringify(latest.current),
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  useEffect(() => {
    if (!confirmDelete) return;
    const handle = setTimeout(() => setConfirmDelete(false), 4000);
    return () => clearTimeout(handle);
  }, [confirmDelete]);

  async function back() {
    await save(latest.current);
    onBack();
  }

  return (
    <div className="note-editor">
      <header className="note-bar">
        <button type="button" className="text-btn" onClick={() => void back()}>
          ← All notes
        </button>
        <div className="note-bar-actions">
          <span className={`note-status${status === "error" ? " bad" : ""}`}>
            {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Not saved" : ""}
          </span>
          <button
            type="button"
            className={`icon-btn${note.pinned ? " on" : ""}`}
            title={note.pinned ? "Unpin note" : "Pin note"}
            aria-label={note.pinned ? "Unpin note" : "Pin note"}
            onClick={() => {
              void api<Note>(`/api/notes/${note.id}`, {
                method: "PATCH",
                body: JSON.stringify({ pinned: !note.pinned }),
              }).then(onSaved);
            }}
          >
            {note.pinned ? "★" : "☆"}
          </button>
          <button
            type="button"
            className={`note-delete${confirmDelete ? " danger-text" : ""}`}
            title="Delete note"
            aria-label={confirmDelete ? "Confirm delete" : "Delete note"}
            onClick={async () => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              await onDelete(note);
            }}
          >
            {confirmDelete ? "Delete?" : "Delete"}
          </button>
        </div>
      </header>
      <div className="note-sheet">
        <textarea
          ref={titleRef}
          className="note-title"
          rows={1}
          value={title}
          placeholder="Title"
          aria-label="Note title"
          onChange={(event) => setTitle(event.target.value)}
        />
        <p className="note-meta">Edited {editedLabel(note.updatedAt)}</p>
        <textarea
          className="note-content"
          value={content}
          placeholder="Start writing…"
          aria-label="Note content"
          onChange={(event) => setContent(event.target.value)}
        />
      </div>
    </div>
  );
}

const TEMPLATES = [
  {
    icon: "👥",
    title: "Meeting note",
    content: "## Attendees\n\n## Agenda\n\n## Notes\n\n## Action items\n- [ ] ",
  },
  {
    icon: "📖",
    title: "Reading note",
    content: "## Source\n\n## Key ideas\n\n## Quotes\n\n## Takeaways\n",
  },
  {
    icon: "📅",
    title: "Weekly review",
    content: "## What went well\n\n## What didn't\n\n## Next week\n",
  },
];

function editedLabel(stamp: string): string {
  const date = parseStamp(stamp);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  if (dayStamp(date) === dayStamp(today)) return format(date, "h:mm a");
  if (date.getFullYear() === today.getFullYear()) return format(date, "MMM d");
  return format(date, "MMM d, yyyy");
}
