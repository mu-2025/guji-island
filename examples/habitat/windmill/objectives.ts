import { clock } from "../../../src/engine/types";
import { dusk, length, readings } from "./scenario";
import type { Round } from "./retry";

export const goals = [
  { name: "守住晚餐", deadline: 22, minimum: 40, automatic: false },
  { name: "准点开饭", deadline: 19, minimum: 52, automatic: false },
  { name: "一条法则", deadline: 17, minimum: 48, automatic: true },
];
export function score(round: Round, choice: number) {
  const goal = goals[choice] ?? goals[0];
  const v = readings(round.night),
    deadline = dusk + goal.deadline;
  const finished = v.elapsed >= length;
  const onTime = v.arrived !== undefined && v.arrived <= deadline;
  const tooLate = v.arrived === undefined ? v.elapsed >= goal.deadline : !onTime;
  const enough = v.fresh >= goal.minimum;
  const touched = round.actions.some((a) => a.minute > dusk);
  // A timed rule may have expired by the end. Count the opening frame,
  // not the number of devices or rules still switched on at the finish.
  const opening = round.records[0]?.before.world ?? round.night.world;
  const rules = opening.programs?.filter((p) => p.on && p.kind === "relate").length ?? 0;
  const ready = !goal.automatic || (!touched && rules === 1);
  const passed = !!(finished && onTime && enough && ready);
  const problem =
    !ready && goal.automatic
      ? touched
        ? "开始后动过配电或法则，重置后再试。"
        : rules > 1
          ? "开局只启用一条法则，请先停用多余的法则。"
          : v.elapsed > 0
            ? "本轮没有开局法则，重置后再试。"
            : "先选配电顺序，再到「编辑法则」写一句话。开始后自动运行。"
      : tooLate
        ? "小熊没赶上时间，试试给路灯多留一点电。"
        : !enough
          ? "鲜度低于目标，查看第一笔损失，试着从那里改一次。"
          : onTime
            ? "小熊按时到家了，还要把鲜度保到最后。"
            : "路灯亮时小熊走得更快。冷藏箱每停 1 分钟，鲜度下降 4 个百分点。";
  return {
    goal,
    finished,
    onTime,
    tooLate,
    enough,
    ready,
    passed,
    deadline,
    target:
      "让小熊最晚 " +
      clock(deadline) +
      " 到家，到 " +
      clock(dusk + length) +
      " 时鲜鱼至少保留 " +
      goal.minimum +
      "% 鲜度。",
    feedback: passed ? "两个目标都完成了。" : problem,
  };
}
