import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "../src/web/markdown.ts";

describe("parseMarkdown", () => {
  it("reads a GitLab story: headings, a paragraph and a task list, without template comments", () => {
    const source = "### Story\n\nAs a **user**, I want it.\n\n### Criteria\n<!--2 to 5-->\n\n- [ ] First\n* [x] Second\n\n- Third";
    expect(parseMarkdown(source)).toEqual([
      { kind: "heading", text: [{ kind: "text", text: "Story" }] },
      { kind: "paragraph", text: [{ kind: "text", text: "As a " }, { kind: "strong", text: "user" }, { kind: "text", text: ", I want it." }] },
      { kind: "heading", text: [{ kind: "text", text: "Criteria" }] },
      {
        kind: "list",
        items: [
          { checked: false, text: [{ kind: "text", text: "First" }] },
          { checked: true, text: [{ kind: "text", text: "Second" }] },
          { checked: null, text: [{ kind: "text", text: "Third" }] },
        ],
      },
    ]);
  });
});

describe("parseInline", () => {
  it("only links http and https, and leaves a sentence's full stop off a bare link", () => {
    expect(parseInline("See [docs](https://example.com/a) or https://example.com/b. Not [this](javascript:alert(1))")).toEqual([
      { kind: "text", text: "See " },
      { kind: "link", text: "docs", href: "https://example.com/a" },
      { kind: "text", text: " or " },
      { kind: "link", text: "https://example.com/b", href: "https://example.com/b" },
      { kind: "text", text: ". Not [this](javascript:alert(1))" },
    ]);
  });
});
