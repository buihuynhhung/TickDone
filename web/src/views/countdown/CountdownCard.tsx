import { useEffect, useRef, useState } from "react";
import type { Countdown } from "../../types";
import { countdownLabel, cardVars, isImage, isThemed, monthParts } from "./themes";
import { ArchiveIcon, DotsIcon, PaletteIcon, PencilIcon, PinIcon, RestoreIcon, TrashIcon } from "./icons";

export function CountdownValue({ item }: { item: Countdown }) {
  const days = Math.abs(item.days);
  if (item.unit === "weeks") {
    return (
      <>
        {Math.floor(days / 7)}
        <small>W</small>
      </>
    );
  }
  if (item.unit === "months") {
    const parts = monthParts(item);
    if (parts.months === 0) {
      return (
        <>
          {parts.days}
          <small>D</small>
        </>
      );
    }
    return (
      <>
        {parts.months}
        <small>M</small>
        {parts.days > 0 && (
          <>
            {parts.days}
            <small>D</small>
          </>
        )}
      </>
    );
  }
  return <>{days}</>;
}

export function CountdownCard({
  item,
  archived,
  onOpen,
  onCycleUnit,
  onPin,
  onEdit,
  onStyle,
  onArchive,
  onRestore,
  onDelete,
}: {
  item: Countdown;
  archived?: boolean;
  onOpen: () => void;
  onCycleUnit: () => void;
  onPin: () => void;
  onEdit: () => void;
  onStyle: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setMenu(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setMenu(false);
    };
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [menu]);

  const closeMenu = () => setMenu(false);

  return (
    <article
      ref={root}
      className={`cd-card${isThemed(item) ? " is-styled" : ""}${isImage(item) ? " is-image" : ""}${menu ? " menu-open" : ""}`}
      style={cardVars(item)}
      role="button"
      tabIndex={0}
      aria-label={`${item.title}: ${countdownLabel(item)}`}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest(".cd-actions, .cd-card-menu, .cd-number")) return;
        onOpen();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <div className="cd-actions">
        {!archived && (
          <button
            type="button"
            className={item.pinned ? "pinned" : ""}
            title={item.pinned ? "Unpin" : "Pin to top"}
            aria-label={item.pinned ? "Unpin countdown" : "Pin countdown to top"}
            aria-pressed={item.pinned}
            onClick={() => {
              closeMenu();
              onPin();
            }}
          >
            <PinIcon size={15} filled={item.pinned} />
          </button>
        )}
        <button
          type="button"
          title="Countdown actions"
          aria-label="Countdown actions"
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((open) => !open)}
        >
          <DotsIcon size={16} />
        </button>
      </div>

      {menu && (
        <div className="cd-card-menu" role="menu" onClick={(event) => event.stopPropagation()}>
          {archived ? (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu();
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
                  closeMenu();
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
                  closeMenu();
                  onEdit();
                }}
              >
                <PencilIcon size={15} /> Edit
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu();
                  onStyle();
                }}
              >
                <PaletteIcon size={15} /> Style
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu();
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
                  closeMenu();
                  onDelete();
                }}
              >
                <TrashIcon size={15} /> Delete
              </button>
            </>
          )}
        </div>
      )}

      {item.pinned && !archived && (
        <span className="cd-pin-mark" aria-hidden="true">
          <PinIcon size={13} filled />
        </span>
      )}

      <div className="cd-card-head">
        <span className="cd-card-icon">{item.icon || "⏳"}</span>
        <span className="cd-card-title">{item.title}</span>
      </div>
      <button
        type="button"
        className="cd-number"
        title="Switch between days, weeks and months"
        aria-label="Switch countdown unit"
        onClick={(event) => {
          event.stopPropagation();
          onCycleUnit();
        }}
      >
        <CountdownValue item={item} />
      </button>
      <p className="cd-sub">{countdownLabel(item)}</p>
    </article>
  );
}
