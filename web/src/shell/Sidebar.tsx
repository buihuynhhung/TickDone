import { useState } from "react";
import { api } from "../api";
import { Modal } from "../components/Modal";
import { splitLeadingEmoji } from "../emoji";
import { go, type Route } from "../route";
import { useStore } from "../store";
import type { ListType } from "../types";

const COLORS = ["#4772FA", "#F5A623", "#FF5A5A", "#3DBA8B", "#C07CFF", "#E6C15A"];
const ICONS = ["📁", "🏠", "💼", "🎯", "🌱", "⭐"];

/** Wraps a sidebar action so a failed request is shown instead of silently dropped. */
function guard<A extends unknown[]>(fn: (...args: A) => Promise<void>): (...args: A) => Promise<void> {
  return async (...args: A) => {
    try {
      await fn(...args);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  };
}

export function Sidebar({ route }: { route: Route }) {
  const { lists, tags, filters, counts, reload } = useStore();
  const [listOpen, setListOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const current = route.kind === "tasks" ? route.id : route.kind;

  return (
    <aside className="sidebar">
      <nav>
        <SideItem label="All" count={counts.all} icon="☰" active={current === "all"} onClick={() => go("#/tasks/all/list")} />
        <SideItem label="Today" count={counts.today} icon="☀" active={current === "today"} onClick={() => go("#/tasks/today/kanban")} />
        <SideItem label="Tomorrow" count={counts.tomorrow} icon="▷" active={current === "tomorrow"} onClick={() => go("#/tasks/tomorrow/list")} />
        <SideItem label="Next 7 Days" count={counts.next7} icon="▦" active={current === "next7"} onClick={() => go("#/tasks/next7/list")} />
        <SideItem label="Inbox" count={counts.inbox} icon="⌂" active={current === "inbox"} onClick={() => go("#/tasks/inbox/list")} />
        <SideItem label="Summary" active={route.kind === "summary"} onClick={() => go("#/summary")} />
      </nav>
      <section>
        <header>
          <span>Lists</span>
          <button type="button" aria-label="New list" onClick={() => setListOpen(true)}>+</button>
        </header>
        {lists.filter((list) => !list.inbox).map((list) => (
          <div key={list.id} className={`side-row${current === list.id ? " on" : ""}`}>
            <button type="button" className="side-main" onClick={() => go(`#/tasks/${list.id}/list`)}>
              <span className="emoji">{list.emoji || (list.type === "note" ? "📝" : "•")}</span>
              <span className="grow">{list.name}</span>
              <i className="dot" style={{ background: list.color }} />
              <span className="count">{list.count || ""}</span>
            </button>
            <button type="button" className="icon-btn" aria-label={`Edit ${list.name}`} onClick={() => setEditing(list.id)}>
              ✎
            </button>
          </div>
        ))}
      </section>
      <section>
        <header><span>Filters</span></header>
        {filters.length === 0 && <p className="hint">Display tasks filtered by list, date, priority, tag, and more.</p>}
        {filters.map((filter) => (
          <div key={filter.id} className={`side-row${route.kind === "filter" && route.id === filter.id ? " on" : ""}`}>
            <button type="button" className="side-main" onClick={() => go(`#/filter/${filter.id}`)}>
              <span className="grow">{filter.name}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Delete filter ${filter.name}`}
              onClick={guard(async () => {
                if (!window.confirm(`Delete filter "${filter.name}"? This cannot be undone.`)) return;
                await api(`/api/filters/${filter.id}`, { method: "DELETE" });
                if (route.kind === "filter" && route.id === filter.id) go("#/search");
                await reload();
              })}
            >
              ×
            </button>
          </div>
        ))}
      </section>
      <section>
        <header>
          <span>Tags</span>
          <button type="button" aria-label="New tag" onClick={() => setTagOpen(true)}>+</button>
        </header>
        {tags.map((tag) => (
          <div key={tag.id} className="side-row">
            <button type="button" className="side-main" onClick={() => go(`#/search/tag/${tag.id}`)}>
              <i className="dot" style={{ background: tag.color }} />
              <span className="grow">{tag.name}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Delete tag ${tag.name}`}
              onClick={guard(async () => {
                if (!window.confirm(`Delete tag "${tag.name}"? It is removed from every task. This cannot be undone.`)) return;
                await api(`/api/tags/${tag.id}`, { method: "DELETE" });
                await reload();
              })}
            >
              ×
            </button>
          </div>
        ))}
      </section>
      <nav className="bottom-nav">
        <SideItem label="Completed" active={route.kind === "completed"} onClick={() => go("#/completed")} />
        <SideItem label="Trash" active={route.kind === "trash"} onClick={() => go("#/trash")} />
      </nav>
      {listOpen && (
        <ListForm
          title="New list"
          onClose={() => setListOpen(false)}
          onSubmit={guard(async (body) => {
            const created = await api<{ id: string }>("/api/lists", { method: "POST", body: JSON.stringify(body) });
            await reload();
            setListOpen(false);
            go(`#/tasks/${created.id}/list`);
          })}
        />
      )}
      {editing && (
        <ListForm
          title="Edit list"
          initial={lists.find((list) => list.id === editing)}
          onClose={() => setEditing(null)}
          onDelete={guard(async () => {
            const target = lists.find((list) => list.id === editing);
            const name = target?.name ?? "this list";
            const message =
              target?.type === "note"
                ? `Delete "${name}" and every note in it? This cannot be undone.`
                : `Delete "${name}"? Its tasks move to Inbox.`;
            if (!window.confirm(message)) return;
            await api(`/api/lists/${editing}`, { method: "DELETE" });
            if (route.kind === "tasks" && route.id === editing) go("#/tasks/inbox/list");
            await reload();
            setEditing(null);
          })}
          onSubmit={guard(async (body) => {
            await api(`/api/lists/${editing}`, { method: "PATCH", body: JSON.stringify(body) });
            await reload();
            setEditing(null);
          })}
        />
      )}
      {tagOpen && (
        <TagForm
          onClose={() => setTagOpen(false)}
          onSubmit={guard(async (body) => {
            await api("/api/tags", { method: "POST", body: JSON.stringify(body) });
            await reload();
            setTagOpen(false);
          })}
        />
      )}
    </aside>
  );
}

function SideItem({
  label,
  count,
  icon,
  active,
  onClick,
}: {
  label: string;
  count?: number;
  icon?: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`side-item${active ? " on" : ""}`} onClick={onClick}>
      {icon && <span className="emoji">{icon}</span>}
      <span className="grow">{label}</span>
      {typeof count === "number" && count > 0 && <span className="count">{count}</span>}
    </button>
  );
}

function ListForm({
  title,
  initial,
  onClose,
  onSubmit,
  onDelete,
}: {
  title: string;
  initial?: { name: string; emoji: string; color: string; type: ListType };
  onClose: () => void;
  onSubmit: (body: { name: string; emoji: string; color: string; type: ListType }) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(() => {
    if (!initial) return "";
    return initial.emoji && !splitLeadingEmoji(initial.name).emoji
      ? `${initial.emoji} ${initial.name}`
      : initial.name;
  });
  const [color, setColor] = useState(initial?.color ?? COLORS[0]);
  const [type, setType] = useState<ListType>(initial?.type ?? "task");

  const handleSubmit = () => {
    const parsed = splitLeadingEmoji(name);
    if (!parsed.name) return;
    void onSubmit({ name: parsed.name, emoji: parsed.emoji, color, type });
  };

  const applyIcon = (icon: string) => {
    const rest = splitLeadingEmoji(name).name;
    setName(rest ? `${icon} ${rest}` : icon);
  };

  return (
    <Modal title={title} onClose={onClose} onSubmit={handleSubmit}>
      <label>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={type === "note" ? "📝 Ideas" : "🏠 Home"}
          autoFocus
          required
        />
      </label>
      {initial ? (
        <label>
          List type
          <select value={initial.type} disabled>
            <option value="task">Task List</option>
            <option value="note">Note List</option>
          </select>
        </label>
      ) : (
        <label>
          List type
          <select value={type} onChange={(event) => setType(event.target.value === "note" ? "note" : "task")}>
            <option value="task">Task List</option>
            <option value="note">Note List</option>
          </select>
        </label>
      )}
      <div className="emoji-picks" aria-label="List icon">
        {ICONS.map((icon) => (
          <button
            key={icon}
            type="button"
            className={splitLeadingEmoji(name).emoji === icon ? "on" : ""}
            aria-label={`Use ${icon}`}
            onClick={() => applyIcon(icon)}
          >
            {icon}
          </button>
        ))}
      </div>
      <p className="hint">An emoji at the start of the name becomes the list icon.</p>
      <div className="swatches">
        {COLORS.map((item) => (
          <button key={item} type="button" className={item === color ? "on" : ""} style={{ background: item }} onClick={() => setColor(item)} aria-label={item} />
        ))}
      </div>
      <div className="modal-actions">
        {onDelete && (
          <button type="button" className="danger" onClick={() => void onDelete()}>
            Delete
          </button>
        )}
        <button type="submit" className="primary">
          Save
        </button>
      </div>
    </Modal>
  );
}

function TagForm({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (body: { name: string; color: string }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("#3DBA8B");

  const handleSubmit = () => {
    if (name.trim()) void onSubmit({ name: name.trim(), color });
  };

  return (
    <Modal title="New tag" onClose={onClose} onSubmit={handleSubmit}>
      <label>
        Name
        <input value={name} onChange={(event) => setName(event.target.value)} autoFocus required />
      </label>
      <div className="swatches">
        {COLORS.map((item) => (
          <button key={item} type="button" className={item === color ? "on" : ""} style={{ background: item }} onClick={() => setColor(item)} aria-label={item} />
        ))}
      </div>
      <div className="modal-actions">
        <button type="submit" className="primary">
          Save
        </button>
      </div>
    </Modal>
  );
}
