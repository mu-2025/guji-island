import React from "react";
import { attr, one, dice } from "../../../src/engine/types";
import { readings } from "./scenario";
import art from "../art.svg?raw";

const random = dice(783);
const sky = Array.from({ length: 93 }, (_, i) => (
  <circle
    key={i}
    cx={random() * 880}
    cy={random() * 195}
    r={0.5 + random() * 1.5}
    opacity={0.35 + random() * 0.65}
  />
));
const grass = Array.from({ length: 104 }, (_, i) => (
  <path key={i} d="M-5 -2L0 2 3 -4" transform={`translate(${random() * 880} ${228 + random() * 200})`} />
));
const output = (w, key) => w.circuit.loads.find((l) => l.field === key);
function Rotor({ angle }) {
  return (
    <g transform="translate(178 175)">
      <ellipse cy="93" rx="79" ry="15" fill="#102746" opacity=".45" />
      <path d="M-23 0L-44 84Q-2 105 45 84L24 0" fill="#dbcca3" stroke="#402f42" strokeWidth="4" />
      <path d="M11 0L15 92L42 84 23 0" fill="#a27669" />
      <path
        d="M-38 5L-15 -24Q0 -39 15 -24L38 5Q0 13 -38 5"
        fill="#d96453"
        stroke="#512f48"
        strokeWidth="4"
      />
      <path d="M-13 91V67a13 13 0 0 1 26 0V91" fill="#5d4144" />
      <path d="M-14 75H14" stroke="#a56848" strokeWidth="4" />
      <circle cy="31" r="9" fill="#ffcf68" stroke="#613d42" strokeWidth="4" />
      <g className="sails" style={{ transform: `rotate(${angle}deg)` }}>
        {[0, 90, 180, 270].map((deg) => (
          <g key={deg} transform={`rotate(${deg})`}>
            <path
              d="M0 -18L0 -81L-22 -81Q-28 -81 -24 -71L-10 -18Z"
              fill="#fff0c6"
              stroke="#543c45"
              strokeWidth="3"
            />
            <path d="M-5 -67H-23M-5 -51H-19M-5 -35H-15" stroke="#ce9264" strokeWidth="3" />
            <path d="M0 0V-85" stroke="#804e3c" strokeWidth="6" strokeLinecap="round" />
          </g>
        ))}
        <circle r="12" fill="#f2a55f" stroke="#653b40" strokeWidth="4" />
      </g>
    </g>
  );
}

function Cabin() {
  return (
    <g transform="translate(742 217)" stroke="#442e42" strokeWidth="4" strokeLinejoin="round">
      <ellipse cy="64" rx="97" ry="20" stroke="none" fill="#102746" opacity=".48" />
      <path d="M30 -38V-83H49V-18" fill="#9d6963" />
      <rect x="26" y="-86" width="27" height="10" rx="3" fill="#ca8171" />
      <path d="M-67 -7V60Q0 79 67 60V-7L0 -57Z" fill="#ffd785" />
      <path d="M25 -23V65L67 59V-6Z" fill="#c78b6c" stroke="none" />
      <path d="M-83 0Q-35 -78 0 -77T83 0Q80 10 67 6L0 -39 -66 5Q-77 10 -83 0Z" fill="#db5a48" />
      <path
        d="M-65 -13Q-25 -68 -1 -65"
        fill="none"
        stroke="#fb9761"
        strokeLinecap="round"
        strokeWidth="7"
      />
      <path d="M-51 64V24a21 21 0 0 1 42 0V67" fill="#965646" />
      <circle cx="-19" cy="39" r="4" fill="#ffca62" strokeWidth="1" />
      <rect x="10" y="8" width="41" height="33" rx="7" fill="#ffdf6a" />
      <path d="M30 8V41M10 25H51" strokeWidth="3" />
      <circle cy="-14" r="9" fill="#ffdf6a" />
      <circle cx="29" cy="22" r="78" stroke="none" fill="url(#warmLight)" />
    </g>
  );
}

// No wall clock or allocation logic here. All animation targets are world facts.
export function NightScene({ night, angle }) {
  const w = night.world;
  const lit = attr(one(w, "post"), "lit") === true;
  const cold = attr(one(w, "catch"), "chilled") === true;
  const { distance, fresh } = readings(night);
  const x = 706 - Math.min(12, distance) * 50;
  const lamp = output(w, "lit");
  const ice = output(w, "chilled");
  return (
    <svg
      className="night-scene"
      viewBox="0 0 880 426"
      role="img"
      aria-label={`小熊离家 ${distance.toFixed(1)} 格，路灯${lit ? "亮" : "灭"}，冷藏${cold ? "运行" : "停止"}`}
    >
      <defs dangerouslySetInnerHTML={{ __html: art }} />
      <defs>
        <linearGradient id="evening" x2="0" y2="1">
          <stop stopColor="#132955" />
          <stop offset=".44" stopColor="#69619c" />
          <stop offset=".72" stopColor="#e49480" />
        </linearGradient>
        <linearGradient id="meadow" x2="0" y2="1">
          <stop stopColor="#367374" />
          <stop offset="1" stopColor="#144653" />
        </linearGradient>
        <radialGradient id="warmLight">
          <stop stopColor="#ffde80" stopOpacity=".78" />
          <stop offset="1" stopColor="#ffc35a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="frost">
          <stop stopColor="#77f6fc" />
          <stop offset="1" stopColor="#8dfaff" stopOpacity="0" />
        </radialGradient>
        <g id="fir">
          <rect x="-4" y="-14" width="8" height="18" rx="3" fill="#302e49" />
          <path
            d="M-26 -14Q-35 -17 -15 -37Q-27 -37 -13 -54Q-21 -56 0 -85Q21 -56 13 -54Q27 -37 15 -37Q35 -17 26 -14Q0 -5 -26 -14"
            fill="currentColor"
          />
          <path d="M-19 -21L0 -30 -9 -29L-2 -43 -14 -33" fill="#599495" opacity=".45" />
        </g>
      </defs>
      <rect width="880" height="426" fill="url(#evening)" />
      <g fill="#ffedc4">{sky}</g>
      <circle cx="595" cy="84" r="91" fill="url(#warmLight)" opacity=".45" />
      <path d="M609 55A32 32 0 1 0 620 103A28 28 0 0 1 609 55Z" fill="#fff0b8" />
      <g stroke="#ffe7ab" strokeWidth="2.3" strokeLinecap="round">
        <path d="M537 86h10m-5-5v10M312 121h9m-4.5-4.5v9M798 81h8m-4-4v8" />
      </g>
      <path d="M0 198Q96 79 214 175T400 176T626 172Q693 110 880 150V280H0" fill="#3a4670" />
      <path d="M0 190Q120 250 259 179T463 211T751 179T880 150V290H0" fill="#223c5f" />
      <g color="#17394c">
        {Array.from({ length: 27 }, (_, i) => (
          <use
            key={i}
            href="#fir"
            transform={`translate(${i * 35} 229) scale(${0.42 + ((i * 7) % 11) * 0.052})`}
          />
        ))}
      </g>
      <path d="M0 243Q233 196 454 224T880 213V426H0Z" fill="url(#meadow)" />
      <g stroke="#78afa0" strokeWidth="3" fill="none" opacity=".42">
        {grass}
      </g>
      <g color="#17525c">
        {[
          [30, 269, 1.8],
          [86, 249, 1.1],
          [269, 247, 0.9],
          [305, 244, 1.3],
          [466, 247, 1.15],
          [501, 236, 0.78],
          [637, 257, 1.4],
          [845, 240, 1.6],
          [882, 265, 1.9],
        ].map(([x, y, s]) => (
          <use key={x} href="#fir" transform={`translate(${x} ${y}) scale(${s})`} />
        ))}
      </g>
      <path
        d="M-30 344C121 302 251 356 460 327S650 349 727 270"
        fill="none"
        stroke="#a78677"
        strokeWidth="44"
      />
      <path
        d="M-30 340C121 298 251 352 460 323S650 345 727 266"
        fill="none"
        stroke="#dabb8a"
        strokeWidth="36"
      />
      <path
        d="M-30 340C121 298 251 352 460 323S650 345 727 266"
        fill="none"
        stroke="#ac825e"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="6 44"
        opacity=".62"
      />
      <Rotor angle={angle} />
      <Cabin />
      <g fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray="5 9">
        {lamp.connected && <path d="M213 259Q283 285 371 279" stroke={lit ? "#ffdf79" : "#95bdb1"} />}
        {ice.connected && <path d="M213 257Q312 203 526 265" stroke={cold ? "#8ffaff" : "#95bdb1"} />}
      </g>
      <g transform="translate(380 225)">
        {lit && (
          <>
            <ellipse cy="102" rx="215" ry="62" fill="url(#warmLight)" />
            <path d="M-18 0L-127 102Q-20 129 132 102L18 0" fill="#ffe576" opacity=".19" />
            <circle r="119" fill="url(#warmLight)" />
          </>
        )}
        <ellipse cy="63" rx="32" ry="7" fill="#183e49" opacity=".54" />
        <use href="#lamp" color={lit ? "#ffec86" : "#7886ac"} transform="scale(2.25)" />
        {lit && <circle r="45" fill="url(#warmLight)" />}
        {lamp.device === "beacon" && (
          <path d="M0 -63V-103L40 -89 0 -75" fill="#ff8066" stroke="#4e3a45" strokeWidth="3" />
        )}
      </g>
      <g transform="translate(558 247)" stroke="#263d57" strokeWidth="4">
        {cold && <circle r="86" fill="url(#frost)" stroke="none" opacity=".66" />}
        <ellipse cy="38" rx="59" ry="11" fill="#143c46" opacity=".53" stroke="none" />
        <rect
          x="-43"
          y="-31"
          width="86"
          height="66"
          rx="12"
          fill={ice.device === "locker" ? "#a990de" : "#78b2d4"}
        />
        <rect x="-47" y="-42" width="94" height="22" rx="8" fill={cold ? "#afffff" : "#b7ccdb"} />
        <circle cx="32" cy="-31" r="5" stroke="none" fill={cold ? "#00a89e" : "#62728a"} />
        <use href="#fish" transform="translate(0 7) scale(1.13)" opacity={fresh ? 1 : 0.38} />
        {cold && <use href="#fridge" transform="translate(42 12) scale(.83)" />}
      </g>
      <g
        className="homeward"
        style={{
          transform: `translate(${x}px, ${315 + Math.sin((x - 210) / 84) * 9 - Math.max(0, x - 635) * 0.49}px)`,
        }}
      >
        <use href="#bear" transform="scale(-1.36 1.36)" />
      </g>
      <g color="#123945">
        {[
          [2, 434, 1.69],
          [53, 454, 1.2],
          [254, 454, 0.95],
          [628, 452, 1.1],
          [797, 428, 1.6],
          [855, 445, 2.25],
          [882, 435, 1.35],
        ].map(([x, y, s]) => (
          <use key={x} href="#fir" transform={`translate(${x} ${y}) scale(${s})`} />
        ))}
      </g>
    </svg>
  );
}
