import { useSyncExternalStore } from "react";

export type Theme = "system" | "dark" | "light";

const KEY = "umc.theme";
const light = matchMedia("(prefers-color-scheme: light)");
const listeners = new Set<() => void>();

function read(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "dark" || saved === "light" ? saved : "system";
  } catch {
    // Storage can be blocked. Then the choice lasts until the page closes.
    return "system";
  }
}

let theme = read();

function show() {
  const isLight = theme === "light" || (theme === "system" && light.matches);
  document.documentElement.dataset.theme = isLight ? "light" : "dark";
}

export function setTheme(next: Theme) {
  theme = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // See above.
  }
  show();
  for (const listener of listeners) listener();
}

export function startTheme() {
  show();
  light.addEventListener("change", show);
}

export const useTheme = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => theme,
  );
