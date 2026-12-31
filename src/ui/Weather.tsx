import { Button } from "./primitives/functional";
import { CloudFog, CloudLightning, CloudRain, CloudSnow, Sun, Sunrise } from "lucide-react";
import type { Game } from "../engine/game";
import { type Sky, skies, sky, stamp } from "../engine/types";
import { section } from "./Atlas";
import { Weather } from "./controls";
export function Climate({ g }: { g: Game }) {
  const w = g.w,
    a = sky(w);
  return (
    <>
      <div className="paper">
        <div className="split">
          <Weather g={g} size={34} />
          <h2>{stamp(w.minute)}</h2>
        </div>
        <p>
          {skies[a.weather]}　{a.temperature}°C　风力 {a.wind.toFixed(1)}
        </p>
        <div className="track">
          <span style={{ width: (w.minute % 1440) / 14.4 + "%" }} />
        </div>
      </div>
      <Button
        wide
        onClick={() => {
          if (g.stepTo) g.pause();
          else {
            g.tomorrow();
            g.panel();
          }
        }}
      >
        <Sunrise size={18} />
        {g.stepTo ? "停止推演" : "推演到明早"}
      </Button>
      <p>让生态和法则逐分钟运行，到明早 8 点自动暂停。你可以随时按暂停停下来。</p>
      {section("只调整钟表")}
      <div className="options">
        {[
          [6.5, "清晨"],
          [12, "正午"],
          [18.2, "黄昏"],
          [22, "夜里"],
        ].map(([hour, t]) => (
          <button key={hour} onClick={() => g.apply("调到" + t, [{ op: "env", data: { hour } }])}>
            {t}
          </button>
        ))}
      </div>
      {section("临时改变天气")}
      <div className="choices">
        {(Object.keys(skies) as Sky[]).map((k) => {
          const Icon = {
            clear: Sun,
            rain: CloudRain,
            snow: CloudSnow,
            storm: CloudLightning,
            fog: CloudFog,
          }[k];
          return (
            <button
              key={k}
              aria-pressed={a.weather === k}
              onClick={() =>
                g.apply(
                  "天气转为" + skies[k],
                  [{ op: "env", data: { weather: k } }],
                  k === "clear" ? "Hello, sunshine!" : "Here comes the " + k + ".",
                )
              }
            >
              <Icon size={19} />
              {skies[k]}
            </button>
          );
        })}
      </div>
      {section("风力")}
      <div className="options">
        {[0, 0.4, 1, 2].map((wind, i) => (
          <button
            key={wind}
            aria-pressed={a.wind === wind}
            onClick={() => g.apply("风力变为 " + wind, [{ op: "env", data: { wind } }])}
          >
            {["无风", "微风", "劲风", "强风"][i]}
          </button>
        ))}
      </div>
      {section("温度")}
      <div className="options">
        {[-8, 8, 23, 36].map((temperature) => (
          <button
            key={temperature}
            aria-pressed={a.temperature === temperature}
            onClick={() =>
              g.apply("气温变为 " + temperature + "°C", [{ op: "env", data: { temperature } }])
            }
          >
            {temperature}°C
          </button>
        ))}
      </div>
    </>
  );
}
