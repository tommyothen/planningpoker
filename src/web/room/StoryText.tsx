import { useEffect, useRef, useState } from "react";
import { parseMarkdown, type Inline } from "../markdown.ts";
import { ChevronIcon, cn, TickIcon } from "../ui.tsx";

/**
 * The story on the table, as written in GitLab, with a link to the issue. Shown beside the table on
 * wide screens, folded under the topic on smaller ones, and inside the stories panel while it's open.
 */
export function StoryText({ body, url, linkFirst = false }: {
  body: string | null; url: string | null;
  /** Put the link above the text, where a card that scrolls still shows it. */
  linkFirst?: boolean;
}) {
  const link = url && (
    <a href={url} target="_blank" rel="noopener noreferrer" className="flex w-fit items-center gap-1.5 text-sm font-medium text-felt underline decoration-felt/50 underline-offset-[3px] hover:decoration-felt">
      <ExternalIcon />Open in GitLab
    </a>
  );
  return (
    <div className="flex flex-col gap-3">
      {linkFirst && link}
      {body && <Markdown source={body} />}
      {!linkFirst && link}
    </div>
  );
}

/** StoryText cut to a few lines with "Show all", for under the topic, where it mustn't push the table far down. */
export function FoldedStoryText({ body, url }: { body: string | null; url: string | null }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el) setLong(el.scrollHeight > el.clientHeight + 4);
  }, [body]);
  return (
    <div className="relative rounded-xl border border-line bg-paper px-4 pb-3 pt-3.5">
      <div ref={box} className={cn(!open && "max-h-32 overflow-hidden")}>
        <StoryText body={body} url={url} />
      </div>
      {long && (
        <button
          type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className={cn(
            "flex w-full items-end justify-center gap-1 pt-2 text-sm font-semibold text-felt",
            !open && "absolute inset-x-0 bottom-0 h-16 rounded-b-xl bg-linear-to-t from-paper from-45% to-paper/0 pb-2.5",
          )}
        >
          {open ? "Show less" : "Show all"}
          <span className={cn("mb-1", open && "rotate-180")}><ChevronIcon /></span>
        </button>
      )}
    </div>
  );
}

function Markdown({ source }: { source: string }) {
  return (
    <div className="flex flex-col gap-3 text-[15px] leading-6">
      {parseMarkdown(source).map((block, i) => {
        switch (block.kind) {
          case "heading":
            return <h3 key={i} className="-mb-2 text-xs font-semibold uppercase tracking-[0.05em] text-mut"><Text parts={block.text} /></h3>;
          case "paragraph":
            return <p key={i}><Text parts={block.text} /></p>;
          case "code":
            return <pre key={i} className="overflow-x-auto rounded-md bg-sand px-3 py-2 font-mono text-[13px] leading-5">{block.text}</pre>;
          case "list":
            return (
              <ul key={i} className="flex flex-col gap-1.5">
                {block.items.map((item, j) => (
                  <li key={j} className="flex gap-2.5">
                    {item.checked === null ? (
                      <span aria-hidden="true" className="mt-2.5 size-1.5 flex-none rounded-full bg-[#8f8678]" />
                    ) : (
                      <span
                        role="img" aria-label={item.checked ? "Done" : "Not done"}
                        className={cn("mt-1 flex size-4 flex-none items-center justify-center rounded border-[1.5px]", item.checked ? "border-felt bg-felt text-white" : "border-[#8f8678] bg-paper")}
                      >
                        {item.checked && <TickIcon size={11} />}
                      </span>
                    )}
                    <span><Text parts={item.text} /></span>
                  </li>
                ))}
              </ul>
            );
        }
      })}
    </div>
  );
}

function Text({ parts }: { parts: Inline[] }) {
  return parts.map((part, i) => {
    switch (part.kind) {
      case "text":
        return part.text;
      case "strong":
        return <strong key={i} className="font-semibold">{part.text}</strong>;
      case "em":
        return <em key={i}>{part.text}</em>;
      case "code":
        return <code key={i} className="rounded bg-sand px-1 font-mono text-[13px]">{part.text}</code>;
      case "link":
        return <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className="text-felt underline underline-offset-2">{part.text}</a>;
    }
  });
}

const ExternalIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
);
