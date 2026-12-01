/**
 * Just enough Markdown for story descriptions from GitLab: headings, paragraphs, lists with
 * checkboxes, code blocks, bold, italics, inline code and links. It only builds data for React to
 * render as text, so HTML in a description shows as typed and never runs.
 */

export type Inline =
  | { kind: "text" | "strong" | "em" | "code"; text: string }
  | { kind: "link"; text: string; href: string };

export type Block =
  | { kind: "heading" | "paragraph"; text: Inline[] }
  | { kind: "list"; items: { checked: boolean | null; text: Inline[] }[] }
  | { kind: "code"; text: string };

const FENCE = /^\s*```/;
const HEADING = /^#{1,6}\s+(.*)$/;
/** "- item", "* item", "1. item", optionally a task: "- [ ] item", "- [x] item". */
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;

export function parseMarkdown(source: string): Block[] {
  // GitLab templates leave HTML comments as hints for whoever writes the story.
  const lines = source.replace(/<!--[\s\S]*?-->/g, "").replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: "paragraph", text: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (FENCE.test(line)) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !FENCE.test(lines[i] ?? "")) code.push(lines[i] ?? "");
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    const heading = HEADING.exec(line);
    const item = ITEM.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: "heading", text: parseInline(heading[1] ?? "") });
    } else if (item) {
      flush();
      const entry = { checked: item[1] === undefined ? null : item[1] !== " ", text: parseInline(item[2] ?? "") };
      // Items split by blank lines are still one list.
      const last = blocks.at(-1);
      if (last?.kind === "list") last.items.push(entry);
      else blocks.push({ kind: "list", items: [entry] });
    } else if (!line.trim() || RULE.test(line)) flush();
    else paragraph.push(line.trim());
  }
  flush();
  return blocks;
}

/** Bold, inline code, [links](https://…), italics, then bare links, without their trailing full stop. */
const INLINE = /(\*\*|__)(.+?)\1|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*([^*\s][^*]*?)\*|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push({ kind: "text", text: text.slice(at, m.index) });
    if (m[2] !== undefined) out.push({ kind: "strong", text: m[2] });
    else if (m[3] !== undefined) out.push({ kind: "code", text: m[3] });
    else if (m[4] !== undefined && m[5] !== undefined) out.push({ kind: "link", text: m[4], href: m[5] });
    else if (m[6] !== undefined) out.push({ kind: "em", text: m[6] });
    else if (m[7] !== undefined) out.push({ kind: "link", text: m[7], href: m[7] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}
