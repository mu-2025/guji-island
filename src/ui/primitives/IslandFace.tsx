export function IslandFace({ awake, calm }: { awake: boolean; calm?: boolean }) {
  return (
    <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
      <path
        d="M4 12 Q2 4 5 3 Q7 2 11 6 Q14 5 17 6 Q22 1 24 4 Q26 6 24 12 C29 26 1 26 4 12Z"
        fill={awake ? "#ffbf56" : "#faf8e9"}
        stroke={awake ? "#b06927" : "#7f9388"}
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <ellipse cx="14" cy="16.3" rx="8.6" ry="5.9" fill="#fffbeb" />
      {awake ? (
        <g fill="#4b4232">
          <ellipse cx="10" cy="13.6" rx="1.15" ry="1.65" />
          <ellipse cx="18" cy="13.6" rx="1.15" ry="1.65" />
        </g>
      ) : (
        <path d="M8 14q1.7 2 3.3 0m5.4 0q1.7 2 3.3 0" fill="none" stroke="#58685a"
          strokeWidth="1.3" strokeLinecap="round" />
      )}
      <path d={awake && !calm ? "M12.4 16q1.6 2.5 3.2 0" : "M13.1 17h1.8"} stroke="#5b4837"
        strokeWidth="1.25" strokeLinecap="round" fill="none" />
    </svg>
  );
}
