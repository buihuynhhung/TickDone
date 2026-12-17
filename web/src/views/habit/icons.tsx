type IconProps = { size?: number };

function Svg({ size = 16, children, className }: IconProps & { children: React.ReactNode; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function CheckIcon({ size = 16 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M5 12.5l4.2 4.2L19 7" strokeWidth="2.6" />
    </Svg>
  );
}

export function ChevronLeftIcon({ size = 18 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M15 5l-7 7 7 7" />
    </Svg>
  );
}

export function ChevronRightIcon({ size = 18 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M9 5l7 7-7 7" />
    </Svg>
  );
}

export function ChevronDownIcon({ size = 12 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M6 9l6 6 6-6" />
    </Svg>
  );
}

export function PlusIcon({ size = 20 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function DotsIcon({ size = 20 }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="19" cy="12" r="1.7" />
    </svg>
  );
}

export function PencilIcon({ size = 15 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M4 20h4l10-10a2.8 2.8 0 10-4-4L4 16v4z" />
      <path d="M13.5 6.5l4 4" />
    </Svg>
  );
}

export function TrashIcon({ size = 15 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
      <path d="M10 11v6M14 11v6" />
    </Svg>
  );
}

export function CalendarCheckIcon({ size = 16 }: IconProps) {
  return (
    <Svg size={size}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M8 3v3.5M16 3v3.5M3.5 10h17" />
      <path d="M9 15l2 2 4-4" />
    </Svg>
  );
}

/** Lifetime totals: the layers stack TickTick uses for "Total Check-Ins". */
export function StackIcon({ size = 16 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M12 3.5l8.5 4-8.5 4-8.5-4 8.5-4z" />
      <path d="M3.5 12l8.5 4 8.5-4" />
      <path d="M3.5 16.5l8.5 4 8.5-4" />
    </Svg>
  );
}

export function SwitchIcon({ size = 14 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M4 8h13l-3-3M17 16H4l3 3" />
    </Svg>
  );
}

export function RateIcon({ size = 16 }: IconProps) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5v8.5h8.5" />
    </Svg>
  );
}

export function FlameIcon({ size = 16 }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M12.4 2.2c.5 3.1-.9 5-2.6 6.6C8 10.5 6.4 12 6.4 14.7A5.9 5.9 0 0012.3 21a5.9 5.9 0 005.9-6.1c0-2.2-.9-3.6-1.9-4.9-.5-.6-1.6-2-1.4-3.6-1 .5-1.9 1.4-2.3 2.3-.4-.9-.5-2.6-.2-6.5z" />
    </svg>
  );
}

export function NoteIcon({ size = 14 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M6 3.5h9L19 8v12.5H6z" />
      <path d="M14.5 3.5V8H19M9 12h7M9 15.5h5" />
    </Svg>
  );
}

export function CloseIcon({ size = 16 }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}
