import { useState } from "react";

export function QuickAdd({
  placeholder,
  onAdd,
}: {
  placeholder: string;
  onAdd: (title: string) => Promise<void>;
}) {
  const [value, setValue] = useState("");
  return (
    <form
      className="quick-add"
      onSubmit={async (event) => {
        event.preventDefault();
        const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
        if (!title) return;
        setValue("");
        await onAdd(title);
      }}
    >
      <span className="plus">+</span>
      <input
        name="title"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </form>
  );
}
