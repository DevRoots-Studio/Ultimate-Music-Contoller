import { CircleAlert, CircleCheck, TriangleAlert, X } from "lucide-react";
import { createContext, type ReactNode, use, useCallback, useRef, useState } from "react";

type Tone = "success" | "warning" | "error";
type Say = (tone: Tone, text: string) => void;

const Context = createContext<Say>(() => {});
export const useToast = () => use(Context);

const LOOK = {
  success: { icon: CircleCheck, color: "text-brand", ms: 4_000 },
  warning: { icon: TriangleAlert, color: "text-warn", ms: 10_000 },
  error: { icon: CircleAlert, color: "text-bad", ms: 10_000 },
};

/** Short messages about what just happened. Screen readers hear them too. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; tone: Tone; text: string }[]>([]);
  const next = useRef(0);
  const remove = useCallback(
    (id: number) => setItems((list) => list.filter((item) => item.id !== id)),
    [],
  );
  const say = useCallback<Say>(
    (tone, text) => {
      const id = (next.current += 1);
      setItems((list) => [
        ...list.filter((item) => item.text !== text).slice(-2),
        { id, tone, text },
      ]);
      setTimeout(() => remove(id), LOOK[tone].ms);
    },
    [remove],
  );
  return (
    <Context value={say}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:end-6 sm:items-end"
      >
        {items.map(({ id, tone, text }) => {
          const { icon: Icon, color } = LOOK[tone];
          return (
            <div
              key={id}
              className="appear pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-lg border border-line bg-raised px-4 py-3 shadow-xl sm:w-auto"
            >
              <Icon className={`mt-0.5 size-5 shrink-0 ${color}`} aria-hidden />
              <p className="min-w-0 break-words">{text}</p>
              <button
                type="button"
                onClick={() => remove(id)}
                aria-label="Close message"
                className="-me-1 rounded-sm p-1 text-muted hover:text-text"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </Context>
  );
}
