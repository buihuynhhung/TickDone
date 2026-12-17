import { useRef, useState } from "react";
import type { Countdown } from "../../types";
import { Modal } from "../../components/Modal";
import { CountdownValue } from "./CountdownCard";
import {
  ACCENT_COLORS,
  COUNTDOWN_IMAGES,
  THEMES,
  cardVars,
  countdownLabel,
  isImage,
  isThemed,
  themeById,
} from "./themes";
import { CheckIcon, ChevronRightIcon, ImageIcon } from "./icons";

type Mode = "color" | "image";

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const max = 1600;
      const scale = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Could not prepare that image."));
        return;
      }
      context.drawImage(image, 0, 0, width, height);
      const data = canvas.toDataURL("image/jpeg", 0.82);
      if (data.length > 4_200_000) {
        reject(new Error("That image is still too large. Try a smaller photo."));
        return;
      }
      resolve(data);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file could not be read as an image."));
    };
    image.src = url;
  });
}

export function StylePicker({
  item,
  onClose,
  onApply,
}: {
  item: Countdown;
  onClose: () => void;
  onApply: (style: string, color: string, image: string) => Promise<void>;
}) {
  const known = item.style === "image" || item.style === "custom" || themeById(item.style).id === item.style;
  const [mode, setMode] = useState<Mode>(item.style === "image" ? "image" : "color");
  const [style, setStyle] = useState(known ? item.style : "plain");
  const [accent, setAccent] = useState(item.color);
  const [customColor, setCustomColor] = useState(item.style === "custom" ? item.color : "#4772FA");
  const [image, setImage] = useState(item.image ?? "");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const preview: Countdown = {
    ...item,
    style,
    image: style === "image" ? image : "",
    color: style === "custom" ? customColor : accent,
  };

  const customImage = image.startsWith("data:image/");
  const choices = customImage ? [{ id: "custom", name: "Your image", src: image }, ...COUNTDOWN_IMAGES] : COUNTDOWN_IMAGES;

  function chooseImage(src: string) {
    setImage(src);
    setStyle("image");
    setMode("image");
    setError("");
  }

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("That image is larger than 20 MB.");
      return;
    }
    setUploading(true);
    setError("");
    try {
      chooseImage(await compressImage(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that image.");
    } finally {
      setUploading(false);
    }
  }

  async function apply() {
    if (style === "image" && !image) {
      setMode("image");
      setError("Choose a photo or upload one from your device.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onApply(style === "image" ? "image" : style, style === "custom" ? customColor : accent, style === "image" ? image : "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply this style.");
      setBusy(false);
    }
  }

  return (
    <Modal title="Style" onClose={onClose} onSubmit={() => void apply()} wide>
      <div
        className={`cd-card cd-style-preview${isThemed(preview) ? " is-styled" : ""}${isImage(preview) ? " is-image" : ""}`}
        style={cardVars(preview)}
        aria-hidden="true"
      >
        <div className="cd-card-head">
          <span className="cd-card-icon">{preview.icon || "⏳"}</span>
          <span className="cd-card-title">{preview.title}</span>
        </div>
        <div className="cd-number">
          <CountdownValue item={preview} />
        </div>
        <p className="cd-sub">{countdownLabel(preview)}</p>
      </div>

      <div className="cd-style-tabs" role="tablist" aria-label="Background type">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "color"}
          className={mode === "color" ? "on" : ""}
          onClick={() => setMode("color")}
        >
          Color
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "image"}
          className={mode === "image" ? "on" : ""}
          onClick={() => setMode("image")}
        >
          Image
        </button>
      </div>

      {mode === "color" ? (
        <>
          <p className="cd-style-label">Background</p>
          <div className="cd-theme-grid">
            {THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                className={`cd-theme-tile${theme.id === "plain" ? " plain" : ""}${style === theme.id ? " on" : ""}`}
                style={theme.id === "plain" ? undefined : { background: theme.background }}
                aria-label={theme.name}
                aria-pressed={style === theme.id}
                title={theme.name}
                onClick={() => setStyle(theme.id)}
              >
                {theme.id === "plain" && <span className="cd-theme-dot" style={{ background: accent }} />}
                {style === theme.id && (
                  <span className="cd-theme-check">
                    <CheckIcon size={13} />
                  </span>
                )}
              </button>
            ))}
            <label
              className={`cd-theme-tile cd-theme-custom${style === "custom" ? " on" : ""}`}
              style={{ background: customColor }}
              title="Custom color"
            >
              <input
                type="color"
                value={customColor}
                aria-label="Custom background color"
                onChange={(event) => {
                  setCustomColor(event.target.value);
                  setStyle("custom");
                }}
              />
              {style === "custom" ? (
                <span className="cd-theme-check">
                  <CheckIcon size={13} />
                </span>
              ) : (
                <span className="cd-theme-plus">+</span>
              )}
            </label>
          </div>

          {style === "plain" ? (
            <>
              <p className="cd-style-label">Number color</p>
              <div className="cd-accent-row">
                {ACCENT_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    style={{ background: color }}
                    className={accent.toLowerCase() === color.toLowerCase() ? "on" : ""}
                    aria-label={`Accent ${color}`}
                    aria-pressed={accent.toLowerCase() === color.toLowerCase()}
                    onClick={() => setAccent(color)}
                  />
                ))}
              </div>
            </>
          ) : (
            <p className="cd-form-hint">The text color adjusts automatically so the date stays readable on this background.</p>
          )}
        </>
      ) : (
        <>
          <p className="cd-style-label">Photos</p>
          <div className="cd-image-grid">
            {choices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                className={`cd-image-tile${style === "image" && image === choice.src ? " on" : ""}`}
                style={{ backgroundImage: `url("${choice.src}")` }}
                aria-label={choice.name}
                aria-pressed={style === "image" && image === choice.src}
                title={choice.name}
                onClick={() => chooseImage(choice.src)}
              >
                {style === "image" && image === choice.src && (
                  <span className="cd-theme-check">
                    <CheckIcon size={13} />
                  </span>
                )}
              </button>
            ))}
          </div>

          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(event) => void handleFile(event)} />
          <button
            type="button"
            className="cd-upload-row"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            <ImageIcon size={16} />
            <span>{uploading ? "Preparing image…" : "Upload from device"}</span>
            <ChevronRightIcon size={15} />
          </button>
          <p className="cd-form-hint">A light scrim keeps the title and date readable on the photo.</p>
        </>
      )}

      {error && <p className="error">{error}</p>}

      <div className="modal-actions cd-form-actions">
        <button type="button" className="text-btn" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={busy || uploading}>
          {busy ? "Applying…" : "Apply"}
        </button>
      </div>
    </Modal>
  );
}
