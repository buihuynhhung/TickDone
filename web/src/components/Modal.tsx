import { useEffect } from "react";

export function Modal({
  title,
  onClose,
  onSubmit,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  onSubmit?: (event: React.FormEvent) => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div className="backdrop" onMouseDown={onClose}>
      <form
        className={wide ? "modal wide" : "modal"}
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onSubmit?.(event);
        }}
      >
        <h2>{title}</h2>
        {children}
      </form>
    </div>
  );
}
