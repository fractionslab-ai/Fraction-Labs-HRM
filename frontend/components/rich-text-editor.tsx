"use client";

import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  List,
  ListOrdered,
  Redo2,
  RemoveFormatting,
  Underline,
  Undo2,
} from "lucide-react";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

const fontFamilies = [
  { label: "Sans (Arial)", value: "Arial" },
  { label: "Serif (Times)", value: "Times New Roman" },
  { label: "Georgia", value: "Georgia" },
  { label: "Verdana", value: "Verdana" },
  { label: "Mono (Courier)", value: "Courier New" },
];

// execCommand fontSize takes 1–7; label with approximate point sizes.
const fontSizes = [
  { label: "10", value: "2" },
  { label: "12", value: "3" },
  { label: "14", value: "4" },
  { label: "18", value: "5" },
  { label: "24", value: "6" },
  { label: "34", value: "7" },
];

function ToolbarButton({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      // onMouseDown preserves the editor selection (buttons don't steal focus).
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {children}
    </button>
  );
}

export function RichTextEditor({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Sync external value changes (initial load, switching templates) into the
  // editor — but only when it isn't focused, so active typing is never clobbered.
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerHTML !== (value || "")) {
      el.innerHTML = value || "";
    }
  }, [value]);

  function emit() {
    onChange(ref.current?.innerHTML || "");
  }

  function exec(command: string, arg?: string) {
    ref.current?.focus();
    document.execCommand(command, false, arg);
    emit();
  }

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-0.5 border-b p-1.5">
        <select
          aria-label="Font"
          onChange={(e) => exec("fontName", e.target.value)}
          className="mr-1 h-8 rounded-md border bg-card px-1.5 text-xs"
          defaultValue=""
        >
          <option value="" disabled>
            Font
          </option>
          {fontFamilies.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Font size"
          onChange={(e) => exec("fontSize", e.target.value)}
          className="mr-1 h-8 rounded-md border bg-card px-1.5 text-xs"
          defaultValue=""
        >
          <option value="" disabled>
            Size
          </option>
          {fontSizes.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <ToolbarButton title="Bold" onClick={() => exec("bold")}>
          <Bold className="size-4" />
        </ToolbarButton>
        <ToolbarButton title="Italic" onClick={() => exec("italic")}>
          <Italic className="size-4" />
        </ToolbarButton>
        <ToolbarButton title="Underline" onClick={() => exec("underline")}>
          <Underline className="size-4" />
        </ToolbarButton>

        <label
          title="Text color"
          className="grid size-8 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          onMouseDown={(e) => e.preventDefault()}
        >
          <span className="text-sm font-bold underline decoration-2" style={{ color: "currentColor" }}>
            A
          </span>
          <input
            type="color"
            className="sr-only"
            onChange={(e) => exec("foreColor", e.target.value)}
          />
        </label>

        <span className="mx-1 h-5 w-px bg-border" />

        <ToolbarButton title="Align left" onClick={() => exec("justifyLeft")}>
          <AlignLeft className="size-4" />
        </ToolbarButton>
        <ToolbarButton title="Align center" onClick={() => exec("justifyCenter")}>
          <AlignCenter className="size-4" />
        </ToolbarButton>
        <ToolbarButton title="Align right" onClick={() => exec("justifyRight")}>
          <AlignRight className="size-4" />
        </ToolbarButton>
        <ToolbarButton title="Justify" onClick={() => exec("justifyFull")}>
          <AlignJustify className="size-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-border" />

        <ToolbarButton title="Bullet list" onClick={() => exec("insertUnorderedList")}>
          <List className="size-4" />
        </ToolbarButton>
        <ToolbarButton title="Numbered list" onClick={() => exec("insertOrderedList")}>
          <ListOrdered className="size-4" />
        </ToolbarButton>

        <span className="mx-1 h-5 w-px bg-border" />

        <ToolbarButton title="Clear formatting" onClick={() => exec("removeFormat")}>
          <RemoveFormatting className="size-4" />
        </ToolbarButton>
        <ToolbarButton title="Undo" onClick={() => exec("undo")}>
          <Undo2 className="size-4" />
        </ToolbarButton>
        <ToolbarButton title="Redo" onClick={() => exec("redo")}>
          <Redo2 className="size-4" />
        </ToolbarButton>
      </div>

      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={emit}
        data-placeholder={placeholder}
        className={cn(
          "prose-editor min-h-48 max-h-[45vh] overflow-y-auto px-4 py-3 text-sm leading-6 outline-none",
          "[&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6",
          "empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]",
        )}
      />
    </div>
  );
}
