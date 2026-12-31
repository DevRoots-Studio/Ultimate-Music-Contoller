import { MARK_PATH } from "@umc/brand/mark.js";
import { useId } from "react";

/** The hexagon equaliser in the two greens of the brand. */
export function Logo({ className }: { className?: string }) {
  // A colour of its own, because one from a hidden logo elsewhere on the page doesn't show.
  const id = useId();
  return (
    <svg viewBox="16 16 168 168" className={className} aria-hidden>
      <linearGradient id={id}>
        <stop offset=".5" stopColor="#42F2A7" />
        <stop offset=".5" stopColor="#0DA366" />
      </linearGradient>
      <path fillRule="evenodd" d={MARK_PATH} fill={`url(#${id})`} />
    </svg>
  );
}
