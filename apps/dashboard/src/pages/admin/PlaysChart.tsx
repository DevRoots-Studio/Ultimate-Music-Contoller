import { useState } from "react";
import { count, formatNumber } from "../../lib/format";
import { type Day, lastDays, niceTop } from "../../lib/plays";
import { Button, cn } from "../../ui/basics";

const short = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("en", { dateStyle: "full", timeZone: "UTC" });

/** Songs per day as bars. The same numbers are there as a table. */
export function PlaysChart({ known }: { known: Day[] }) {
  const [asTable, setAsTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const days = lastDays(known);
  const total = days.reduce((sum, { plays }) => sum + plays, 0);
  const top = niceTop(Math.max(...days.map(({ plays }) => plays)));
  const shown = active === null ? null : days[active]!;
  return (
    <section aria-labelledby="plays">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 id="plays" className="text-lg font-semibold">
            Songs played
          </h2>
          <p className="text-muted" aria-live="polite">
            {shown
              ? `${long.format(new Date(shown.day))}: ${count(shown.plays, "song")}`
              : `${formatNumber(total)} in the last ${days.length} days`}
          </p>
        </div>
        <Button look="ghost" onClick={() => setAsTable(!asTable)}>
          {asTable ? "Show chart" : "Show table"}
        </Button>
      </div>
      {asTable ? (
        <table className="w-full text-start tabular-nums [&_td]:py-1.5 [&_th]:py-1.5 [&_th]:text-start [&_th]:font-normal">
          <thead className="text-muted">
            <tr>
              <th>Day (UTC)</th>
              <th className="text-end!">Songs</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {days.toReversed().map(({ day, plays }) => (
              <tr key={day}>
                <th scope="row">{short.format(new Date(day))}</th>
                <td className="text-end">{formatNumber(plays)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-sm text-muted tabular-nums">
          <div className="flex h-48 flex-col justify-between text-end" aria-hidden>
            {[top, top / 2, 0].map((value) => (
              <span key={value} className="-my-2.5">
                {formatNumber(value)}
              </span>
            ))}
          </div>
          <div
            className="relative h-48 border-b border-edge"
            onPointerLeave={() => setActive(null)}
          >
            <span className="absolute inset-x-0 top-0 border-t border-line" />
            <span className="absolute inset-x-0 top-1/2 border-t border-line" />
            <div className="absolute inset-0 flex">
              {days.map(({ day, plays }, index) => (
                <button
                  key={day}
                  type="button"
                  aria-label={`${long.format(new Date(day))}: ${count(plays, "song")}`}
                  onPointerEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  className={cn(
                    "flex h-full flex-1 cursor-default items-end justify-center rounded-t-sm px-px",
                    active === index && "bg-raised",
                  )}
                >
                  <span
                    className="block w-full max-w-6 rounded-t-sm bg-accent"
                    style={{ height: `${(plays / top) * 100}%` }}
                  />
                </button>
              ))}
            </div>
          </div>
          <span />
          <div className="mt-1.5 flex" aria-hidden>
            {days.map(({ day }, index) => (
              <span key={day} className="relative h-5 flex-1">
                {(days.length - 1 - index) % 4 === 0 && (
                  <span className="absolute start-1/2 -translate-x-1/2 whitespace-nowrap rtl:translate-x-1/2">
                    {short.format(new Date(day))}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
