import { useEffect, useRef, useState } from "react";
import { setTopic } from "../store.ts";
import { cn, PencilIcon } from "../ui.tsx";

/** Set while a Topic is on screen: empties it and puts the cursor in, ready for the next ticket. */
let startNext: (() => void) | null = null;

/** Clears the topic field locally and focuses it. The room's topic is cleared separately. */
export const editNextTopic = () => startNext?.();

/**
 * The shared topic. Hosts edit it in place: sent when you leave the field or press Enter, not on every
 * keystroke. Everyone else just reads it. Once the cards are up an empty topic reads "Untitled round"
 * rather than asking a question nobody answered.
 */
export function Topic({ topic, revealed, canEdit }: { topic: string; revealed: boolean; canEdit: boolean }) {
  const [draft, setDraft] = useState(topic);
  const editing = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    startNext = () => {
      setDraft("");
      input.current?.focus();
    };
    return () => {
      startNext = null;
    };
  }, []);

  // Someone else changed it: follow along unless you're mid-edit.
  useEffect(() => {
    if (!editing.current) setDraft(topic);
  }, [topic]);

  const commit = () => {
    editing.current = false;
    const next = draft.replace(/\s+/g, " ").trim();
    if (next !== topic) setTopic(next);
    setDraft(next);
  };

  if (!canEdit) {
    return (
      <div className="mx-auto flex min-h-11 w-full max-w-[680px] justify-center">
        <h1 className={cn("pb-1.5 pt-1 text-center font-card text-[21px] font-semibold leading-tight tracking-tight text-balance md:text-[28px]", !topic && "font-medium text-mut")}>
          {topic || (revealed ? "Untitled round" : "No topic yet")}
        </h1>
      </div>
    );
  }

  // Sized to its text where the browser can (`field-sizing`), so the pencil sits right beside the words and
  // a long ticket title wraps instead of running off a phone screen.
  return (
    <label className="group mx-auto flex min-h-11 w-full max-w-[680px] justify-center">
      <span
        className={cn(
          "flex max-w-full items-end gap-2 border-b pb-1.5 transition-colors group-hover:border-[#b0a696] group-focus-within:border-felt group-focus-within:outline-2 group-focus-within:outline-offset-4 group-focus-within:outline-felt",
          // Empty, a dashed line says "write here"; with a topic it's a faint rule that darkens on hover.
          draft ? "border-[#8f8678]" : "border-dashed border-[#756b5e]",
        )}
      >
        <textarea
          ref={input}
          id="topic"
          aria-label="Topic"
          rows={1}
          value={draft}
          maxLength={200}
          placeholder={revealed ? "Untitled round" : "What are we estimating?"}
          onFocus={() => (editing.current = true)}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            // One line of text in spirit: Enter saves rather than starting a new line.
            if (event.key !== "Enter") return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
          className="w-full min-w-0 max-w-full resize-none bg-transparent pt-1 text-center font-card text-[21px] font-semibold leading-tight tracking-tight outline-none [field-sizing:content] placeholder:font-medium placeholder:text-[#57514a] supports-[field-sizing:content]:w-auto md:text-[28px]"
        />
        {/* Says "you can change this" without a label taking up a line. */}
        <span className="mb-1 flex-none text-[#3d3934] transition-colors group-hover:text-ink"><PencilIcon /></span>
      </span>
    </label>
  );
}
