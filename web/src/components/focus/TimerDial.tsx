import { useId } from "react";

/** Ring geometry in a 100×100 viewBox so the dial scales with its container. */
const RADIUS = 46;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Organic outline used when a pomo lands; the rays around it mirror TickTick's burst. */
const BLOB =
  "M50 9.5c15.2 0 28.8 8.3 35.4 20.9 6.4 12.2 6.1 27.1-.6 39.1-6.7 12-19.2 19.9-33 19.6-13.4-.3-26.2-8.1-32.5-19.7C13 57.1 12.3 41.6 18.4 29.6 25 16.6 35.9 9.5 50 9.5Z";

export type DialTone = "blue" | "green" | "coral";

export function TimerDial({
  variant,
  tone,
  progress,
  spark,
  children,
}: {
  variant: "ring" | "blob";
  tone: DialTone;
  /** 0–1 elapsed share; omit to hide the arc entirely. */
  progress?: number;
  spark?: boolean;
  children: React.ReactNode;
}) {
  const gradientId = `dial-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const filled = Math.max(0, Math.min(1, progress ?? 0));
  return (
    <div className={`focus-dial ${variant} tone-${tone}`}>
      <svg className="dial-svg" viewBox="0 0 100 100" aria-hidden="true">
        {variant === "ring" ? (
          <>
            <circle className="dial-track" cx="50" cy="50" r={RADIUS} />
            {progress !== undefined && (
              <circle
                className="dial-arc"
                cx="50"
                cy="50"
                r={RADIUS}
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={CIRCUMFERENCE * (1 - filled)}
                transform="rotate(-90 50 50)"
              />
            )}
          </>
        ) : (
          <>
            <defs>
              <radialGradient id={gradientId} cx="34%" cy="26%" r="88%">
                <stop offset="0%" stopColor={tone === "green" ? "#84ddb8" : "#f3a78e"} />
                <stop offset="58%" stopColor={tone === "green" ? "#3dba8b" : "#e2725b"} />
                <stop offset="100%" stopColor={tone === "green" ? "#2b9270" : "#c8543f"} />
              </radialGradient>
            </defs>
            <path d={BLOB} fill={`url(#${gradientId})`} />
            {Array.from({ length: 44 }).map((_, index) => {
              const angle = (index / 44) * Math.PI * 2 - Math.PI / 2;
              const inner = 44.5;
              const outer = index % 4 === 0 ? 50.5 : 48.2;
              return (
                <line
                  key={index}
                  className="dial-ray"
                  x1={50 + Math.cos(angle) * inner}
                  y1={50 + Math.sin(angle) * inner}
                  x2={50 + Math.cos(angle) * outer}
                  y2={50 + Math.sin(angle) * outer}
                />
              );
            })}
          </>
        )}
      </svg>
      {spark && <span className="dial-spark" aria-hidden="true">✨</span>}
      <div className="dial-face">{children}</div>
    </div>
  );
}
