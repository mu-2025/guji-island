import { useState, type ReactNode } from "react";
import { Chevron } from "./Atlas";

type Item = { title: string; body: ReactNode };
type Group = { id: string; title: string; hint: string; items: Item[] };

function groups(full: boolean): Group[] {
  const list: Group[] = [
    {
      id: "help-start",
      title: "开始玩 · 不用配置 AI",
      hint: "输入第一句、选中物体、转动视角",
      items: [
        {
          title: "叫来星空鲸",
          body: full ? (
            <>输入 <em>Add a sky whale.</em> 再点箭头发送。</>
          ) : (
            <>输入 <em>Add a sky whale.</em> 再点箭头发送。也可在「英语助手 → 灵感」选，没看到就展开「更多指令」。</>
          ),
        },
        {
          title: "让树长大",
          body: <>点树，核对名字。输入 <em>Make it bigger.</em> 再发送。点名字看详情，再点树可轻触。</>,
        },
        {
          title: "看看四周",
          body: "点空白处取消选择，拖动转视角，双指或滚轮缩放。沉浸模式点原处退出。",
        },
      ],
    },
    {
      id: "help-build",
      title: "造物与编辑",
      hint: "造物库、组合、移动与能力",
      items: [
        {
          title: "造物库与组合",
          body: "万物 → 从造物库添加：「内置」选单件，「组合」让几个造物一起行动，都能离线使用。",
        },
        {
          title: "移动与锁定",
          body: "点「编辑」拖动物体或名字，按住 Shift 或拖 ↕ 调高度，Esc 取消，点「完成」退出；详情里可锁定位置，暂停行走、跟随和法则位移。",
        },
        {
          title: "能力与传动",
          body: "物体详情里可调整能力与传动：供给时段、库存和用电优先级。",
        },
        {
          title: "果园",
          body: "带地块的造物在详情里有果园，可采收、留种，并查看清晨对照与收支。",
        },
      ],
    },
    {
      id: "help-rules",
      title: "法则与目标",
      hint: "口令、基础生态、目标与玩法包",
      items: [
        {
          title: "法则",
          body: "在「法则」里打字或听写一句话，先看看会发生什么，再确认记下。点开记录可改写或移除。手动编辑在「高级设置」里。",
        },
        {
          title: "基础生态",
          body: "在「法则 → 高级设置 → 基础生态」选择是否让天气变化、草木生长。",
        },
        {
          title: "口令",
          body: "也可以用英语约定动作口令，成功登记后直接说或点文字即可触发。",
        },
        {
          title: "本岛目标",
          body: "在「法则 → 高级设置」里设定观察时长与目标（如明早保留几株结果树），到点自动暂停并显示达成情况。",
        },
        {
          title: "玩法包",
          body: "在「法则 → 高级设置」或造物库的「组合」里选玩法包，指定对象后添加到当前世界。",
        },
        {
          title: "暂停时",
          body: "时间类效果会等播放后再执行。",
        },
      ],
    },
    {
      id: "help-time",
      title: "时间、天气与足迹",
      hint: "时钟、倍速、推演、足迹与时光",
      items: [
        {
          title: "时间",
          body: "点顶部时钟打开时间与天气，可切到清晨、正午、黄昏或夜里；也能临时改变天气、风力（无风到强风）和温度。",
        },
        {
          title: "推演与倍速",
          body: (
            <>
              可推演到明早 8 点自动暂停，也能随时暂停或切换 1 / 5 / 20 倍速；也可以说 <em>Make it rain.</em>、
              <em>Make it sunny.</em>、<em>Make it night.</em> 或 <em>Next day.</em>
            </>
          ),
        },
        {
          title: "足迹",
          body: "点「足迹」查看岛上发生的事、原因和手动操作，支持搜索。",
        },
        {
          title: "时光",
          body: "点「时光」回到过去，或从某一时刻分出新世界。",
        },
      ],
    },
    {
      id: "help-film",
      title: "回放与短片",
      hint: "回看创作、录短片、拍照与原声",
      items: [
        {
          title: "回放",
          body: "展开对话，点原句下方「回放」重看这次创作；拖进度条找高光，点「定格这一刻」让镜头环绕。",
        },
        {
          title: "录制",
          body: "选好横竖屏、声音和字幕，点「录制视频」，完成后点「保存」下载。",
        },
        {
          title: "原声",
          body: full
            ? "没有原声也能点「补录这句」。如需留存，在「我的世界 → 设置」按录音方式开启「保留对话原声」或「保留听写原声」。浏览器听写只返回文字。"
            : "没有原声也能点「补录这句」。想留住以后的听写录音，在「我的世界 → 设置」开启「保留听写原声」。浏览器听写只返回文字。",
        },
        {
          title: "拍照与短片",
          body: "点右下角相机，或按 P 拍照、V 录短片；隐藏界面后更干净。",
        },
        {
          title: "只在本机",
          body: "回放在副本里进行，不会暂停主世界或再次请求 AI；照片和短片只在本机生成，不上传。",
        },
      ],
    },
    {
      id: "help-english",
      title: "英语助手",
      hint: "听读、跟说、朗读与表达建议",
      items: [
        {
          title: "用英语说一句",
          body: "按住麦克风说英语，松开发送，拖到垃圾桶取消。请先允许使用麦克风。使用听写时，浏览器可能在说话过程中联网。",
        },
        {
          title: "听读与跟说",
          body: "打开英语助手，点耳机练习听读；点「跟着说」显示提词，等你自己开口。",
        },
        {
          title: "对话",
          body: "点输入框上方的箭头展开对话，核对原话或语音转写，并搜索历史、回放创作。",
        },
        {
          title: "朗读",
          body: "点喇叭听英语；动态英文首次播放时可选择云端或浏览器朗读，开始录音时会自动停下。",
        },
        {
          title: "自然表达",
          body: "点「自然表达」看建议和关键搭配，点书签收藏词组；配置 AI 后还能翻译中文、换一组灵感和整理表达。",
        },
      ],
    },
    {
      id: "help-ai",
      title: "AI 创作（可选）",
      hint: "接入模型、费用、隐私与出错修复",
      items: [
        {
          title: "起步",
          body: full
            ? "不配置 AI 也能玩内置短句、造物库和法则。本机已接入模型时，点星光可让下一句直接交给 AI。"
            : "不配置 AI 也能玩内置短句、造物库和法则。到「AI 配置」接入自己的模型后，就能用自己的句子自由创作。",
        },
        {
          title: "发出什么",
          body: full
            ? "自由创作会把指令、场景、近期对话和相关代码发给所选服务。请不要输入隐私信息。"
            : "自由创作会发送指令、场景和相关代码。普通发送不带历史对话。回复会带引用，自选模型连聊时还可能带前几轮。请不要输入隐私信息。",
        },
        {
          title: "语音与费用",
          body: full
            ? "对话听写限 30 秒，超时不发送创作指令。听写时可能联网。直接录音最长 120 秒，开启语音接入后创作服务可收到原声。自由创作可能计费。"
            : "对话听写限 30 秒，超时不发送创作指令。听写时可能联网。所选听写服务可能收到录音，创作 AI 可能收到文字。自由创作可能计费。",
        },
        {
          title: "连续对话",
          body: full
            ? "普通发送会带最近 5 轮对话，可接着追问；咕叽提问时点「回复」接着说，涉及移除时会先让你核对名称再确认。"
            : "咕叽提问时点「回复」可以接着说；涉及移除时会先核对名称再确认。",
        },
        {
          title: "出错与修复",
          body: full
            ? "新造型先在副本里试跑，出错时会请同一模型自动修复一次，可能额外计费，可随时取消；仍未完成可点提示旁的「修复」，或从法则、造物详情手动修复一次。"
            : "新造型先在副本里试跑，出错时可能自动修复一次，可能额外计费，可随时取消。",
        },
      ],
    },
  ];
  if (full) {
    list.push({
      id: "help-advanced",
      title: "进阶玩法",
      hint: "自造生物、反复发生与规则改写",
      items: [
        {
          title: "自造生物",
          body: (
            <>
              描述没见过的生物，给它取名，再说它在什么条件下会做什么；点选它后说 <em>it</em> 继续修改。
            </>
          ),
        },
        {
          title: "反复与持续",
          body: (
            <>
              <em>Whenever…</em> 让一件事反复发生，<em>only while…</em> 限定持续时间；咕叽也听得懂不完美的英语。
            </>
          ),
        },
        {
          title: "外观与能力",
          body: "蓝图可以声明部件和能力；修订外观会重新绑定，换样子不改变能力。",
        },
        {
          title: "规则改写",
          body: "可以只改一条规则的一项并先看差异，也可以设例外、期限和优先级。",
        },
      ],
    });
  }
  list.push({
    id: "help-worlds",
    title: "世界与备份",
    hint: "切换新建、备份、存储与设置",
    items: [
      {
        title: "切换与新建世界",
        body: "点左上角打开「我的世界」，切换或新建世界（可从空白或预设小岛开始）；删除前请核对世界名称。",
      },
      {
        title: "备份",
        body: "在「世界备份」导入或导出；存档只在这个网址的当前浏览器里，清除网站数据、隐私模式退出或换设备前请先导出。",
      },
      {
        title: "本岛记忆",
        body: "在「我的世界 → 设置」打开「咕叽记住的事」，可更正、暂停或忘掉；只保存在本机这座岛，不发给 AI，普通对话照常保留。",
      },
      {
        title: "存储与设置",
        body: "「本机数据」可查看存档、回放与录音占用并清理无用数据；声音管理、AI 配置、拍摄偏好等按浏览器档案保存，不进世界存档或备份。",
      },
    ],
  });
  return list;
}

export function GuideBook({ full }: { full: boolean }) {
  const sections = groups(full);
  const [open, setOpen] = useState<string | null>(sections[0]?.id ?? null);
  return (
    <div className="help-groups">

      {sections.map((group) => {
        const isOpen = open === group.id;
        const panelId = group.id + "-panel";
        return (
          <section className={"help-group" + (isOpen ? " open" : "")} key={group.id}>
            <button
              type="button"
              className="help-toggle"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpen(isOpen ? null : group.id)}
            >
              <span>
                <b>{group.title}</b>
                {!isOpen && <small>{group.hint}</small>}
              </span>
              <Chevron />
            </button>
            {isOpen && (
              <div className="help-panel" id={panelId} role="region" aria-label={group.title}>
                {group.items.map((item) => (
                  <div className="help-item" key={item.title}>
                    <b>{item.title}</b>
                    <p>{item.body}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
