// Pictograms share a 28-unit canvas so they also fit the compact landscape rail.
const pictures = {
  objects: (
    <g stroke="#327353">
      <path d="M14 17V9" />
      <path d="M14 10Q14 2 24 3Q23 12 14 10Z" fill="#88d77d" />
      <path d="M14 13Q5 15 4 6Q13 5 14 13Z" fill="#b4e983" />
      <path d="M6 17Q6 14 14 14T22 17L20 23Q19 26 14 26T8 23Z" fill="#ffce87" stroke="#996137" />
      <path d="M11 19v1m6-1v1" stroke="#594431" strokeWidth="2.1" />
    </g>
  ),
  laws: (
    <g stroke="#a05c25">
      <path d="M14 7Q9 3 2 5V22Q8 20 14 24Q20 20 26 22V5Q19 3 14 7Z" fill="#ffd276" />
      <path d="M14 7V24Q20 20 26 22V5Q19 3 14 7Z" fill="#fff1b8" />
      <path d="M18 5v10l2.5-2 2.5 1V4Z" stroke="#b74b31" fill="#f78758" strokeWidth="1.2" />
      <path d="M8 8l1.2 3.2 3 1.3-3 1.4L8 17l-1.2-3.1L4 12.5l2.8-1.3Z" stroke="none" fill="#fffdf0" />
    </g>
  ),
  events: (
    <g stroke="#85518d" fill="#edb6ee" transform="rotate(-14 14 14)">
      <ellipse cx="5" cy="10" rx="2.6" ry="3.6" />
      <ellipse cx="13.5" cy="6" rx="2.8" ry="3.8" />
      <ellipse cx="22.5" cy="10" rx="2.6" ry="3.6" />
      <path d="M6 19Q14 6 22 19C26 26 19 26 14 24C9 26 2 26 6 19Z" />
      <path d="M10 19l2-2" stroke="#fff5fa" />
    </g>
  ),
  timeline: (
    <g stroke="#376e94">
      <path d="M4 11Q0 3 6 3L11 6M17 6L22 3Q28 3 24 11" fill="#83c9ed" />
      <circle cx="14" cy="15" r="11" fill="#99dcff" />
      <circle cx="14" cy="15" r="8.4" stroke="none" fill="#fffcdf" />
      <path d="M14 9V15L18 17" strokeWidth="2.2" />
      <circle cx="14" cy="15" r="1.7" fill="#ee8b47" stroke="none" />
    </g>
  ),
  "edit-canvas": (
    <g stroke="#15776e" strokeWidth="2.2">
      <path d="M14 3v22M3 14h22M10 7l4-4 4 4M10 21l4 4 4-4M7 10l-4 4 4 4M21 10l4 4-4 4" />
      <circle cx="14" cy="14" r="4.4" fill="#8bdfbd" strokeWidth="1.7" />
    </g>
  ),
};

export type WorldTool = keyof typeof pictures;

export function WorldIcon({ tool }: { tool: WorldTool }) {
  return (
    <svg aria-hidden viewBox="0 0 28 28" width="28" height="28" className="world-icon">
      <g fill="none" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        {pictures[tool]}
      </g>
    </svg>
  );
}
