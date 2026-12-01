import { useEffect, useRef } from "react";
import { formatWhen, historyCsv, roundResult, tally } from "../format.ts";
import { useRoom } from "../store.ts";
import { button, CardFace, CloseIcon, cn, download, iconButton } from "../ui.tsx";

/** Past rounds in this room, newest first. Signed-in players only (the server checks). */
export function HistoryPanel({ code, onClose }: { code: string; onClose: () => void }) {
  const history = useRoom((s) => s.history);
  const panel = useRef<HTMLElement>(null);
  // Below desktop widths the panel opens under the room, so bring it into view.
  useEffect(() => {
    if (!matchMedia("(min-width: 1024px)").matches) panel.current?.scrollIntoView({ block: "start" });
  }, []);
  const exportCsv = () => {
    if (!history) return;
    const day = new Date().toISOString().slice(0, 10);
    download(`planning-poker-${code}-${day}.csv`, historyCsv(history), "text/csv;charset=utf-8");
  };

  return (
    <aside ref={panel} className="flex flex-col gap-1.5 border-t border-line bg-[#eee9df] p-5 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-60px)] lg:w-[320px] lg:flex-none lg:overflow-y-auto lg:border-l lg:border-t-0">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <h2 className="font-card text-lg font-semibold">History</h2>
        <div className="flex gap-2">
          <button type="button" className={button} disabled={!history?.length} onClick={exportCsv}>Export CSV</button>
          <button type="button" aria-label="Close history" className={iconButton} onClick={onClose}><CloseIcon /></button>
        </div>
      </div>
      {history === null ? (
        <p className="text-sm text-mut">Loading</p>
      ) : history.length === 0 ? (
        <p className="text-sm text-mut">Revealed rounds land here.</p>
      ) : (
        <ol>
          {history.map((round, i) => {
            const { label, value, agreed, average } = roundResult(round);
            return (
              <li key={`${round.at}-${i}`} className="flex flex-col gap-1.5 border-t border-line py-3">
                <span className={cn("line-clamp-2 text-[15px] font-semibold leading-5", !round.topic && "text-mut")}>{round.topic || "Untitled round"}</span>
                <span className={cn("text-sm", agreed ? "text-felt" : "text-ink")}>
                  <span className="font-semibold">{label}</span> {value && <b className="font-bold">{value}</b>}
                  {average && <span className="text-mut"> · average {average}</span>}
                </span>
                {/* The votes as little cards, like the table's breakdown, then when it was revealed. */}
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-mut">
                  {tally(round.votes.map((v) => v.card)).map(([card, n]) => (
                    <span key={card} className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "flex h-8 min-w-6 items-center justify-center rounded-[4px] px-1 font-card text-sm font-bold text-ink shadow-[0_1px_1px_rgb(29_27_24/0.08)]",
                          agreed ? "border-2 border-[#9a6f0e] bg-[#fffbeb]" : "border border-[#9e9588] bg-paper",
                        )}
                      >
                        <CardFace card={card} size={13} />
                      </span>
                      <span className="tabular-nums" aria-label={`${n} ${n === 1 ? "vote" : "votes"}`}>×{n}</span>
                    </span>
                  ))}
                </span>
                {/* Who played what, folded away until someone asks. */}
                <details className="group text-sm text-mut">
                  <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1.5 tabular-nums marker:hidden">
                    {formatWhen(round.at)} · <span className="font-medium text-ink underline decoration-[#8f8678] underline-offset-2 group-open:no-underline">Who voted what</span>
                  </summary>
                  <span className="mt-1 block leading-6 text-ink">
                    {round.votes.map((v) => `${v.name.split(" ")[0]} ${v.card}`).join(" · ")}
                  </span>
                </details>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
