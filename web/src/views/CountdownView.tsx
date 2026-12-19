import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { Countdown } from "../types";
import { CountdownCard } from "./countdown/CountdownCard";
import { CountdownForm, type CountdownDraft } from "./countdown/CountdownForm";
import { CountdownDetail } from "./countdown/CountdownDetail";
import { StylePicker } from "./countdown/StylePicker";
import { ArrowLeftIcon, CheckIcon, ChevronDownIcon, DotsIcon, HourglassIcon, PlusIcon } from "./countdown/icons";

type Sort = "date" | "name";

export function CountdownView() {
  const [items, setItems] = useState<Countdown[]>([]);
  const [archivedItems, setArchivedItems] = useState<Countdown[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [sort, setSort] = useState<Sort>("date");
  const [viewMenu, setViewMenu] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Countdown | null>(null);
  const [styling, setStyling] = useState<Countdown | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function load() {
    try {
      const [active, archived] = await Promise.all([
        api<Countdown[]>("/api/countdowns"),
        api<Countdown[]>("/api/countdowns?archived=1"),
      ]);
      setItems(active);
      setArchivedItems(archived);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load countdowns.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const source = showArchived ? archivedItems : items;
  const visible = useMemo(() => {
    return [...source].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sort === "name") return a.title.localeCompare(b.title);
      const aPast = a.days < 0;
      const bPast = b.days < 0;
      if (aPast !== bPast) return aPast ? 1 : -1;
      if (aPast) return b.nextDate.localeCompare(a.nextDate);
      return a.nextDate.localeCompare(b.nextDate);
    });
  }, [source, sort]);

  const detailItem = detailId ? [...items, ...archivedItems].find((item) => item.id === detailId) ?? null : null;

  async function patch(id: string, body: Record<string, unknown>) {
    await api(`/api/countdowns/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    await load();
  }

  function report(err: unknown) {
    setError(err instanceof Error ? err.message : "Could not update this countdown.");
  }

  function patchLater(id: string, body: Record<string, unknown>) {
    patch(id, body).catch(report);
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this countdown? This cannot be undone.")) return;
    try {
      await api(`/api/countdowns/${id}`, { method: "DELETE" });
      if (detailId === id) setDetailId(null);
      if (editing?.id === id) setEditing(null);
      if (styling?.id === id) setStyling(null);
      await load();
    } catch (err) {
      report(err);
    }
  }

  function cycleUnit(item: Countdown) {
    const next = item.unit === "days" ? "weeks" : item.unit === "weeks" ? "months" : "days";
    patchLater(item.id, { unit: next });
  }

  function archive(item: Countdown) {
    if (detailId === item.id) setDetailId(null);
    patchLater(item.id, { archived: true });
  }

  return (
    <div className="countdown-page">
      <header className="view-head cd-head">
        {showArchived ? (
          <div className="cd-title-wrap">
            <button type="button" className="icon-btn" aria-label="Back to countdowns" onClick={() => setShowArchived(false)}>
              <ArrowLeftIcon size={17} />
            </button>
            <h1>Archived</h1>
          </div>
        ) : (
          <div className="cd-title-wrap">
            <button
              type="button"
              className="cd-title-btn"
              aria-haspopup="menu"
              aria-expanded={viewMenu}
              onClick={() => setViewMenu((open) => !open)}
            >
              <h1>Countdown</h1>
              <ChevronDownIcon size={14} />
            </button>
          </div>
        )}

        <div className="cd-head-actions">
          {!showArchived && (
            <button type="button" className="icon-btn" aria-label="New countdown" title="New countdown" onClick={() => setCreating(true)}>
              <PlusIcon size={20} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Countdown options"
            title="Options"
            aria-haspopup="menu"
            aria-expanded={viewMenu}
            onClick={() => setViewMenu((open) => !open)}
          >
            <DotsIcon size={18} />
          </button>

          {viewMenu && (
            <>
              <div className="backdrop light" onMouseDown={() => setViewMenu(false)} />
              <div className="cd-menu" role="menu">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={sort === "date"}
                  onClick={() => {
                    setSort("date");
                    setViewMenu(false);
                  }}
                >
                  Sort by date
                  {sort === "date" && <CheckIcon size={14} />}
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={sort === "name"}
                  onClick={() => {
                    setSort("name");
                    setViewMenu(false);
                  }}
                >
                  Sort by name
                  {sort === "name" && <CheckIcon size={14} />}
                </button>
                <hr />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setViewMenu(false);
                    setShowArchived((open) => !open);
                  }}
                >
                  {showArchived ? "Back to countdowns" : "Archived countdowns"}
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      <div className="cd-scroll">
        {error && <p className="error">{error}</p>}

        {visible.length === 0 ? (
          <div className="cd-empty">
            <div className="cd-empty-art">
              <HourglassIcon size={46} />
            </div>
            {showArchived ? (
              <>
                <h2>Nothing archived</h2>
                <p>Countdowns you archive will wait here until you need them again.</p>
                <button type="button" className="primary" onClick={() => setShowArchived(false)}>
                  Back to countdowns
                </button>
              </>
            ) : (
              <>
                <h2>Count down to the good days</h2>
                <p>Keep birthdays, trips and deadlines in sight, with every day of the wait in view.</p>
                <button type="button" className="primary" onClick={() => setCreating(true)}>
                  Add countdown
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="cd-grid">
            {visible.map((item) => (
              <CountdownCard
                key={item.id}
                item={item}
                archived={showArchived}
                onOpen={() => setDetailId(item.id)}
                onCycleUnit={() => cycleUnit(item)}
                onPin={() => patchLater(item.id, { pinned: !item.pinned })}
                onEdit={() => setEditing(item)}
                onStyle={() => setStyling(item)}
                onArchive={() => archive(item)}
                onRestore={() => patchLater(item.id, { archived: false })}
                onDelete={() => void remove(item.id)}
              />
            ))}
          </div>
        )}
      </div>

      {detailItem && (
        <CountdownDetail
          item={detailItem}
          archived={detailItem.archived}
          suspended={Boolean(editing || styling)}
          onClose={() => setDetailId(null)}
          onCycleUnit={() => cycleUnit(detailItem)}
          onPin={() => patchLater(detailItem.id, { pinned: !detailItem.pinned })}
          onEdit={() => setEditing(detailItem)}
          onStyle={() => setStyling(detailItem)}
          onArchive={() => archive(detailItem)}
          onRestore={() => {
            patchLater(detailItem.id, { archived: false });
            setDetailId(null);
          }}
          onDelete={() => void remove(detailItem.id)}
        />
      )}

      {creating && (
        <CountdownForm
          onClose={() => setCreating(false)}
          onSave={async (draft: CountdownDraft) => {
            await api("/api/countdowns", { method: "POST", body: JSON.stringify(draft) });
            setCreating(false);
            await load();
          }}
        />
      )}

      {editing && (
        <CountdownForm
          item={editing}
          onClose={() => setEditing(null)}
          onSave={async (draft: CountdownDraft) => {
            await api(`/api/countdowns/${editing.id}`, { method: "PATCH", body: JSON.stringify(draft) });
            setEditing(null);
            await load();
          }}
          onDelete={() => void remove(editing.id)}
        />
      )}

      {styling && (
        <StylePicker
          item={styling}
          onClose={() => setStyling(null)}
          onApply={async (style, color, image) => {
            await patch(styling.id, { style, color, image });
            setStyling(null);
          }}
        />
      )}
    </div>
  );
}
