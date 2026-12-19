import { format } from "date-fns";
import { useRef, useState } from "react";
import { api, apiUrl } from "../api";
import { Avatar } from "../components/Avatar";
import { dayStamp } from "../format";
import { go } from "../route";
import { useStore } from "../store";
import { shortFocus } from "./stats/util";

type Section = "account" | "appearance" | "data" | "about";

const SECTIONS: { id: Section; label: string; icon: React.ReactNode }[] = [
  { id: "account", label: "Account", icon: <IconUser /> },
  { id: "appearance", label: "Appearance", icon: <IconPalette /> },
  { id: "data", label: "Data", icon: <IconData /> },
  { id: "about", label: "About", icon: <IconInfo /> },
];

const ACCENTS = ["#5b7cfa", "#4772FA", "#3dba8b", "#f5a623", "#ff5a5f", "#c07cff"];
const EMOJIS = ["🙂", "😎", "🐱", "🐼", "🦊", "🌻", "🚀", "🍀"];

/** Square cover crop so a tall photo still centres in the round avatar. */
async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 192;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  context.drawImage(bitmap, (size - width) / 2, (size - height) / 2, width, height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.86);
}

export function UserView() {
  const { profile, saveProfile } = useStore();
  const [section, setSection] = useState<Section>("account");
  const [editing, setEditing] = useState<"name" | "email" | null>(null);
  const [draft, setDraft] = useState("");
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!profile) {
    return (
      <div className="user-page">
        <p className="user-loading">Loading…</p>
      </div>
    );
  }

  const start = (field: "name" | "email") => {
    setEditing(field);
    setDraft(profile[field]);
    setError(null);
  };

  const commit = async () => {
    if (!editing) return;
    try {
      await saveProfile(editing === "name" ? { name: draft.trim() } : { email: draft.trim() });
      setEditing(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  };

  const upload = async (file: File) => {
    try {
      const avatar = await shrinkImage(file);
      await saveProfile({ avatar });
      setAvatarOpen(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that image");
    }
  };

  const exportBackup = async () => {
    setBusy(true);
    try {
      const { calendars } = await api<{ calendars: unknown[] }>("/api/calendars");
      const secrets =
        calendars.length > 0 &&
        window.confirm(
          "Include the secret iCal addresses of your subscribed calendars?\n\n" +
            "Anyone holding the backup file could then read those calendars. Cancel leaves them out.",
        );
      const res = await fetch(apiUrl(`/api/profile/export${secrets ? "?secrets=1" : ""}`));
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `tickdone-backup-${dayStamp(new Date())}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="user-page">
      <div className="user-card">
        <aside className="user-nav">
          <h1>Settings</h1>
          {SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={section === item.id ? "on" : ""}
              onClick={() => {
                setSection(item.id);
                setEditing(null);
                setError(null);
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </aside>

        <section className="user-body">
          <div className="user-body-head">
            <h2>{section === "account" ? "Account" : SECTIONS.find((item) => item.id === section)?.label}</h2>
            <button type="button" className="user-close" aria-label="Back to tasks" onClick={() => go("#/tasks/today/kanban")}>
              <IconClose />
            </button>
          </div>

          {error && <p className="user-error">{error}</p>}

          {section === "account" && (
            <>
              <div className="user-hero">
                <div className="user-avatar-wrap">
                  <button type="button" className="user-avatar" aria-label="Change avatar" onClick={() => setAvatarOpen((open) => !open)}>
                    <Avatar profile={profile} size={72} />
                    <span className="user-avatar-cam">
                      <IconCamera />
                    </span>
                  </button>
                  {avatarOpen && (
                    <>
                      <div className="user-avatar-backdrop" onMouseDown={() => setAvatarOpen(false)} />
                      <div className="user-avatar-menu">
                        <button type="button" onClick={() => fileRef.current?.click()}>
                          Upload photo
                        </button>
                        <div className="user-avatar-emojis">
                          {EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              className={profile.emoji === emoji ? "on" : ""}
                              onClick={async () => {
                                await saveProfile({ emoji, avatar: "" });
                                setAvatarOpen(false);
                              }}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await saveProfile({ avatar: "", emoji: "" });
                            setAvatarOpen(false);
                          }}
                        >
                          Remove picture
                        </button>
                      </div>
                    </>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) void upload(file);
                    }}
                  />
                </div>
                <h3>{profile.name}</h3>
                <p>{profile.email || "No email added"}</p>
                <small>Member since {format(new Date(profile.joinedAt), "MMM d, yyyy")}</small>
              </div>

              <div className="user-group">
                <EditRow label="Name" value={profile.name} editing={editing === "name"} draft={draft} onStart={() => start("name")} onChange={setDraft} onCommit={commit} onCancel={() => setEditing(null)} />
                <EditRow
                  label="Email"
                  value={profile.email || "Add an email"}
                  muted={!profile.email}
                  editing={editing === "email"}
                  draft={draft}
                  onStart={() => start("email")}
                  onChange={setDraft}
                  onCommit={commit}
                  onCancel={() => setEditing(null)}
                  placeholder="you@example.com"
                />
              </div>

              <div className="user-group">
                <Row label="Tasks completed" value={`${profile.counts.completed} of ${profile.counts.tasks}`} />
                <Row label="Focus time" value={shortFocus(profile.counts.focusSec)} />
                <Row label="Habits" value={`${profile.counts.habits} active`} />
                <Row label="Lists" value={String(profile.counts.lists)} />
                <Row label="Statistics" action="Open" onClick={() => go("#/statistics")} />
              </div>
            </>
          )}

          {section === "appearance" && (
            <>
              <div className="user-group">
                <div className="user-row stack">
                  <span>Accent colour</span>
                  <div className="user-accents">
                    {ACCENTS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        className={profile.accent.toLowerCase() === color.toLowerCase() ? "on" : ""}
                        style={{ background: color }}
                        aria-label={`Use ${color}`}
                        onClick={() => void saveProfile({ accent: color })}
                      />
                    ))}
                  </div>
                  <small>Buttons, charts and focus rings use this colour.</small>
                </div>
                <label className="user-row">
                  <span>Reduce motion</span>
                  <input
                    type="checkbox"
                    className="user-switch"
                    checked={profile.reduceMotion}
                    onChange={(event) => void saveProfile({ reduceMotion: event.target.checked })}
                  />
                </label>
              </div>
              <p className="user-note">The system setting for reduced motion is always respected; this switch adds it on top.</p>
            </>
          )}

          {section === "data" && (
            <>
              <div className="user-group">
                <Row label="Tasks" value={String(profile.counts.tasks)} />
                <Row label="Completed" value={String(profile.counts.completed)} />
                <Row label="Lists" value={String(profile.counts.lists)} />
                <Row label="Notes" value={String(profile.counts.notes)} />
                <Row label="Habits" value={String(profile.counts.habits)} />
                <Row label="Countdowns" value={String(profile.counts.countdowns)} />
                <Row label="Focus time" value={shortFocus(profile.counts.focusSec)} />
              </div>
              <div className="user-group">
                <Row label="Backup" action={busy ? "Preparing…" : "Export"} onClick={() => void exportBackup()} />
                <Row label="Storage" value="data/tickdone.db" />
              </div>
              <p className="user-note">Export writes one JSON file with every list, task, habit, focus session and setting. Keep it next to your database backup.</p>
            </>
          )}

          {section === "about" && (
            <>
              <div className="user-about">
                <span className="user-about-mark" aria-hidden="true">
                  <svg viewBox="0 0 40 40" width="40" height="40">
                    <rect x="3" y="3" width="34" height="34" rx="10" fill="#4772fa" />
                    <path d="M12 20.5l5.2 5.2L28 14.8" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <h3>TickDone</h3>
                <p>A local-first task manager built to feel like TickTick: lists, kanban, calendar, habits, focus and statistics in one file.</p>
              </div>
              <div className="user-group">
                <Row label="Version" value="Local build" />
                <Row label="Statistics" action="Open" onClick={() => go("#/statistics")} />
                <Row label="Data file" value="data/tickdone.db" />
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function Row({ label, value, action, onClick }: { label: string; value?: string; action?: string; onClick?: () => void }) {
  return (
    <div className={`user-row${onClick ? " action" : ""}`}>
      <span>{label}</span>
      {value && <b>{value}</b>}
      {action && (
        <button type="button" onClick={onClick}>
          {action}
        </button>
      )}
    </div>
  );
}

function EditRow({
  label,
  value,
  muted,
  editing,
  draft,
  placeholder,
  onStart,
  onChange,
  onCommit,
  onCancel,
}: {
  label: string;
  value: string;
  muted?: boolean;
  editing: boolean;
  draft: string;
  placeholder?: string;
  onStart: () => void;
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="user-row">
      <span>{label}</span>
      {editing ? (
        <input
          className="user-input"
          value={draft}
          autoFocus
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => void onCommit()}
          onKeyDown={(event) => {
            if (event.key === "Enter") void onCommit();
            if (event.key === "Escape") onCancel();
          }}
        />
      ) : (
        <button type="button" className={`user-value${muted ? " muted" : ""}`} onClick={onStart}>
          {value}
        </button>
      )}
    </div>
  );
}

function IconUser() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
      <circle cx="10" cy="6.6" r="3.1" />
      <path d="M3.8 16.4c.8-2.9 3.2-4.4 6.2-4.4s5.4 1.5 6.2 4.4" />
    </svg>
  );
}
function IconPalette() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
      <path d="M10 2.8a7.2 7.2 0 1 0 0 14.4c1.2 0 1.7-.8 1.4-1.8-.4-1.2.4-2 1.6-2h1.2a3 3 0 0 0 3-3A7.6 7.6 0 0 0 10 2.8Z" />
      <circle cx="7.2" cy="8" r=".9" fill="currentColor" stroke="none" />
      <circle cx="10" cy="6.2" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}
function IconData() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
      <ellipse cx="10" cy="5.4" rx="5.6" ry="2.4" />
      <path d="M4.4 5.4v9.2c0 1.3 2.5 2.4 5.6 2.4s5.6-1.1 5.6-2.4V5.4M4.4 10c0 1.3 2.5 2.4 5.6 2.4s5.6-1.1 5.6-2.4" />
    </svg>
  );
}
function IconInfo() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
      <circle cx="10" cy="10" r="7.2" />
      <path d="M10 9v4.4" />
      <circle cx="10" cy="6.6" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}
function IconCamera() {
  return (
    <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M3 7.4h2.4l1.2-1.8h6.8l1.2 1.8H17v7.4H3z" />
      <circle cx="10" cy="10.8" r="2.3" />
    </svg>
  );
}
function IconClose() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  );
}
