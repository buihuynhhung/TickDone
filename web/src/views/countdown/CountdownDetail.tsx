import { useEffect, useState } from "react";
import type { Countdown } from "../../types";
import { CountdownValue } from "./CountdownCard";
import { detailVars, isImage, isThemed, countdownLabel } from "./themes";
import {
  ArchiveIcon,
  ArrowLeftIcon,
  DotsIcon,
  NoteIcon,
  PaletteIcon,
  PencilIcon,
  PinIcon,
  RestoreIcon,
  TrashIcon,
} from "./icons";

export function CountdownDetail({
  item,
  suspended,
  archived,
  onClose,
  onCycleUnit,
  onPin,
  onEdit,
  onStyle,
  onArchive,
  onRestore,
  onDelete,
}: {
  item: Countdown;
  suspended: boolean;
  archived?: boolean;
  onClose: () => void;
  onCycleUnit: () => void;
  onPin: () => void;
  onEdit: () => void;
  onStyle: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (suspended) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (menu) {
        setMenu(false);
        return;
      }
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [menu, onClose, suspended]);

  return (
    <section
      className={`cd-detail${isThemed(item) ? " is-styled" : ""}${isImage(item) ? " is-image" : ""}`}
      style={detailVars(item)}
      aria-label={`${item.title} countdown`}
    >
      <header className="cd-detail-top">
        <button type="button" className="cd-detail-btn" aria-label="Back to countdowns" onClick={onClose}>
          <ArrowLeftIcon size={18} />
        </button>
        <div className="cd-detail-menu-wrap">
          <button
            type="button"
            className="cd-detail-btn"
            aria-label="Countdown actions"
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu((open) => !open)}
          >
            <DotsIcon size={18} />
          </button>
          {menu && (
            <>
              <div className="cd-detail-menu-backdrop" onMouseDown={() => setMenu(false)} />
              <div className="cd-card-menu cd-detail-menu" role="menu">
                {archived ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenu(false);
                        onRestore();
                      }}
                    >
                      <RestoreIcon size={15} /> Restore
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="danger"
                      onClick={() => {
                        setMenu(false);
                        onDelete();
                      }}
                    >
                      <TrashIcon size={15} /> Delete
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenu(false);
                        onEdit();
                      }}
                    >
                      <PencilIcon size={15} /> Edit
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenu(false);
                        onStyle();
                      }}
                    >
                      <PaletteIcon size={15} /> Style
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenu(false);
                        onPin();
                      }}
                    >
                      <PinIcon size={15} filled={item.pinned} /> {item.pinned ? "Unpin" : "Pin to top"}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenu(false);
                        onArchive();
                      }}
                    >
                      <ArchiveIcon size={15} /> Archive
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="danger"
                      onClick={() => {
                        setMenu(false);
                        onDelete();
                      }}
                    >
                      <TrashIcon size={15} /> Delete
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </header>

      <div className="cd-detail-main">
        <div className="cd-detail-title">
          <span aria-hidden="true">{item.icon || "⏳"}</span>
          <h1>{item.title}</h1>
        </div>
        <p className="cd-detail-sub">{countdownLabel(item)}</p>
        <button
          type="button"
          className="cd-detail-number"
          title="Switch between days, weeks and months"
          aria-label="Switch countdown unit"
          onClick={onCycleUnit}
        >
          <CountdownValue item={item} />
        </button>
      </div>

      <footer className="cd-detail-foot">
        {item.note ? (
          <div className="cd-detail-note">
            <NoteIcon size={17} />
            <p>{item.note}</p>
          </div>
        ) : (
          <span />
        )}
        {!archived && (
          <button type="button" className="cd-detail-style" onClick={onStyle}>
            <PaletteIcon size={16} /> Style
          </button>
        )}
      </footer>
    </section>
  );
}
