import type { ReactNode } from "react";

// Wraps every case-insensitive match of needle inside text with a shared highlight mark.
export function Highlight({ text, needle }: { text: string; needle: string }) {
  const search = needle.toLowerCase();
  if (!search) return <>{text}</>;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let start = 0;
  let at = lower.indexOf(search);
  while (at !== -1) {
    if (at > start) parts.push(text.slice(start, at));
    parts.push(
      <mark key={at} className="search-mark">
        {text.slice(at, at + search.length)}
      </mark>,
    );
    start = at + search.length;
    at = lower.indexOf(search, start);
  }
  if (!parts.length) return <>{text}</>;
  parts.push(text.slice(start));
  return <>{parts}</>;
}
