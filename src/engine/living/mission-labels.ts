import type { Status } from "../../contracts/ports";
const descriptions: Record<Status, string> = {
  ineligible: "不合食谱或食物已变质",
  satisfied: "目标已达到",
  unavailable: "暂时没有可完成的路线",
  depth: "所需步骤超过 8 步",
  budget: "候选或搜索超出预算",
  moving: "正在路上",
  blocked: "同伴挡住去路，稍后再试",
  fleeing: "先躲避危险",
  completed: "这一步已完成",
  working: "还需时间，尚未扣库存",
  held: "已有指令或暂停移动",
  stale: "选择已过期",
  duplicate: "本分钟已处理",
  missing: "没找到对应的供给者",
  unseen: "不在视野内，或中间有遮挡",
  unreachable: "没有可到达的操作位置",
  distance: "还没靠近",
  closed: "未到供给时段",
  capability: "缺少需要的能力",
  unit: "单位不匹配",
  inventory: "缺少对应的库存或容量不符",
  require: "缺少前置物品",
  shortage: "库存不足",
  capacity: "没有足够空间",
  interrupted: "行动已中断",
  invalid: "行动无效",
};
export const explainPort = (s: Status) => descriptions[s];
const names = new Map(
  Object.entries({
    fetch: "取桶",
    fill: "打水",
    water: "浇树",
    wait: "等果实成熟",
    eat: "吃果实",
    shortcut: "吃现成果实",
    collect: "取用",
  }),
);
export const intentName = (id: string) => names.get(id.split("/")[0]) ?? id.split("/")[0];
