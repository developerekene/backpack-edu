import React, { useRef, useEffect } from "react";
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Indent,
  Outdent,
  Quote,
  Heading2,
  Heading3,
  Link2,
  RemoveFormatting,
  FileUp,
} from "lucide-react";

import { isSafeBlogUrl, sanitizeBlogHtml } from "../../../lib/blogStore";

const escapePlainText = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = "Start writing your article, study notes, or announcement...",
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const isInternalChange = useRef(false);

  // Sync external value changes (e.g. loading an existing post or importing a document)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (isInternalChange.current) {
      isInternalChange.current = false;
      return;
    }
    const safeHtml = sanitizeBlogHtml(value || "");
    if (el.innerHTML !== safeHtml) {
      el.innerHTML = safeHtml;
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    isInternalChange.current = true;
    onChange(sanitizeBlogHtml(el.innerHTML));
  };

  const exec = (command: string, commandValue?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, commandValue);
    emitChange();
  };

  const handleInsertLink = () => {
    const url = window.prompt("Enter link URL (https://...):");
    if (!url) return;
    const trimmed = url.trim();
    const candidate = /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)
      ? trimmed
      : trimmed.includes(":")
        ? trimmed
        : `https://${trimmed}`;
    if (!isSafeBlogUrl(candidate, false)) return;
    exec("createLink", candidate);
  };

  const handleImportTextDocument = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      if (!text.trim()) return;

      const rawHtml =
        file.name.toLowerCase().endsWith(".html") || file.name.toLowerCase().endsWith(".htm")
          ? text
          : text
              .split(/\n{2,}/)
              .map((block) => {
                const lines = block.split("\n").map((l) => l.trimEnd());
                const isBullets = lines.every((l) => /^[-*•]\s+/.test(l.trim()));
                if (isBullets) {
                  const items = lines
                    .map((l) => `<li>${escapePlainText(l.trim().replace(/^[-*•]\s+/, ""))}</li>`)
                    .join("");
                  return `<ul>${items}</ul>`;
                }
                if (lines.length === 1 && lines[0].startsWith("## ")) {
                  return `<h2>${escapePlainText(lines[0].slice(3))}</h2>`;
                }
                if (lines.length === 1 && lines[0].startsWith("### ")) {
                  return `<h3>${escapePlainText(lines[0].slice(4))}</h3>`;
                }
                return `<p>${lines.map(escapePlainText).join("<br/>")}</p>`;
              })
              .join("");

      const html = sanitizeBlogHtml(rawHtml);

      const el = editorRef.current;
      if (el) {
        const current = el.innerHTML.trim();
        el.innerHTML = current && current !== "<br>" ? `${current}${html}` : html;
        emitChange();
      } else {
        onChange(html);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const toolbarButtons: Array<
    | { divider: true }
    | { label: string; icon: React.ReactNode; command: string; commandValue?: string; isLink?: boolean }
  > = [
    { label: "Bold", icon: <Bold className="w-3.5 h-3.5" />, command: "bold" },
    { label: "Italic", icon: <Italic className="w-3.5 h-3.5" />, command: "italic" },
    { label: "Underline", icon: <Underline className="w-3.5 h-3.5" />, command: "underline" },
    { divider: true },
    { label: "Heading 2", icon: <Heading2 className="w-3.5 h-3.5" />, command: "formatBlock", commandValue: "H2" },
    { label: "Heading 3", icon: <Heading3 className="w-3.5 h-3.5" />, command: "formatBlock", commandValue: "H3" },
    { label: "Quote", icon: <Quote className="w-3.5 h-3.5" />, command: "formatBlock", commandValue: "BLOCKQUOTE" },
    { divider: true },
    { label: "Bullet List", icon: <List className="w-3.5 h-3.5" />, command: "insertUnorderedList" },
    { label: "Numbered List", icon: <ListOrdered className="w-3.5 h-3.5" />, command: "insertOrderedList" },
    { label: "Indent", icon: <Indent className="w-3.5 h-3.5" />, command: "indent" },
    { label: "Outdent", icon: <Outdent className="w-3.5 h-3.5" />, command: "outdent" },
    { divider: true },
    { label: "Insert Link", icon: <Link2 className="w-3.5 h-3.5" />, command: "createLink", isLink: true },
    { label: "Clear Formatting", icon: <RemoveFormatting className="w-3.5 h-3.5" />, command: "removeFormat" },
  ];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a1824] overflow-hidden focus-within:border-[#0078d4] transition-colors">
      {/* Formatting Toolbar */}
      <div className="px-3 py-2 bg-[#f8fafd] dark:bg-[#102436] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {toolbarButtons.map((btn, idx) =>
            "divider" in btn ? (
              <span
                key={`div_${idx}`}
                className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1"
              />
            ) : (
              <button
                key={btn.label}
                type="button"
                onMouseDown={(e) => {
                  // Prevent editor focus loss when clicking toolbar buttons
                  e.preventDefault();
                  if (btn.isLink) {
                    handleInsertLink();
                  } else {
                    exec(btn.command, btn.commandValue);
                  }
                }}
                title={btn.label}
                aria-label={btn.label}
                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
              >
                {btn.icon}
              </button>
            ),
          )}
        </div>

        {/* Upload / Import Text Document */}
        <label
          className="w-full sm:w-auto px-3 py-1.5 rounded-lg bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center space-x-1.5 cursor-pointer transition"
          title="Import text from a .txt, .md, or .html document into the editor"
        >
          <FileUp className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
          <span>Import Text Doc (.txt / .md)</span>
          <input
            type="file"
            className="hidden"
            accept=".txt,.md,.markdown,.html,.htm"
            onChange={handleImportTextDocument}
          />
        </label>
      </div>

      {/* Editable Canvas */}
      <div className="relative">
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
          onBlur={emitChange}
          data-placeholder={placeholder}
          className="min-h-[260px] p-4 text-sm text-slate-800 dark:text-slate-100 font-body leading-relaxed outline-none
            [&:empty]:before:content-[attr(data-placeholder)] [&:empty]:before:text-slate-400
            [&_h2]:text-xl [&_h2]:font-bold [&_h2]:font-heading [&_h2]:mt-4 [&_h2]:mb-2
            [&_h3]:text-base [&_h3]:font-bold [&_h3]:font-heading [&_h3]:mt-3 [&_h3]:mb-1.5
            [&_p]:mb-2.5
            [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2 [&_ul]:space-y-1
            [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2 [&_ol]:space-y-1
            [&_blockquote]:border-l-4 [&_blockquote]:border-[#0078d4] [&_blockquote]:pl-4 [&_blockquote]:py-1 [&_blockquote]:my-3 [&_blockquote]:italic [&_blockquote]:text-slate-600 dark:[&_blockquote]:text-slate-300
            [&_a]:text-[#0078d4] dark:[&_a]:text-[#04a4ec] [&_a]:underline"
        />
      </div>
    </div>
  );
};
