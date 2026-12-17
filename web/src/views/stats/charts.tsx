import { useId } from "react";
import type { StatPoint, StatSegment } from "./types";

const BLUE = "#4772FA";
const GRID = "rgba(255, 255, 255, 0.06)";
const AXIS = "#6b6b6b";

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000];
  for (const step of steps) if (value <= step) return step;
  return Math.ceil(value / 1000) * 1000;
}

type LineProps = {
  points: StatPoint[];
  max?: number;
  min?: number;
  ticks?: number;
  format?: (value: number) => string;
  height?: number;
  label: string;
};

/** The four Overview curves: dashed grid, soft area fill, one dot per reading. */
export function LineChart({ points, max, min = 0, ticks = 4, format = (value) => String(value), height = 248, label }: LineProps) {
  const gradient = useId().replace(/:/g, "");
  const W = 436;
  const H = height;
  const pad = { top: 10, right: 24, bottom: 26, left: 40 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const top = max ?? niceMax(Math.max(0, ...points.map((point) => point.value)));
  const bottom = Math.min(min, top - 1);
  const safe = points.length > 1 ? points : points.length === 1 ? [points[0], points[0]] : [];
  if (safe.length === 0) return null;

  const x = (index: number) => pad.left + (index * plotW) / (safe.length - 1);
  const y = (value: number) => pad.top + (1 - (Math.min(Math.max(value, bottom), top) - bottom) / (top - bottom)) * plotH;
  const line = safe.map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(safe.length - 1).toFixed(1)} ${pad.top + plotH} L${pad.left} ${pad.top + plotH} Z`;
  const gridLevels = Array.from({ length: ticks + 1 }, (_, index) => bottom + ((top - bottom) / ticks) * index).reverse();
  const step = safe.length > 10 ? Math.ceil(safe.length / 8) : 1;

  return (
    <svg className="stat-line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <defs>
        <linearGradient id={`fill-${gradient}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={BLUE} stopOpacity="0.34" />
          <stop offset="100%" stopColor={BLUE} stopOpacity="0" />
        </linearGradient>
      </defs>
      {gridLevels.map((level) => (
        <g key={level}>
          <line
            x1={pad.left}
            x2={W - pad.right}
            y1={y(level)}
            y2={y(level)}
            stroke={GRID}
            strokeWidth="1"
            strokeDasharray="3 4"
          />
          <text x={pad.left - 8} y={y(level) + 3.5} textAnchor="end" fontSize="11" fill={AXIS}>
            {format(Math.round(level))}
          </text>
        </g>
      ))}
      <path d={area} fill={`url(#fill-${gradient})`} />
      <path d={line} fill="none" stroke={BLUE} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {safe.map((point, index) => (
        <circle key={`${point.day}-${index}`} cx={x(index)} cy={y(point.value)} r="2.2" fill={BLUE} stroke="#222222" strokeWidth="1" />
      ))}
      {safe.map((point, index) =>
        index % step === 0 || index === safe.length - 1 ? (
          <text
            key={`label-${point.day}-${index}`}
            x={x(index)}
            y={H - 8}
            textAnchor={index === 0 ? "start" : index === safe.length - 1 ? "end" : "middle"}
            fontSize="11"
            fill={AXIS}
          >
            {point.label}
          </text>
        ) : null,
      )}
    </svg>
  );
}

type BarsProps = {
  points: StatPoint[];
  format?: (value: number) => string;
  label: string;
};

/** Focus Trends: one slim bar per weekday with the value on hover. */
export function TrendBars({ points, format = (value) => String(value), label }: BarsProps) {
  const W = 436;
  const H = 190;
  const pad = { top: 10, right: 6, bottom: 26, left: 6 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const top = niceMax(Math.max(0, ...points.map((point) => point.value)));
  const slot = plotW / Math.max(1, points.length);
  const width = Math.min(18, slot * 0.36);

  return (
    <svg className="stat-line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {[0, 0.5, 1].map((share) => (
        <line
          key={share}
          x1={pad.left}
          x2={W - pad.right}
          y1={pad.top + plotH * share}
          y2={pad.top + plotH * share}
          stroke={GRID}
          strokeDasharray="3 4"
        />
      ))}
      {points.map((point, index) => {
        const height = Math.max(0, (point.value / top) * plotH);
        const cx = pad.left + slot * index + slot / 2;
        return (
          <g key={point.day}>
            <rect x={pad.left + slot * index + 1} y={pad.top} width={slot - 2} height={plotH} fill="transparent">
              <title>{`${point.label} · ${format(point.value)}`}</title>
            </rect>
            <rect
              x={cx - width / 2}
              y={pad.top + plotH - height}
              width={width}
              height={height}
              rx={width / 2}
              fill={BLUE}
            />
            <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill={AXIS}>
              {point.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

type DonutProps = {
  segments: StatSegment[];
  center?: string;
  sub?: string;
  size?: number;
  thickness?: number;
  label: string;
};

export function Donut({ segments, center, sub, size = 216, thickness = 16, label }: DonutProps) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <svg className="stat-donut" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} width={size} height={size}>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="rgba(255, 255, 255, 0.08)"
        strokeWidth={thickness}
      />
      {total > 0 &&
        segments.map((segment) => {
          const length = (segment.value / total) * circumference;
          // A single 100% ring must close exactly; rounding the ends of several
          // slices is what leaves the 1px seams TickTick shows between colours.
          const dash = `${Math.max(0, length - (segments.length > 1 ? 2 : 0))} ${circumference}`;
          const rotation = -90 + (offset / circumference) * 360;
          offset += length;
          return (
            <circle
              key={segment.label}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={segment.color}
              strokeWidth={thickness}
              strokeDasharray={dash}
              strokeLinecap="round"
              transform={`rotate(${rotation} ${size / 2} ${size / 2})`}
            />
          );
        })}
      <text x="50%" y="48%" textAnchor="middle" fontSize="15" fill={total > 0 ? "#e9e9e9" : "#8a8a8a"} dominantBaseline="middle">
        {center ?? (total > 0 ? `${Math.round((segments[0].value / total) * 100)}%` : "No Data")}
      </text>
      {sub && total > 0 && (
        <text x="50%" y="58%" textAnchor="middle" fontSize="11" fill="#7a7a7a" dominantBaseline="middle">
          {sub}
        </text>
      )}
    </svg>
  );
}

/** Weekly Habit Status ring: 7 of these sit in a row. */
export function HabitRing({ ratio }: { ratio: number }) {
  const size = 34;
  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  const filled = Math.max(0, Math.min(1, ratio));
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255, 255, 255, 0.08)" strokeWidth="4" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={BLUE}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={`${circumference * filled} ${circumference}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className="stat-ring-fill"
      />
    </svg>
  );
}

export function LevelBadge({ level }: { level: number }) {
  return (
    <svg viewBox="0 0 40 40" width="34" height="34" aria-label={`Level ${level}`} role="img">
      <polygon
        points="20,2 35.6,11 35.6,29 20,38 4.4,29 4.4,11"
        fill="url(#badge-gradient)"
        stroke="#5f86ff"
        strokeWidth="1"
      />
      <defs>
        <linearGradient id="badge-gradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4f7cff" />
          <stop offset="100%" stopColor="#3457c9" />
        </linearGradient>
      </defs>
      <text x="20" y="25" textAnchor="middle" fontSize="15" fontWeight="600" fill="#ffffff">
        {level}
      </text>
    </svg>
  );
}
