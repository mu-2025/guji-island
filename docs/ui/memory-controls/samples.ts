export const samples = [
  { name: "日常记录", hint: "试试更正屋顶颜色，或取消一次删除。" },
  { name: "长文本", hint: "查看较长的约定，试试在小屏幕上确认或取消删除。" },
  { name: "来源未知", hint: "第一条记录缺少来源，保留原文，不推测出处。" },
  { name: "空列表", hint: "这座示例岛上还没有记录。" },
  { name: "已暂停", hint: "从暂停状态开始，试试恢复后更正颜色。" },
  { name: "删除失败", hint: "第一次确认删除会模拟失败。原记录会保留，可以重试。" },
] as const;

export type Sample = (typeof samples)[number]["name"];
export type Color = "紫色" | "蓝色";
export type Memory = { source?: string } & (
  | { id: "M1"; kind: "偏好"; color: Color }
  | { id: "M2"; kind: "约定"; plan: string }
);

export function content(item: Memory) {
  return item.id === "M1" ? "屋顶喜欢" + item.color : item.plan;
}

export function records(sample: Sample): Memory[] {
  if (sample === "空列表") return [];
  const plan = "下次一起看日落";
  return [
    {
      id: "M1",
      kind: "偏好",
      color: "紫色",
      source: sample === "来源未知" ? undefined : "小岛 A · 第 1 天 · 玩家说过",
    },
    {
      id: "M2",
      kind: "约定",
      plan: sample === "长文本"
        ? plan + "。我们先到紫色屋顶的小屋前碰头，带上野餐垫，沿着池塘边的小路慢慢走。经过苹果树时，记得给小兔子留一个红苹果。到了海边，找一块能坐下两个人的大石头，看看云朵被染成了什么颜色。等最后一缕阳光沉进海里，再一起数一数天上亮起了几颗星。"
        : plan,
      source: "小岛 A · 第 2 天 · 对话确认",
    },
  ];
}
