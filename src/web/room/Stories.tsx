import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { STORY_LIMITS, type RoomView, type Story } from "../../shared/protocol.ts";
import { splitKey } from "../format.ts";
import { addStories, clearStories, editStory, estimateStory, moveStory, removeStory, requestBody, useRoom } from "../store.ts";
import { button, CardFace, CloseIcon, cn, Dialog, field, GripIcon, iconButton, LockIcon, PencilIcon, PlusIcon, primaryButton, RemoveButton } from "../ui.tsx";
import { readRows, readTable, type Imported, type ImportedStory } from "./importStories.ts";
import { amHost, hostNames } from "./roles.ts";
import { StoryText } from "./StoryText.tsx";

/**
 * The room's story list: what's being estimated now, what's up next, and what's done with its
 * estimate. Hosts add, edit, reorder and remove stories; everyone else can read along. A rail
 * beside the table on wide screens, a sheet over the room on smaller ones.
 */
export function StoriesPanel({ room, code, onClose }: { room: RoomView; code: string; onClose: () => void }) {
  const host = amHost(room);
  const current = room.stories.find((s) => s.id === room.story) ?? null;
  const upNext = room.stories.filter((s) => s.doneAt === null && s.id !== room.story);
  const done = room.stories.filter((s) => s.doneAt !== null).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const hosting = hostNames(room);

  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-40 bg-black/45 lg:hidden" />
      <aside
        aria-label="Stories"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-2xl bg-panel shadow-[0_-12px_40px_rgb(0_0_0/0.25)]",
          "lg:sticky lg:top-0 lg:z-auto lg:max-h-[calc(100dvh-60px)] lg:w-[360px] lg:flex-none lg:rounded-none lg:border-l lg:border-line lg:shadow-none",
        )}
      >
        <div className="flex flex-none items-center gap-2.5 px-5 pb-1 pt-4">
          <h2 className="font-card text-xl font-semibold tracking-tight">Stories</h2>
          {room.stories.length > 0 && <span className="text-sm text-mut">{done.length} of {room.stories.length} done</span>}
          <span className="flex-1" />
          {/* A new tab, so looking back doesn't take you away from the table. */}
          <a href={`/${code}/record`} target="_blank" rel="noopener" className="-my-2 py-2 text-sm font-medium text-link underline decoration-link/60 underline-offset-2 hover:decoration-link">History</a>
          <button type="button" aria-label="Close stories" className={iconButton} onClick={onClose}><CloseIcon /></button>
        </div>
        <div className="flex flex-col overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {room.stories.length === 0 && (
            <p className="mt-2 text-[15px] text-mut">
              {host ? "Add what you want to estimate. Each story comes up in turn, and its result is saved to it." : "No stories yet. Hosts can line them up here."}
            </p>
          )}
          {current && (
            <Section title="Now">
              {/* The story on the table opens out here, since the panel covers where it sits otherwise. */}
              <div className="rounded-lg border border-accent/40 bg-paper shadow-[inset_3px_0_0_var(--color-accent)]">
                <Row story={current} host={host} now={room.revealed ? "Revealed" : "Voting"} body={room.storyBody} />
                {(room.storyBody || current.url) && (
                  <div className="px-4 pb-3.5 pt-1">
                    <StoryText body={room.storyBody} url={current.url} />
                  </div>
                )}
              </div>
            </Section>
          )}
          {upNext.length > 0 && (
            <Section title="Up next">
              <UpNext stories={upNext} host={host} />
            </Section>
          )}
          {host ? (
            <AddStory space={STORY_LIMITS.count - room.stories.length} existing={room.stories} />
          ) : (
            room.stories.length > 0 && hosting && (
              <p className="mt-4 flex gap-2 rounded-lg bg-paper/60 px-3 py-2.5 text-[13px] text-mut">
                <span className="mt-px"><LockIcon /></span>
                <span>{hosting} {hosting.includes(" and ") ? "are" : "is"} hosting, so only hosts can change the list. Ask a host to make you one.</span>
              </p>
            )
          )}
          {done.length > 0 && (
            <Section title="Done">
              {done.map((story) => <DoneRow key={story.id} story={story} host={host} deck={room.deck.cards} />)}
            </Section>
          )}
          {host && room.stories.length > 0 && <RemoveAll count={room.stories.length} />}
        </div>
      </aside>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4 flex flex-col gap-0.5">
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-[0.06em] text-mut">{title}</h3>
      {children}
    </section>
  );
}

/** A story's title, with any ticket key ("PROJ-142") set in mono ahead of it. */
function Title({ title, strong = false }: { title: string; strong?: boolean }) {
  const { key, rest } = splitKey(title);
  return (
    <span className={cn("line-clamp-2 min-w-0 flex-1 text-[15px] leading-5", strong && "font-semibold")}>
      {key && <span className="mr-1.5 font-mono text-[13px] font-semibold text-mut">{key}</span>}
      {rest}
    </span>
  );
}

/**
 * One story. Hosts get edit and remove on hover (always on touch screens), and editing swaps the
 * title for a field: Enter saves, Escape puts it back.
 */
function Row({ story, host, now, body, grip, dragging = false, dropBefore = false }: {
  story: Story; host: boolean;
  /** Set for the story on the table: "Voting" or "Revealed". */
  now?: string;
  /** Its description, when the room already has it (the story on the table). Otherwise editing fetches it. */
  body?: string | null;
  grip?: ReactNode; dragging?: boolean; dropBefore?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div
      data-story={story.id}
      className={cn(
        "group relative flex min-h-11 items-center gap-2.5 rounded-lg py-1.5 pl-1 pr-1.5",
        now ? "pl-3" : "hover:bg-hover",
        dragging && "opacity-40",
        // Where a dragged story will land.
        dropBefore && "before:absolute before:inset-x-0 before:-top-px before:h-0.5 before:rounded-full before:bg-accent",
      )}
    >
      {grip}
      <Title title={story.title} strong={!!now} />
      {now && <span className="flex-none text-xs font-semibold text-link">{now}</span>}
      {editing && <EditStory story={story} known={body} onClose={() => setEditing(false)} />}
      {host && (
        // With a mouse they float over the end of the row on hover, so titles keep the full width.
        <span className="flex flex-none items-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100 pointer-fine:absolute pointer-fine:right-1 pointer-fine:top-1/2 pointer-fine:-translate-y-1/2 pointer-fine:rounded-md pointer-fine:bg-inherit">
          <button type="button" aria-label={`Edit ${story.title}`} title="Edit" onClick={() => setEditing(true)} className="inline-flex size-9 items-center justify-center rounded-md text-mut hover:bg-sand hover:text-ink pointer-coarse:size-11">
            <PencilIcon />
          </button>
          <RemoveButton label={`Remove ${story.title}`} onRemove={() => removeStory(story.id)} />
        </span>
      )}
    </div>
  );
}

/**
 * A story's title and description, in a dialog. The description is fetched first, unless it's the
 * story on the table, whose description the room already has. Markdown works, as it does in GitLab.
 */
function EditStory({ story, known, onClose }: { story: Story; known: string | null | undefined; onClose: () => void }) {
  const fetched = useRoom((s) => s.storyBodies[story.id]);
  useEffect(() => {
    if (known === undefined) requestBody(story.id);
  }, [known, story.id]);
  // Undefined while it's on its way.
  const body = known !== undefined ? known : fetched;
  const [title, setTitle] = useState(story.title);
  const [text, setText] = useState<string | null>(null);

  const save = (event: FormEvent) => {
    event.preventDefault();
    const next = title.replace(/\s+/g, " ").trim();
    if (!next) return;
    // Only send a description that was loaded and then changed, so a slow fetch can't wipe one.
    editStory(story.id, next, text === null ? undefined : text.trim());
    onClose();
  };
  return (
    <Dialog open onClose={onClose} label="Edit story">
      <form onSubmit={save} className="flex flex-col gap-4">
        <h2 className="font-card text-xl font-semibold">Edit story</h2>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Title
          <input autoFocus value={title} maxLength={STORY_LIMITS.title} onChange={(event) => setTitle(event.target.value)} className={cn(field, "font-normal")} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Description
          <textarea
            value={text ?? body ?? ""} disabled={body === undefined} rows={9} maxLength={STORY_LIMITS.body}
            placeholder={body === undefined ? "Loading" : "What it's for and how you'll know it's done. Markdown works: ### headings, - [ ] checklists."}
            onChange={(event) => setText(event.target.value)}
            className={cn(field, "h-auto resize-y py-2.5 font-mono text-[13px] font-normal leading-6")}
          />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className={button} onClick={onClose}>Cancel</button>
          <button type="submit" className={primaryButton}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}

/** Clears the whole list. The first press arms it for a few seconds, the second clears. */
function RemoveAll({ count }: { count: number }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <button
      type="button" onBlur={() => setArmed(false)}
      onClick={() => {
        if (!armed) return setArmed(true);
        clearStories();
        setArmed(false);
      }}
      className={cn("-my-2 mt-4 self-start py-2 text-sm font-medium underline underline-offset-2", armed ? "text-error" : "text-mut decoration-edge hover:text-ink")}
    >
      {armed ? `Yes, remove all ${count}` : "Remove all stories"}
    </button>
  );
}

/**
 * The queue. Hosts drag a story by its grip (mouse or finger) to reorder, or focus the grip and use
 * the arrow keys. A story moves to just before whichever one it's dropped on.
 */
function UpNext({ stories, host }: { stories: Story[]; host: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);

  // Which gap the pointer is nearest: 0 is before the first story, `stories.length` after the last.
  const gapAt = (y: number) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-story]") ?? [])];
    const i = rows.findIndex((row) => {
      const box = row.getBoundingClientRect();
      return y < box.top + box.height / 2;
    });
    return i === -1 ? rows.length : i;
  };
  // Dropping a story into the gap either side of itself leaves it where it was.
  const moves = (id: string, gap: number) => stories[gap]?.id !== id && stories[gap - 1]?.id !== id;
  const drop = (id: string, gap: number) => {
    if (moves(id, gap)) moveStory(id, stories[gap]?.id ?? null);
  };

  const grip = (story: Story, i: number) => (
    <button
      type="button" aria-label={`Move ${story.title}. Use the up and down arrow keys.`} title="Drag to reorder"
      className="flex h-9 w-6 flex-none cursor-grab touch-none items-center justify-center rounded text-edge hover:text-ink active:cursor-grabbing pointer-coarse:h-11"
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ id: story.id, over: gapAt(event.clientY) });
      }}
      onPointerMove={(event) => drag && setDrag({ id: story.id, over: gapAt(event.clientY) })}
      onPointerUp={() => {
        if (drag) drop(drag.id, drag.over);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === "ArrowUp" && i > 0) moveStory(story.id, stories[i - 1]?.id ?? null);
        else if (event.key === "ArrowDown" && i < stories.length - 1) moveStory(story.id, stories[i + 2]?.id ?? null);
        else return;
        event.preventDefault();
      }}
    >
      <GripIcon />
    </button>
  );

  const showGap = (gap: number) => drag !== null && drag.over === gap && moves(drag.id, gap);
  return (
    <div ref={list} className="relative flex flex-col gap-0.5">
      {stories.map((story, i) => (
        <Row
          key={story.id} story={story} host={host} grip={host ? grip(story, i) : <span className="w-1" />}
          dragging={drag?.id === story.id} dropBefore={showGap(i)}
        />
      ))}
      {showGap(stories.length) && <div className="h-0.5 rounded-full bg-accent" />}
    </div>
  );
}

/**
 * A finished story with its estimate on a little card. Hosts can press the card to change it,
 * which opens the deck right under the story.
 */
function DoneRow({ story, host, deck }: { story: Story; host: boolean; deck: readonly string[] }) {
  const [picking, setPicking] = useState(false);
  const chip = (
    <span className="flex h-[34px] min-w-[26px] items-center justify-center rounded-[4px] border border-edge bg-paper px-1 font-card text-sm font-bold text-ink">
      {story.estimate ? <CardFace card={story.estimate} size={13} /> : <span className="font-sans font-medium text-mut">–</span>}
    </span>
  );
  const pick = (estimate: string | null) => {
    estimateStory(story.id, estimate);
    setPicking(false);
  };
  return (
    <div className="flex flex-col">
      <div className="flex min-h-11 items-center gap-3 py-1 pl-1">
        {host ? (
          <button
            type="button" aria-expanded={picking} onClick={() => setPicking(!picking)}
            aria-label={`${story.estimate ? `Estimated at ${story.estimate}` : "No estimate"}. Change it`}
            className="flex-none rounded-[5px] outline-offset-2 transition-transform hover:-translate-y-px"
          >
            {chip}
          </button>
        ) : (
          <span role="img" aria-label={story.estimate ? `Estimated at ${story.estimate}` : "No estimate"} className="flex-none">{chip}</span>
        )}
        <span className="text-mut"><Title title={story.title} /></span>
      </div>
      {picking && (
        <div role="group" aria-label="Estimate" className="mb-2 ml-1 flex flex-wrap gap-1.5 rounded-lg bg-paper p-2">
          {deck.map((card) => (
            <button
              key={card} type="button" aria-pressed={card === story.estimate} onClick={() => pick(card)}
              className={cn(
                "flex h-10 min-w-8 items-center justify-center rounded-[5px] border px-1.5 font-card text-[15px] font-bold transition-colors",
                card === story.estimate ? "border-accent bg-tint text-link" : "border-edge bg-paper hover:bg-sand",
              )}
            >
              <CardFace card={card} size={14} />
            </button>
          ))}
          <button type="button" onClick={() => pick(null)} className="h-10 rounded-[5px] px-2.5 text-sm font-medium text-mut hover:bg-sand hover:text-ink">None</button>
        </div>
      )}
    </div>
  );
}

/** Strips list bullets and numbering from a pasted line: "- PROJ-1 Login" and "2) PROJ-2 Logout" both work. */
const tidy = (line: string) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/\s+/g, " ").trim();

/** Adds typed or pasted titles, trimmed to fit. */
const add = (titles: string[]) => addStories(titles.filter(Boolean).map((title) => ({ title: title.slice(0, STORY_LIMITS.title) })));

/**
 * Adds a story on Enter. Pasting several lines adds one story per line, and spreadsheet rows keep
 * just their key and title. GitLab's CSV export (pasted or imported as a file) is shown first, so a
 * host can pick the sprint before anything's added.
 */
function AddStory({ space, existing }: { space: number; existing: Story[] }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const preview = (from: string, table: string) => {
    const read = readTable(table);
    if (!read?.stories.length) return false;
    // Importing the same export again shouldn't double the list: stories already in it (by link, or title without one) stay out.
    const links = new Set(existing.map((s) => s.url));
    const titles = new Set(existing.map((s) => s.title));
    const fresh = read.stories.filter((s) => !(s.url ? links.has(s.url) : titles.has(s.title)));
    setFound({ ...read, stories: fresh, already: read.stories.length - fresh.length, from });
    setProblem(null);
    return true;
  };
  /** Adds pasted or typed titles, saying so when some won't fit. */
  const addFitting = (titles: string[]) => {
    const kept = titles.filter(Boolean);
    add(kept);
    setProblem(kept.length > space ? `Only the first ${space} fitted, as a room holds ${STORY_LIMITS.count} stories.` : null);
  };

  if (space <= 0) return <p className="mt-4 text-[13px] text-mut">That's the most stories a room can hold ({STORY_LIMITS.count}). Remove some to add more.</p>;
  if (found) {
    return (
      <ImportPreview
        found={found} space={space} onCancel={() => setFound(null)}
        onAdd={(stories) => {
          // The sprint was only for choosing; the rest goes to the room.
          addStories(stories.map(({ sprint: _, ...story }) => story));
          setFound(null);
        }}
      />
    );
  }
  return (
    <form
      className="mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        addFitting([tidy(text)]);
        setText("");
      }}
    >
      <label className="flex items-center gap-2 rounded-lg border border-dashed border-edge bg-paper/60 px-3 text-mut transition-colors focus-within:border-solid focus-within:border-accent focus-within:bg-paper focus-within:ring-3 focus-within:ring-accent/30">
        <PlusIcon />
        <input
          value={text} maxLength={STORY_LIMITS.title} placeholder="Add a story" aria-label="Add a story"
          onChange={(event) => setText(event.target.value)}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData("text");
            if (!pasted.includes("\n")) return;
            event.preventDefault();
            if (preview("what you pasted", pasted)) return;
            addFitting(pasted.includes("\t") ? readRows(pasted) : pasted.split(/\r?\n/).map(tidy));
          }}
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-mut"
        />
      </label>
      <div className="mt-2 flex items-start gap-3">
        <p className="flex-1 text-[13px] text-mut">Paste a list or spreadsheet rows to add one story per line.</p>
        {/* GitLab exports a project's issues as CSV. */}
        <label className={cn(button, "flex-none cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent")}>
          Import CSV
          <input
            type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" className="sr-only"
            onChange={async (event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              input.value = "";
              if (file && !preview(file.name, await file.text())) setProblem(`Couldn't find a Title column in ${file.name}.`);
            }}
          />
        </label>
      </div>
      {problem && <p role="alert" className="mt-1.5 text-[13px] text-error">{problem}</p>}
    </form>
  );
}

/** Option values for the sprint picker; real sprint names get a prefix so they can't clash. */
const EVERY_SPRINT = "*";
const NO_SPRINT = "-";
const sprintValue = (sprint: string | null) => (sprint === null ? NO_SPRINT : `=${sprint}`);

/** What an import found, checked before it's added: which sprint to take, and the stories that brings. */
/** What an import found: the stories not already in the list, and where they came from. */
type Found = Imported & { from: string; already: number };

function ImportPreview({ found, space, onAdd, onCancel }: {
  found: Found; space: number; onAdd: (stories: ImportedStory[]) => void; onCancel: () => void;
}) {
  const [sprint, setSprint] = useState(EVERY_SPRINT);
  const sprints = [...new Set(found.stories.map((s) => s.sprint))];
  const count = (value: string) => found.stories.filter((s) => sprintValue(s.sprint) === value).length;
  const chosen = found.stories.filter((s) => sprint === EVERY_SPRINT || sprintValue(s.sprint) === sprint);
  const adding = chosen.slice(0, space);
  return (
    <div className="mt-4 flex flex-col gap-3 rounded-xl border border-line bg-paper p-3.5">
      <div>
        <p className="truncate text-[15px] font-semibold">Import from {found.from}</p>
        <p className="text-[13px] text-mut">
          {found.stories.length === 0 && found.already > 0 ? `Nothing new: all ${found.already} are already in the list` : (
            <>
              {found.stories.length} {found.stories.length === 1 ? "story" : "stories"}
              {found.skipped > 0 && `, leaving out ${found.skipped} closed`}
              {found.already > 0 && `${found.skipped > 0 ? " and" : ", leaving out"} ${found.already} already in the list`}
            </>
          )}
        </p>
      </div>
      {sprints.length > 1 && (
        <label className="flex items-center gap-2.5 text-sm font-medium">
          Sprint
          <select value={sprint} onChange={(event) => setSprint(event.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-edge bg-paper px-2 text-sm pointer-coarse:h-11">
            <option value={EVERY_SPRINT}>All of them ({found.stories.length})</option>
            {sprints.map((s) => (
              <option key={sprintValue(s)} value={sprintValue(s)}>{s ?? "No sprint"} ({count(sprintValue(s))})</option>
            ))}
          </select>
        </label>
      )}
      <ol className="flex max-h-52 flex-col gap-1.5 overflow-y-auto">
        {adding.map((story, i) => <li key={i} className="flex"><Title title={story.title} /></li>)}
      </ol>
      {chosen.length > space && <p className="text-[13px] text-mut">Only the first {space} fit, as a room holds {STORY_LIMITS.count} stories.</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={button} onClick={onCancel}>Cancel</button>
        <button type="button" className={primaryButton} disabled={adding.length === 0} onClick={() => onAdd(adding)}>
          Add {adding.length} {adding.length === 1 ? "story" : "stories"}
        </button>
      </div>
    </div>
  );
}
