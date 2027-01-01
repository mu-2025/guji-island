// Decorative scenery for the sample page. The illustrations don't load the game renderer.
export function Coast() {
  return (
    <div className="coast" aria-hidden="true">
      <svg viewBox="0 0 500 180" preserveAspectRatio="none">
        <circle cx="381" cy="80" r="59" fill="#ffe6a1" opacity=".48" />
        <circle cx="381" cy="80" r="45" fill="#fff1af" />
        <path fill="#fffef6" d="M12 84q4-14 19-12a25 25 0 0 1 47-4q20-2 25 16Zm369-24q6-12 19-10a19 19 0 0 1 36 1q14-1 18 9Z" />
        <path fill="none" stroke="#629f94" strokeWidth="2.5" strokeLinecap="round" d="M112 42q9-1 13 6 3-9 12-10m6 22q6-1 9 4 3-6 8-7" />
        <path fill="#86cfc0" d="M34 124q29-29 68-18 17-29 49-24 33-43 99 7 45-10 77 29 40-22 72-14 34-38 63-19 13-17 38-23v80H34Z" />
        <path fill="#63bdba" d="M302 127q68-37 115-10 36-30 83-17v40H302Z" />
        <path fill="#88dcd6" d="M0 123h500v57H0Z" />
        <path stroke="#d4f8e9" strokeWidth="3" strokeLinecap="round" d="M52 133h70m-18 10h66m189-13h58m-48 8h23m-18 9h35m-9-9h4" />
        <path fill="#b3da85" d="M0 161q58-16 127-8 63-40 124-18l82 26q91 2 167-20v39H0Z" />
        <path fill="#6ab994" d="M38 180q3-26 38-25 10-30 46-23 17-34 65-1l29 49Zm331 0q-2-28 29-23 6-21 37-17 19-40 65-25v65Z" />
        <path fill="#439f82" d="M70 180q13-20 33-15 14-24 42-12 10-12 40-10l52 37Zm317 0q8-19 35-12 11-27 42-17 14-23 36-20v49Z" />
      </svg>
      <img src="/guji.png" alt="" />
    </div>
  );
}

export function Roof({ blue }: { blue: boolean }) {
  return (
    <svg viewBox="0 0 80 80" aria-hidden="true" className="stamp">
      <rect width="80" height="80" rx="23" fill={blue ? "#deefff" : "#eee7ff"} />
      <ellipse cx="40" cy="62" rx="28" ry="4" fill={blue ? "#bed8ed" : "#d7cbef"} />
      <path fill="#84c49c" d="M12 61q-5-12 6-12c6-11 13 1 11 12Zm42 0q-5-17 6-14 12-4 10 14Z" />
      <rect x="21" y="35" width="38" height="27" rx="5" fill="#fff7d6" />
      <path fill="#f7d99a" d="M21 38h38v9H21Z" />
      <path fill={blue ? "#3567b2" : "#7850ab"} d="M13 39Q31 29 36 17q4-7 8 0 8 13 23 22v3q0 7-10 2-6 5-12 0-5 5-11 0-6 5-12 0-9 5-9-2Z" />
      <path fill={blue ? "#629cf1" : "#ac82e6"} d="M13 39q13-8 22-23 5-8 10 0 9 15 22 23-3 6-10 2-6 5-12 0-5 5-11 0-6 5-12 0-6 4-9-2Z" />
      <path fill="#fff" opacity=".4" d="M23 37q8-7 14-18-3 13-9 18Z" />
      <path fill="#bb7749" d="M33 62v-9a7 7 0 1 1 14 0v9Z" />
      <circle cx="43" cy="56" r="1.5" fill="#ffde96" />
      <circle cx="40" cy="31" r="5" fill="#ffcf77" stroke="white" strokeWidth="2" />
    </svg>
  );
}

export function Sunset() {
  return (
    <svg viewBox="0 0 80 80" aria-hidden="true" className="stamp">
      <rect width="80" height="80" rx="23" fill="#ffedc9" />
      <circle cx="40" cy="43" r="23" fill="#ffdb93" />
      <circle cx="40" cy="43" r="16" fill="#ff9450" />
      <path stroke="#d3783d" strokeWidth="2.5" strokeLinecap="round" fill="none" d="M17 22q5-1 8 4 2-6 7-7m17-4q4 0 6 4 1-4 5-5" />
      <path fill="#ffc474" d="M12 44h56v9l-5 9-12 6H30l-12-5-6-10Z" />
      <path stroke="#f28546" strokeWidth="3" strokeLinecap="round" d="M11 44h58m-43 8h29m-23 7h16m-12 6h7" />
      <path stroke="#fffbe4" strokeWidth="3" strokeLinecap="round" d="M33 48h13m-8 7h6" />
    </svg>
  );
}
