import type { Socket, WingStyle } from "../contracts/fittings";
import type { PowerBill } from "../contracts/electricity";
import { edit } from "./changes";
import { advance } from "./rules";
import { partAt, fitChanges, sockets, stateName, wingState } from "./living/fittings";
import { conditionsOf } from "./living/programs";
import { one, type Library, type World } from "./types";

// A dry run and a real edit go through the same checks. The public
// preview never exposes mutable references into the running island.
export function previewFitting(w: World, lib: Library, id: string, socket: Socket, style?: WingStyle) {
  const ops = fitChanges(w, id, socket, style ? structuredClone(style) : undefined);
  const subject = one(w, id)!;
  const label =
    subject.name +
    " · " +
    (style ? (partAt(subject, socket) ? "调整" : "安装") : "取下") +
    sockets[socket];
  const copy = structuredClone(w);
  edit(copy, lib, { origin: "control", ops, laws: [], species: [], cn: label, en: "" }, label);
  const before = partAt(subject, socket),
    installed = one(copy, id)!;
  const newLamp = ops.some((op) => op.op === "ability");
  const affected =
    w.programs
      ?.filter(
        (p) =>
          p.on &&
          (p.spec.to === id + ".lit" ||
            conditionsOf(p.spec).some((t) => t.read === id + ".lit" || t.read === id + ".offers_light")),
      )
      .map((p) => p.name) ?? [];
  const lamp = style?.drive === "light";
  const notes: string[] = [];
  if (newLamp) {
    notes.push("同时安装照明，用电优先级 5。即使以后取下翼片，灯仍会申请用电。");
  } else if (lamp) {
    notes.push("跟随现有照明，不再扣第二份电。");
    if (before?.lamp && before.lamp !== subject.port?.binding) notes.push("将重新绑定到当前这盏灯。");
  } else if (before?.lamp && subject.port?.profile.wire === "lit")
    notes.push("保留原来的照明和用电申请。");
  else notes.push("只改这件造物的装配，不改变能力、碰撞和库存。");
  if (lamp) {
    const bills: PowerBill[] = [];
    advance(copy, lib, [], undefined, undefined, undefined, bills);
    const bill = bills[0];
    const row = bill.charges.find((c) => c.port === id + ".lit");
    const simulated = partAt(installed, socket)!;
    notes.push(
      "下一分钟预计" +
        stateName[wingState(copy, installed, simulated)] +
        "，灯申请 " +
        (row?.requested ?? 0) +
        " 份电，分到 " +
        (row?.received ?? 0) +
        " 份。",
    );
    if (newLamp) {
      const original: PowerBill[] = [];
      advance(structuredClone(w), lib, [], undefined, undefined, undefined, original);
      for (const line of original[0]?.charges ?? []) {
        const next = bill.charges.find((c) => c.port === line.port);
        if (next && line.received !== next.received)
          notes.push(
            (one(w, line.port.split(".")[0])?.name ?? line.port) +
              " 得电 " +
              line.received +
              " → " +
              next.received +
              "。",
          );
      }
    }
    if (affected.length) notes.push("相关规则 · " + affected.join("、"));
    if (w.laws.some((l) => l.on)) notes.push("这座岛有脚本，预演未计入脚本影响。");
  }
  const minute = w.minute,
    serial = w.serial,
    seq = w.seq;
  return {
    notes,
    label,
    newLamp,
    confirm(current: World) {
      if (
        current !== w ||
        w.minute !== minute ||
        w.serial !== serial ||
        w.seq !== seq ||
        one(w, id) !== subject
      )
        throw Error("世界已经改变，请重新预演。");
      return structuredClone(ops);
    },
  };
}
