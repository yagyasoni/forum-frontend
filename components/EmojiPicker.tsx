"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Smile } from "lucide-react";
import { cx } from "@/lib/utils";

// A small fixed set, grouped. No library: the list is short and the page stays light.
const GROUPS: Array<{ label: string; emojis: string[] }> = [
  { label: "Smileys", emojis: ["😀", "😄", "😁", "😂", "🙂", "😉", "😊", "😍", "🤔", "😐", "😕", "😟", "😢", "😭", "😡", "😅", "🙄", "😬", "😴", "🤯"] },
  { label: "Hands", emojis: ["👍", "👎", "👏", "🙏", "🙌", "👋", "🤝", "✌️", "👌", "💪", "🤞", "👀", "✍️", "🫡", "🤷", "🙋"] },
  { label: "Pharmacy", emojis: ["💊", "💉", "🩺", "🧾", "📋", "📄", "📑", "📎", "📌", "📞", "📧", "💻", "🖨️", "📦", "🚚", "🏥", "🏪", "💵", "💰", "📈", "📉", "🧮", "⏰", "📅"] },
  { label: "Symbols", emojis: ["✅", "❌", "⚠️", "❗", "❓", "⭐", "🔥", "💡", "🎉", "❤️", "💯", "🔒", "🔍", "➕", "➡️", "⬆️", "⬇️", "🆗", "🚫", "♻️"] },
];

/**
 * A smiley button that opens a compact emoji picker for one text box. Picking an emoji inserts it
 * where the cursor is and keeps the picker open, so several can be added. It closes on a click
 * outside or on Escape.
 */
export default function EmojiPicker({
  target,
  value,
  onChange,
  align = "left",
  className,
}: {
  target: RefObject<HTMLTextAreaElement | HTMLInputElement | null>; // the box to type into
  value: string;
  onChange: (next: string) => void;
  align?: "left" | "right"; // which edge of the button the panel lines up with
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // Keep the whole panel on screen: if it would stick out past either edge (a narrow phone, or a
  // button in the middle of a row), slide it back in with an 8px margin.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    el.style.transform = "";
    const box = el.getBoundingClientRect();
    const margin = 8;
    let shift = 0;
    if (box.left < margin) shift = margin - box.left;
    else if (box.right > window.innerWidth - margin) shift = window.innerWidth - margin - box.right;
    if (shift) el.style.transform = `translateX(${shift}px)`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function insert(emoji: string) {
    const box = target.current;
    // Where the cursor is (or the selected text to replace); the end of the text if the box was never focused.
    const start = box?.selectionStart ?? value.length;
    const end = box?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (box && box.maxLength > 0 && next.length > box.maxLength) return; // would go past the limit
    onChange(next);
    // Put the cursor right after the new emoji once React has written the new text.
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  return (
    <span ref={wrap} className={cx("relative inline-flex shrink-0", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Add emoji"
        aria-expanded={open}
        className={cx(
          "grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-bg hover:text-fg",
          open && "bg-bg text-fg",
        )}
      >
        <Smile size={17} />
      </button>

      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label="Emoji picker"
          className={cx(
            "card absolute bottom-full z-30 mb-2 max-h-64 w-[min(17rem,calc(100vw-2rem))] overflow-y-auto p-2 shadow-lg",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {GROUPS.map((group) => (
            <div key={group.label} className="mb-1.5 last:mb-0">
              <p className="section-label px-1 pb-1">{group.label}</p>
              <div className="grid grid-cols-8 gap-0.5">
                {group.emojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => insert(emoji)}
                    aria-label={`Insert ${emoji}`}
                    className="grid h-8 cursor-pointer place-items-center rounded-md text-lg leading-none hover:bg-bg"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </span>
  );
}
