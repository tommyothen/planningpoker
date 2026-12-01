import { STORY_LIMITS } from "../../shared/protocol.ts";

/**
 * Reading stories out of GitLab's issue export (CSV) or rows copied from a spreadsheet.
 * Pure, so it's tested without a browser.
 */

export interface ImportedStory {
  /** The title as it goes on the list, led by the issue's key: "#3 Calendar page view days." */
  title: string;
  /** The issue's page, so the table can link to it. */
  url?: string;
  /** The issue's description, in Markdown. */
  body?: string;
  /** The milestone it's in, which teams use for sprints, so a host can import just the one they're planning. */
  sprint: string | null;
}

export interface Imported {
  stories: ImportedStory[];
  /** Closed issues, left out. */
  skipped: number;
}

/**
 * Splits CSV or TSV into rows of cells. Quoted cells can hold the delimiter, newlines and doubled
 * quotes, which GitLab's export uses for multi-line descriptions.
 */
export function parseDelimited(text: string, delimiter: "," | "\t"): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** A ticket key on its own, like "PROJ-142" or "#3". */
const KEY_LIKE = /^(?:#\d+|[A-Z][A-Z0-9]*-\d+)$/;
const asKey = (raw: string | undefined) => (KEY_LIKE.test(raw?.trim() ?? "") ? raw?.trim() ?? null : null);

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Stories from GitLab's issue export: its Title, led by the IID people say ("#3"; the export's ID
 * is a global number nobody uses), its Milestone, URL and Description. Closed issues are left out.
 * Also reads any table with a Title heading, like spreadsheet rows copied with their headings. Null
 * when there's no Title column, so the text can be read another way.
 */
export function readTable(source: string): Imported | null {
  // Spreadsheet apps can start a CSV with a byte-order mark, which would hide the first column's name.
  const text = source.replace(/^\uFEFF/, "");
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const [header, ...body] = parseDelimited(text, firstLine.includes("\t") ? "\t" : ",");
  const column = (name: string) => header?.findIndex((h) => h.trim().toLowerCase() === name) ?? -1;
  const title = column("title");
  if (title === -1) return null;
  const iid = column("iid");
  const state = column("state");
  const milestone = column("milestone");
  const url = column("url");
  const description = column("description");

  let skipped = 0;
  const stories = body.flatMap((row): ImportedStory[] => {
    if (row[state]?.trim().toLowerCase() === "closed") {
      skipped++;
      return [];
    }
    const name = oneLine(row[title] ?? "");
    if (!name) return [];
    const number = row[iid]?.trim();
    const link = row[url]?.trim() ?? "";
    const body = row[description]?.trim().slice(0, STORY_LIMITS.body) ?? "";
    return [{
      title: (number ? `#${number} ${name}` : name).slice(0, STORY_LIMITS.title),
      sprint: oneLine(row[milestone] ?? "") || null,
      ...(/^https:\/\/\S+$/.test(link) && link.length <= STORY_LIMITS.url && { url: link }),
      ...(body && { body }),
    }];
  });
  return { stories, skipped };
}

/**
 * Spreadsheet rows copied without their headings: the cell that looks like a ticket key leads, and
 * the longest other cell is the title.
 */
export function readRows(text: string): string[] {
  return parseDelimited(text, "\t").flatMap((cells) => {
    const keyAt = cells.findIndex((c) => asKey(c) !== null);
    const rest = cells.filter((_, i) => i !== keyAt).map(oneLine);
    const name = rest.reduce((longest, c) => (c.length > longest.length ? c : longest), "");
    if (!name) return [];
    const ref = keyAt === -1 ? null : asKey(cells[keyAt]);
    return [ref ? `${ref} ${name}` : name];
  });
}
