"use client";

import { useState } from "react";
import { addTag, removeTag } from "./form";
import { chipClass, inputClass, inputShellClass } from "./ui";

interface TagInputProps {
  id: string;
  tags: string[];
  placeholder: string;
  onChange: (tags: string[]) => void;
}

/** Free-form tag list: type and press Enter (or comma) to add, click × to remove. */
export function TagInput({ id, tags, placeholder, onChange }: TagInputProps) {
  const [draft, setDraft] = useState("");

  const commit = () => {
    const next = addTag(tags, draft);
    if (next !== tags) onChange(next);
    setDraft("");
  };

  return (
    <div>
      <div className={inputShellClass}>
        <input
          id={id}
          className={inputClass}
          value={draft}
          placeholder={placeholder}
          onChange={(event) => {
            const value = event.target.value;
            if (value.includes(",")) {
              const next = addTag(tags, value.replace(/,/g, ""));
              if (next !== tags) onChange(next);
              setDraft("");
            } else {
              setDraft(value);
            }
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            commit();
          }}
          onBlur={commit}
        />
      </div>

      {tags.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-[7px]">
          {tags.map((tag) => (
            <li key={tag}>
              <span className={`${chipClass} gap-1.5 border-teal bg-teal-soft text-teal`}>
                {tag}
                <button
                  type="button"
                  onClick={() => onChange(removeTag(tags, tag))}
                  className="cursor-pointer text-[11px] leading-none text-teal/70 transition hover:text-coral"
                  aria-label={`Remove ${tag}`}
                >
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
