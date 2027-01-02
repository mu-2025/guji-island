import { cloudSaves } from "../bridge/cloud-saves";
import { designs } from "../collection";
import { wav } from "../bridge/pcm";
import { remember, type Line } from "../cinema/memory";
import { savedPhrases, type Saved } from "../bridge/english";
import { siteSpace, type Scan } from "./maintenance";
import { readSetting, writeSetting } from "./settings";
import { isQuality, Quality, type QualityLevel } from "../art/quality";
import { restoreTone, silence } from "../bridge/reader";
import type { Stage } from "../art/stage";
import { blank } from "./proposal";
import { restoreCopy } from "./backup";
import { forkSnapshot } from "./snapshots";
import {
  afterGoalEdit,
  afterGoalMinute,
  defineGoal,
  goalMet,
  initialGoal,
  nextMorning,
  retryGoal,
  tracking,
  validSavedGoal,
  type GoalDraft,
  type IslandGoal,
} from "./island-goals";
import { splitRecords } from "./records";
import type { PowerBill } from "../contracts/electricity";
import type { ActionReceipt } from "../contracts/ports";
import type { ResourceSelection, ResourceWindow } from "../contracts/resource-window";
import { observeResource } from "./resource-window";
import { native, start } from "./library";
import { gardenWorld } from "./living/garden-world";
import { sharedMarket } from "./living/shared-market";
import { orchardWorld } from "./living/orchard-world";
import { relayWorld } from "./living/relay-world";
import { wingWorld } from "./living/wing-world";
import { liftWorld } from "./living/lift-world";
import { sharedBatteryWorld } from "./shared-battery";
import { CreationQueue, type Task } from "./queue";
import { IslandMemories } from "./memories";
import { lastCaption } from "./shared";
import { dialogue, setDialogue, type Reply } from "./dialogue";
import { acceptRemoval, keepObject } from "./intent";
import { recipe } from "./recipes";
import { advance, editSnapshot } from "./rules";
import { Runner } from "../bridge/runner";
import { RepairDesk } from "../repair/desk";
import * as store from "./storage";
import {
  type Book,
  type Change,
  type Library,
  type Meta,
  type Recipe,
  type ReplyTo,
  type Snapshot,
  type Work,
  type World,
  clock,
  dayNo,
  num,
  one,
  stamp,
} from "./types";
export type { Task } from "./queue";

export type Tab =
  | "overview"
  | "map"
  | "objects"
  | "laws"
  | "events"
  | "timeline"
  | "detail"
  | "log"
  | "species"
  | "worlds"
  | "sky"
  | "english"
  | "help"
  | "trace";
const initialIsland = "初始小岛";
const oldIsland = "晴芽岛";

function seed() {
  return crypto.getRandomValues(new Uint32Array(1))[0] % 9999999;
}
export { acceptRemoval, keepObject };
export class Game {
  readonly cloud = cloudSaves(() => this.notify());
  book: Book = { id: "loading", world: start(initialIsland, "island", 1) };
  get w() {
    return this.book.world;
  }
  library: Library = { ...native };
  speed = 1;
  playing = 1;
  stepTo = 0;
  reportKey?: string;
  private selection?: string;
  selectionVersion = 0;
  get selected() {
    return this.selection;
  }
  set selected(id: string | undefined) {
    if (this.selection === id) return;
    this.selection = id;
    this.selectionVersion++;
    this.follow.clear();
    if (this.replyTo && this.replyTo.selected !== id) this.cancelReply();
  }
  tab?: Tab;
  overviewAt?: Snapshot;
  fromOverview = false;
  event?: number;
  operationsOnly = false;
  keepDictation = false;
  retainDictation = (on: boolean) => {
    this.keepDictation = on;
    this.voiceRevision++;
    void writeSetting("keepDictation", on).catch(() => this.toast("听写留存设置未保存，请重新检查。"));
    this.notify();
  };
  keepVoice = false;
  voiceRevision = 0;
  retainVoice = (on: boolean) => {
    this.keepVoice = on;
    void writeSetting("keepVoice", on).catch(() => this.toast("原声留存设置未保存，刷新后请重新检查。"));
    this.notify();
  };
  performanceMonitor = false;
  togglePerformance = () => {
    this.performanceMonitor = !this.performanceMonitor;
    void writeSetting("performanceMonitor", this.performanceMonitor).catch(() =>
      this.toast("性能监测设置只在本次有效。"),
    );
    this.notify();
  };
  quality: Quality = Quality.Auto;
  setQuality = (quality: Quality) => {
    if (this.quality === quality) return;
    this.quality = quality;
    this.stage?.setQuality(quality);
    void writeSetting("quality", quality).catch(() => this.toast("画质设置只在本次有效。"));
    this.notify();
  };
  qualityAdapted = (level: QualityLevel) => {
    if (
      level !== Quality.Low ||
      this.hidden ||
      this.note ||
      this.error ||
      this.switching ||
      this.repair.notice
    )
      return;
    this.toast("帧率偏低，已自动降低画质。");
  };
  toggleChinese = () => {
    this.cn = !this.cn;
    void writeSetting("chinese", this.cn).catch(() => this.toast("显示偏好只在本次有效。"));
    this.notify();
  };
  newRecording = (pcm?: string | Uint8Array) => {
    if (!pcm) return;
    const allowed = typeof pcm === "string" ? this.keepVoice : this.keepDictation;
    if (!allowed) return;
    try {
      return { key: store.uuid(), blob: wav(pcm) };
    } catch {
      this.toast("这句录音没能保存，文字仍会保留。");
      return;
    }
  };
  reel?: Line;
  watch = (line: Line) => {
    if (this.recording || this.repair.issue || this.switching) return;
    silence();
    this.reel = line;
    this.notify();
  };
  closeReel = () => {
    this.reel = undefined;
    this.notify();
  };
  moving = false;
  dragging?: { id: string; axis: "height" | "ground"; previous?: string };
  dragState = (id?: string, axis?: "height" | "ground", commit?: boolean) => {
    if (id && axis) {
      this.dragging = { id, axis, previous: this.selected };
      this.selected = id;
      // Ignore any world tick already in flight. Changes are committed only on pointerup.
      this.revision++;
    } else {
      if (this.dragging && !commit) this.selected = this.dragging.previous;
      this.dragging = undefined;
    }
    this.notify();
  };
  place = (op: Change) => {
    const e = one(this.w, op.id);
    if (!e || this.switching || this.repair.running) return;
    const name = e.name;
    this.apply(op.height == null ? "移动 " + name : name + " · 离地 " + op.height.toFixed(2), [op]);
  };
  atHome = false;
  arriving = false;
  initialScene: "loading" | "ready" | "missing" | "failed" = "loading";
  hidden = false;

  repair = new RepairDesk(this);
  active?: Task;
  queue: Task[] = [];
  failed?: Task;
  stage?: Stage;
  note?: { message: string; sent?: string; timer: number };
  error = "";
  status = "loading";
  storing = false;
  unsaved = false;
  metas: Meta[] = [];
  snapshots: Snapshot[] = [];
  history: Snapshot[] = [];
  future: Snapshot[] = [];
  draft = "";
  replyTo?: Reply;
  recording = false;
  translation = "";
  saved: Saved[] = [];
  practice = (line: string) => {
    this.rehearsal = line;
    this.error = "";
    this.panel();
  };
  private phraseWrites = Promise.resolve();
  toggleSaved = (s: Saved) => {
    this.phraseWrites = this.phraseWrites.then(() => this.updatePhrases(s));
  };
  private async updatePhrases(s: Saved) {
    const k = s.text.toLowerCase();
    const had = this.saved.some((a) => a.text.toLowerCase() === k);
    const next = had ? this.saved.filter((a) => a.text.toLowerCase() !== k) : [s, ...this.saved];
    try {
      await writeSetting("phrases", next);
      this.saved = next;
      this.toast(had ? "已移出收藏" : "词组已收藏，英语助手里可以复习。");
    } catch {
      this.toast("无法保存词组，请检查浏览器存储。");
    }
  }
  zhDraft = "";
  lessonTab: "translate" | "suggest" | "saved" = "suggest";
  rehearsal = "";
  translate = (text: string) => {
    this.zhDraft = text;
    this.lessonTab = "translate";
    this.draft = "";
    this.translation = "";
    this.rehearsal = "";
    this.panel("english");
    this.toast("中文已放入英语助手，翻译后请用英语表达。");
  };
  cn = false;
  showHint = true;
  words = {
    en: "What should we create together?",
    cn: "我们一起创造点什么？",
    since: 0,
    no: 0,
    localOnly: false,
  };
  recipes: Recipe[] = [];
  // A local clipboard only. Never store it with a world or a service request.
  playset?: import("../contracts/playset").Playset;
  private lastSpeak = 0;
  private revision = 0;
  private observation?: ReturnType<typeof observeResource>;
  private endObservation() {
    this.observation?.stop();
    this.observation = undefined;
  }
  // A local read handle. Nothing is recorded until a caller opens one.
  watchResource(target: ResourceSelection) {
    if (this.switching || this.overviewAt || this.status !== "ready") throw Error("请先打开当前小岛。");
    const handle = observeResource(this.w, this.library, target);
    this.endObservation();
    this.observation = handle;
    return {
      snapshot: (through?: number) => handle.snapshot(this.w, through),
      current: (stamp: Parameters<typeof handle.current>[1]) => handle.current(this.w, stamp),
      stop: () => {
        if (handle === this.observation) this.endObservation();
      },
    };
  }
  private next = 0;
  private runner = new Runner();
  private signals = new Set<() => void>();
  private version = 0;
  get highlighted() {
    if (
      this.tab ||
      this.selected ||
      !this.words.no ||
      this.hidden ||
      this.moving ||
      this.active ||
      !this.showHint
    )
      return;
    const t = this.w.history.findLast((item) => item.no === this.words.no);
    if (t?.source === "player" || t?.source === "system") return;
    const actor = t?.actors.find((id) => {
      const e = one(this.w, id);
      return e && (e.fx.visible ?? e.data.visible) !== false;
    });
    if (t && actor)
      return {
        id: actor,
        no: t.no,
        name: one(this.w, actor)!.name,
        source: t.source,
      };
  }
  private starting = false;
  switching = false;

  private lockId = 0;

  private lastEmit = 0;
  private lastPersist = 0;

  private async loadPreferences() {
    const [cn, keepVoice, keepDictation, tone, phrases, performanceMonitor, quality] = await Promise.all([
      readSetting("chinese"),
      readSetting("keepVoice"),
      readSetting("keepDictation"),
      readSetting("tone"),
      readSetting("phrases"),
      readSetting("performanceMonitor"),
      readSetting("quality"),
    ]);
    this.performanceMonitor = performanceMonitor === true;
    this.quality = isQuality(quality) ? quality : Quality.Auto;
    this.stage?.setQuality(this.quality);
    this.cn = cn === true;
    this.keepVoice = keepVoice === true;
    this.keepDictation = keepDictation === true;
    restoreTone(tone);
    this.saved = savedPhrases(phrases);
  }
  subscribe = (fn: () => void) => {
    this.signals.add(fn);
    return () => {
      this.signals.delete(fn);
    };
  };
  value = () => this.version;
  notify = () => {
    this.version++;
    this.signals.forEach((fn) => fn());
  };
  private clearNote = () => {
    window.clearTimeout(this.note?.timer);
    this.note = undefined;
  };
  toast = (message: string, sent?: string) => {
    this.clearNote();
    const timer = window.setTimeout(() => {
      this.clearNote();
      this.notify();
    }, sent ? 2400 : 3700);
    const preview = sent && sent.length > 100 ? sent.slice(0, 100) + "…" : sent;
    this.note = { message, sent: preview, timer };
    this.notify();
  };
  warn = (s: string) => {
    this.repair.notice = undefined;
    if (this.note?.sent) this.clearNote();
    this.error = s;
    this.notify();
  };
  say = (en: string, cn: string, no = 0, localOnly = false) => {
    this.reportKey = undefined;
    this.words = { en, cn, since: Date.now(), no, localOnly };
    this.lastSpeak = Date.now();
    this.showHint = true;
    this.notify();
  };
  private restoreCaption() {
    const last = lastCaption(this.w);
    this.say(
      last?.en || "Shall we explore?",
      last?.title || "一起去探索吧。",
      last?.no,
      last?.operation === "paint",
    );
  }
  async begin() {
    if (this.starting) return;
    this.starting = true;
    try {
      const [id, worlds, species, recipes] = await store.open();
      await this.loadPreferences().catch(() => this.toast("无法读取偏好，本次使用默认设置。"));
      for (const s of species) this.library[s.kind] = s;
      for (const m of worlds) {
        if (!m.from && m.mode === "island" && m.title === oldIsland) m.title = initialIsland;
      }
      this.metas = worlds;
      this.recipes = recipes;
      const fresh = () => ({ id: store.uuid(), world: start(initialIsland, "island", seed()) });
      const active = this.cloud?.id ?? id;
      const first = active ? await store.getWorld(active) : undefined;
      if (this.cloud) {
        const { book, assets } = await this.cloud.open(first, this.library, fresh);
        for (const asset of assets ?? []) this.library[asset.kind] = asset;
        await this.openBook(book, !first, assets);
        if (first && assets?.length) await this.persist({ assets });
      } else await this.openBook(first || fresh(), !first);
      window.addEventListener("pagehide", () => {
        this.abortAll();
        this.persist();
        this.status = "asleep";
      });
      window.addEventListener("pageshow", (e) => {
        if (e.persisted) location.reload();
      });
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this.persist();
        this.next = performance.now();
      });
      this.status = "ready";
      this.scheduleCleanup(20000);
      void this.checkSpace();
      requestAnimationFrame(this.loop);
      this.notify();
    } catch (e) {
      this.status = "broken";
      if (this.cloud) {
        this.warn("无法打开云存档，原进度保留。" + String(e));
        return;
      }
      this.warn("无法打开浏览器的本地存档。请确认允许网站储存数据后刷新。" + String(e));
    }
  }
  async importBackup(file: File) {
    if (this.switching || this.active || this.queue.length || this.repair.running) {
      this.toast("请等待当前创作结束。");
      return;
    }
    this.pause();
    this.switching = true;
    this.toast("正在本机检查备份…");
    try {
      const { world, assets, lib, takes } = await restoreCopy(
        file,
        this.library,
        new AbortController().signal,
      );
      await this.persist();
      this.library = lib;
      this.switching = false;
      await this.openBook({ world, id: store.uuid(), from: "本地备份" }, true, assets, takes);
      this.pause();
      this.toast("副本已打开，原世界保持不变。");
    } catch (e) {
      this.toast((e instanceof Error ? e.message : "无法读取备份文件。").slice(0, 120));
    } finally {
      this.switching = false;
      this.notify();
    }
  }
  private async openBook(
    book: Book,
    fresh: boolean,
    assets?: store.Commit["assets"],
    imported?: store.Commit["imported"],
  ) {
    if (this.switching) return;
    this.switching = true;
    this.endObservation();
    this.revision++;
    try {
      this.abortAll();
      this.runner.reset();
      const copies = await store.getSnapshots(book.id);
      const staleGoal =
        !!book.goal && !fresh && !validSavedGoal(book.goal, book.id, book.world.minute, copies);
      if (staleGoal) delete book.goal;
      // Update the original default in memory, including undo points from older saves.
      if (!fresh && !book.from && book.world.mode === "island") {
        if (book.world.name === oldIsland) book.world.name = initialIsland;
        for (const { world } of copies) {
          if (world.name === oldIsland) world.name = initialIsland;
        }
      }
      book.world.traits.balance ??= true;
      splitRecords(book.world);
      for (const l of book.world.laws) {
        const r = recipe(book.world, l, this.library);
        if (!this.recipes.some((b) => b.key === r.key)) this.recipes.push(r);
      }
      this.book = book;
      this.snapshots = copies;
      this.history = copies
        .filter((s) => s.time <= book.world.minute && s.label.startsWith("之前 · "))
        .slice(0, 24)
        .reverse();
      this.future = [];
      this.stepTo = 0;
      this.playing = 1;
      this.speed = book.paused ? 0 : 1;
      this.overviewAt = undefined;
      this.selected = undefined;
      this.tab = undefined;
      this.moving = false;
      this.error = "";
      this.failed = undefined;
      this.draft = "";
      this.rehearsal = "";
      this.translation = "";
      this.zhDraft = "";
      silence();
      try {
        const last = sessionStorage.getItem("guji-retry-" + book.id);
        if (last) {
          this.draft = last;
          const quoted = sessionStorage.getItem("guji-quote-" + book.id);
          if (quoted) {
            const { request, answer } = JSON.parse(quoted);
            const item = this.w.archive.findLast(
              (a) => a.replyOnly && a.request === request && a.answer === answer,
            );
            if (item) this.replyTo = this.quote(item);
          }
          this.toast("已找回上次未完成的原话。");
        }
      } catch {}
      this.stage?.reset();
      this.clearNote();
      if (staleGoal) this.toast("小岛已打开，未启用起点或数据不完整的目标。");
      this.hidden = false;

      if (fresh) {
        const birth = store.capture(this.book, "世界诞生");
        if (book.goal) {
          book.goal.origin = birth.key;
          birth.goal = structuredClone(book.goal);
        }
        this.withPin(birth, assets, undefined, undefined, imported);
      } else this.persist({ recipes: this.recipes });
      void this.notes.load();
      if (fresh && !book.from)
        this.say(
          this.w.mode === "island"
            ? "What should we create together?"
            : "It's just us. What comes first?",
          this.w.mode === "island" ? "今天想让岛上多点什么？" : "这里只有我们，先创造什么呢？",
        );
      else this.restoreCaption();
      this.showHint = true;
    } finally {
      this.switching = false;
      this.next = performance.now();
      this.notify();
    }
  }
  async switchWorld(id: string) {
    if (this.switching || id === this.book.id) return;
    await this.persist();
    const other = await store.getWorld(id);
    if (other) await this.openBook(other, false);
    else this.warn("找不到这个本地存档。");
  }
  async create(name: string, mode: World["mode"], at?: Snapshot) {
    if (this.switching) return;
    await this.persist();
    const title =
      name.trim().slice(0, 30) ||
      (at ? at.world.name + " · 分支" : mode === "blank" ? "白色房间" : "新芽岛");
    const book = at ? forkSnapshot(at, title) : { id: store.uuid(), world: start(title, mode, seed()) };
    await this.openBook(book, true);
    if (at) {
      this.pause();
      this.toast("已另存分支，原来的世界还在。");
    }
  }
  async createGarden(
    name: string,
    scene: "garden" | "market" | "orchard" | "wings" | "lift" | "charge" = "garden",
  ) {
    if (this.maintenanceBlocked) {
      this.toast("请先结束创作、回放或修复。");
      return;
    }
    await this.persist();
    const title = name.trim().slice(0, 30);
    const [factory, suggested, focus] = (
      {
        garden: [gardenWorld, "第一颗果实", "pilot"],
        market: [sharedMarket, "最后一份果实", "b"],
        orchard: [orchardWorld, "明天还有果子吗", "peach"],
        wings: [wingWorld, "会动的翼片", "mill"],
        lift: [liftWorld, "风车吊矿", "ore"],
        charge: [sharedBatteryWorld, "最后两份电", "ore"],
      } as const
    )[scene];
    const world = factory(title || suggested);
    const book: Book = { id: store.uuid(), world, paused: true };
    if (scene === "charge") {
      // openBook binds this goal to the new island's birth snapshot.
      book.goal = defineGoal(world, { ...initialGoal(world), minutes: 27 }, book.id);
    }
    await this.openBook(book, true);
    if (this.book === book)
      this.select(focus, scene !== "wings" && scene !== "lift" && scene !== "charge");
  }
  async createRelay(receiver: boolean) {
    if (this.maintenanceBlocked) {
      this.toast("请先结束创作、回放或修复。");
      return;
    }
    await this.persist();
    await this.openBook({ id: store.uuid(), world: relayWorld(receiver), paused: true }, true);
    this.panel("laws");
  }
  rename(name: string) {
    if (!name.trim()) return;
    this.w.name = name.trim().slice(0, 30);
    this.persist();
    this.notify();
  }
  async deleteWorld(id: string) {
    if (this.switching || this.status !== "ready") return false;
    if (this.maintenanceBlocked) {
      this.toast("请先结束创作、回放或修复，再删除世界。");
      return false;
    }
    const current = id === this.book.id;
    const target = this.metas.find((m) => m.id === id);
    if (!current && !target) {
      this.toast("找不到这个本地存档。");
      return false;
    }
    const title = current ? this.w.name : target!.title;
    this.switching = true;
    try {
      let replacement = "world";
      if (current) {
        const candidates = this.metas
          .filter((m) => m.id !== id)
          .sort((a, b) => b.saved - a.saved);
        let next: Book | undefined;
        for (const m of candidates) {
          next = await store.getWorld(m.id);
          if (next) break;
        }
        this.switching = false;
        if (next) await this.openBook(next, false);
        else {
          replacement = "new";
          await this.openBook(
            { id: store.uuid(), world: start(initialIsland, "island", seed()) },
            true,
          );
        }
        this.switching = true;
      }
      const live = [this.book, ...this.history, ...this.future, ...this.snapshots];
      await store.removeWorld(id, live);
      this.metas = this.metas.filter((m) => m.id !== id);
      this.toast(
        current
          ? replacement === "new"
            ? "已删除当前世界，并新建了一座小岛。"
            : "已删除当前世界，并打开了另一个世界。"
          : "已删除世界「" + title + "」。",
      );
      return true;
    } catch {
      this.toast(current && this.book.id !== id
        ? "删除失败，已切换世界。请在「我的世界」查看原岛后重试。"
        : "删除失败，请稍后重试。");
      return false;
    } finally {
      this.switching = false;
      this.notify();
    }
  }
  private cleanupTimer?: number;
  private mediaChanges = 0;
  private spaceWarning = false;
  private get maintenanceBlocked() {
    return (
      this.switching ||
      this.recording ||
      this.active ||
      this.queue.length ||
      this.reel ||
      this.repair.running ||
      this.repair.issue ||
      this.repair.notice?.kind === "draft" ||
      this.tab === "timeline"
    );
  }
  async storageUsage(mode: Scan) {
    if (mode !== "inspect" && this.maintenanceBlocked) throw Error("请在创作、分支或回放结束后再清理。");
    const live =
      this.status === "ready"
        ? [this.book, ...this.history, ...this.future, ...this.snapshots]
        : undefined;
    return store.storageUsage(mode, live);
  }
  private async checkSpace() {
    const info = await siteSpace();
    if (!info) return;
    if (info.high && !this.spaceWarning)
      this.toast("网站存储已使用八成以上。请导出备份，在「我的世界 → 存储管理」检查用量。");
    this.spaceWarning = info.high;
  }
  private scheduleCleanup(delay: number) {
    if (!navigator.locks) return;
    if (this.cleanupTimer != null) {
      if (delay) return;
      window.clearTimeout(this.cleanupTimer);
    }
    this.cleanupTimer = window.setTimeout(() => {
      this.cleanupTimer = undefined;
      if (this.status !== "ready") return;
      if (this.maintenanceBlocked) {
        this.scheduleCleanup(5000);
        return;
      }
      this.mediaChanges = 0;
      // Maintenance failures never change the outcome of a game save.
      void this.storageUsage("auto")
        .catch(() => {})
        .then(() => this.checkSpace());
    }, delay);
  }
  persist(part: store.Commit = {}) {
    if (!this.book.id || this.book.id === "loading" || this.status === "asleep") return;
    this.book.paused = this.speed === 0;
    const m = store.summary(this.book);
    this.metas = [m, ...this.metas.filter((a) => a.id !== m.id)];
    this.lastPersist = performance.now();
    this.storing = true;
    const id = ++this.lockId;
    const sync = this.cloud?.prepare(this.book, this.library);
    return store
      .write(this.book, part)
      .then(() => {
        if (part.imported?.length || part.assets?.length) void this.checkSpace();
        if (
          (part.take || part.recording || part.imported?.length || part.prune?.length) &&
          ++this.mediaChanges >= 16
        )
          this.scheduleCleanup(0);
        if (id === this.lockId) {
          this.storing = false;
          this.unsaved = false;
          sync?.();
          this.notify();
        }
      })
      .catch(() => {
        this.storing = false;
        this.unsaved = true;
        this.speed = 0;
        this.warn("本地存储空间不足或不可写。已暂停世界，请保持此页打开，并导出世界备份。");
      });
  }
  private withPin(
    pin: Snapshot,
    assets?: store.Commit["assets"],
    take?: store.Commit["take"],
    recording?: store.Recording,
    imported?: store.Commit["imported"],
  ) {
    this.snapshots.unshift(pin);
    const obsolete = this.snapshots
      .filter(
        (s) => !s.label.startsWith("书签") && s.label !== "世界诞生" && s.key !== this.book.goal?.origin,
      )
      .slice(35);
    this.snapshots = this.snapshots.filter((s) => !obsolete.includes(s));
    this.persist({
      take,
      recording,
      imported,
      pin,
      assets,
      recipes: this.recipes,
      prune: obsolete.map((s) => s.key),
    });
  }
  pin(label = "书签") {
    this.withPin(store.capture(this.book, label));
    if (label.startsWith("书签")) this.toast("已保存这个时刻，可从「时光」创建分支。");
    this.notify();
  }
  startingBranch = false;
  setIslandGoal(draft: GoalDraft, source: World) {
    if (
      this.book.goal ||
      source !== this.w ||
      this.speed ||
      this.maintenanceBlocked ||
      this.busy ||
      this.dragging ||
      this.startingBranch
    )
      throw Error("请先暂停当前岛，等这次操作结束后重新设置。");
    const start = store.capture(this.book, "目标起点 · " + stamp(this.w.minute));
    const goal = defineGoal(this.w, draft, start.key);
    this.book.goal = goal;
    start.goal = structuredClone(goal);
    this.withPin(start);
    this.notify();
  }
  clearIslandGoal(goal: IslandGoal) {
    if (this.book.goal !== goal || this.startingBranch) return;
    delete this.book.goal;
    this.pause();
  }
  watchIslandGoal(goal: IslandGoal) {
    if (
      this.book.goal !== goal ||
      !tracking(goal) ||
      this.maintenanceBlocked ||
      this.dragging ||
      this.startingBranch
    )
      return;
    if (this.speed) this.pause();
    else if (goal.due === nextMorning(this.w.minute)) this.tomorrow();
    else {
      const left = goal.due - this.w.minute;
      this.play(left > 120 ? 20 : left > 30 ? 5 : 1);
    }
  }
  async retryIslandGoal(goal: IslandGoal) {
    if (
      this.startingBranch ||
      this.book.goal !== goal ||
      this.maintenanceBlocked ||
      this.busy ||
      this.dragging ||
      this.speed
    )
      throw Error("请先暂停这一轮，再从起点另开分支。");
    const pin = this.snapshots.find((s) => s.key === goal.origin);
    if (!pin) throw Error("找不到原来的起点。");
    const current = this.book;
    const revision = this.revision,
      minute = current.world.minute;
    const next = retryGoal(goal, pin, current.id);
    this.startingBranch = true;
    this.notify();
    try {
      await this.persist();
      if (
        this.unsaved ||
        this.storing ||
        this.revision !== revision ||
        current.world.minute !== minute ||
        this.book !== current ||
        current.goal !== goal ||
        this.maintenanceBlocked ||
        this.speed
      )
        throw Error("原世界未保存或已经变化，请确认后重试。");
      const rootName = pin.world.name.replace(/ · 重试 \d+$/, "").slice(0, 19);
      let n = 1;
      const names = new Set(this.metas.map((m) => m.title));
      while (names.has(rootName + " · 重试 " + n)) n++;
      const branch = forkSnapshot(pin, rootName + " · 重试 " + n);
      branch.paused = true;
      branch.goal = next;
      await this.openBook(branch, true);
      if (this.book === branch) this.panel("laws");
    } finally {
      this.startingBranch = false;
      this.notify();
    }
  }
  restore(p: Snapshot) {
    this.endObservation();
    this.abortAll();
    this.runner.reset();
    this.revision++;
    this.book.world = structuredClone(p.world);
    if (this.book.goal) {
      if (
        p.goal?.origin === this.book.goal.origin &&
        validSavedGoal(p.goal, this.book.id, this.w.minute, this.snapshots)
      )
        this.book.goal = structuredClone(p.goal);
      else this.book.goal.stopped = "restore";
    }
    splitRecords(this.w);
    this.stage?.reset();
    this.selected = undefined;
    this.moving = false;
    this.error = "";
    this.failed = undefined;
    this.speed = 0;
    this.stepTo = 0;
    this.tab = undefined;
    this.persist();
    this.say("We are back at " + clock(p.time) + ".", "已回到 " + stamp(p.time) + "，点播放继续。");
  }
  undo = () => {
    const p = this.history.pop();
    if (!p) {
      this.toast("还没有可撤销的改动。");
      return;
    }
    const now = store.capture(this.book, "撤销前 · " + stamp(this.w.minute));
    this.future.push(now);
    this.withPin(now);
    this.restore(p);
  };
  redo = () => {
    const future = this.future.pop();
    if (!future) return;
    const before = store.capture(this.book, "之前 · 恢复");
    this.history.push(before);
    this.restore(future);
  };
  pause = () => {
    this.speed = 0;
    this.stepTo = 0;
    this.persist();
    this.notify();
  };
  play = (k = this.playing) => {
    this.next = performance.now();
    this.playing = k;
    this.stepTo = 0;
    this.speed = k;
    this.notify();
  };
  tomorrow = () => {
    this.pin("快进之前");
    this.stepTo = nextMorning(this.w.minute);
    this.speed = 20;
    this.notify();
  };
  private loop = (now: number) => {
    requestAnimationFrame(this.loop);
    if (
      this.status !== "ready" ||
      document.hidden ||
      this.atHome ||
      this.arriving ||
      this.tab === "map" ||
      (this.tab === "overview" && this.overviewAt) ||
      !this.speed ||
      this.switching ||
      this.busy ||
      this.dragging ||
      this.repair.running
    ) {
      this.next = now;
      return;
    }
    if (now < this.next) return;
    const interval = 250 / this.speed;
    let n = 1 + Math.floor((now - this.next) / interval);
    n = Math.min(this.stepTo ? 35 : 8, n);
    if (this.stepTo) n = 32;
    this.next = Math.max(now - 160, this.next + n * interval);
    if (this.stepTo) this.next = now;
    void this.step(n);
  };
  private busy = false;
  stepMinute = () => this.manualSteps(1);
  // Explicit player action only. A reading, preview or service result cannot advance the island.
  async stepForReading(from: ResourceWindow, minutes: number) {
    const handle = this.observation;
    if (!handle?.current(this.w, from) || !Number.isInteger(minutes) || minutes < 1 || minutes > 3)
      return;
    await this.manualSteps(minutes, handle);
  }
  private async manualSteps(n: number, handle?: ReturnType<typeof observeResource>) {
    if (
      this.speed ||
      this.busy ||
      this.status !== "ready" ||
      this.maintenanceBlocked ||
      this.dragging ||
      document.hidden ||
      this.atHome ||
      this.arriving ||
      (this.tab !== "detail" &&
        (this.tab !== "overview" || !!this.overviewAt) &&
        !(handle && this.tab === "laws"))
    )
      return;
    await this.step(n, true, handle);
    this.notify();
    if (!this.switching) await this.persist();
  }
  private async step(n: number, manual = false, handle?: ReturnType<typeof observeResource>) {
    const epoch = this.revision,
      entry = this.tab,
      w = this.w;
    this.busy = true;
    try {
      while (n-- && (manual || this.speed > 0) && epoch === this.revision) {
        const before = w.serial;
        const reports = w.laws.some((r) => r.on) ? await this.runner.exec(w) : [];
        if (
          epoch !== this.revision ||
          this.switching ||
          (manual ? this.speed !== 0 || this.tab !== entry : !this.speed) ||
          (handle && (this.observation !== handle || this.maintenanceBlocked || this.startingBranch)) ||
          document.hidden ||
          this.dragging ||
          this.repair.running
        )
          break;
        const bills: PowerBill[] | undefined = this.observation ? [] : undefined;
        const actions: ActionReceipt[] | undefined = this.observation ? [] : undefined;
        const outcome = advance(
          w,
          this.library,
          reports,
          this.repair.lawFailure,
          undefined,
          actions ? { actions } : undefined,
          bills,
        );
        if (this.observation) {
          try {
            if (!this.observation.record(w, before, bills?.[0], actions)) this.endObservation();
          } catch {
            // An invalid optional reading cannot undo or interrupt a completed minute.
            this.endObservation();
          }
        }
        if (outcome && !this.stepTo) {
          if (this.selected && !one(w, this.selected)) {
            if (this.tab === "overview") this.selected = undefined;
            else this.select();
          }
          this.say(outcome.en, outcome.title, outcome.no);
        }
        const reached = afterGoalMinute(this.book.goal, w);
        if (w.minute % 1440 === 0) this.pin("新的一天 · 第 " + dayNo(w.minute) + " 天");
        if (reached && this.book.goal && this.stepTo !== w.minute) {
          this.pause();
          if (this.tab !== "laws" && this.tab !== "overview")
            this.toast(
              (goalMet(this.book.goal) ? "目标达成" : "目标时刻已到") + " · 在「法则」查看结果。",
            );
          break;
        }
        if (handle && handle !== this.observation) break;
        if (this.stepTo && w.minute >= this.stepTo) {
          this.pause();
          const events = w.history.filter((x) => x.time > w.minute - 1440 && x.source !== "player");
          const base = this.snapshots.find((s) => s.label === "快进之前");
          const fresh = base ? w.entities.filter((e) => !one(base.world, e.id)) : [];
          const highlight =
            events.findLast((t) => t.source === "law") ||
            events.findLast((t) => t.source === "guji") ||
            events.at(-1);
          this.say(
            fresh.length
              ? "I spotted " +
                  fresh.length +
                  (fresh.length === 1 ? " newcomer" : " newcomers") +
                  "! Want to take a look?"
              : highlight?.source === "guji"
                ? highlight.en
                : "The sun is up. Let's see what changed.",
            highlight
              ? highlight.title + " · 过去一天有 " + events.length + " 条足迹。"
              : "太阳升起来了。你想改变什么？",
            highlight?.no,
          );
          this.reportKey = base?.key;
          this.notify();
          this.persist();
          break;
        }
        if (w.serial !== before) {
          const x = w.history.at(-1)!;

          if (
            !this.stepTo &&
            Date.now() - this.lastSpeak > (x.source === "law" ? 10000 : 21000) &&
            x.source !== "player"
          ) {
            this.say(x.en, x.title, x.no);
          }
        }
      }
      const t = performance.now();
      if (t - this.lastEmit > 132) {
        this.notify();
        this.lastEmit = t;
      }
      if (t - this.lastPersist > 5000) this.persist();
    } catch (err) {
      if (epoch === this.revision) {
        this.pause();
        this.warn(String(err));
      }
    } finally {
      this.busy = false;
    }
  }
  openOverview(at?: Snapshot) {
    if (
      this.switching ||
      this.recording ||
      this.reel ||
      this.active ||
      this.queue.length ||
      this.dragging ||
      this.repair.running
    ) {
      this.toast("请先完成当前操作再俯视小岛。");
      return;
    }
    // An in-flight rule report belongs to the view that requested it.
    this.revision++;
    this.pause();
    this.overviewAt = at;
    this.panel("overview");
  }
  leaveOverview(id?: string) {
    const at = this.overviewAt;
    this.revision++;
    this.overviewAt = undefined;
    this.pause();
    if (at) this.panel("timeline");
    else if (id && one(this.w, id)) this.select(id, true);
    else this.panel();
  }
  panel = (t?: Tab, operationsOnly = false) => {
    if (this.recording && t) {
      this.toast("请先结束录音。");
      return;
    }
    if (t === "events") this.operationsOnly = operationsOnly;
    this.fromOverview = false;
    this.tab = t;
    this.moving = false;
    this.notify();
  };
  select = (id?: string, focus = false) => {
    if (this.recording) return;
    this.fromOverview = this.tab === "overview" && !!id;
    this.selected = id;
    this.tab = id ? "detail" : undefined;
    this.moving = false;
    if (id && focus) this.stage?.focus(id);
    this.notify();
  };
  tap = (id?: string, point?: { x: number; z: number }) => {
    if (this.moving && point && this.selected) {
      this.place({ op: "place", id: this.selected, ...point });
      this.moving = false;
      this.notify();
      return;
    }
    if (!id) {
      this.select();
      return;
    }
    const e = one(this.w, id);
    if (!e) return;
    this.select(id);
    this.touch(id);
  };
  touch(id: string) {
    const e = one(this.w, id);
    if (!e) return;
    this.endObservation();
    this.revision++;
    e.touched = this.w.minute;
    this.stage?.flash(id);
    if (e.id === "guji") {
      const need = num(e, "hunger") >= 52;
      const note = this.w.history.findLast((i) => i.actors.includes("guji") && i.source !== "player");
      this.say(
        need
          ? "I'm a little hungry. Where can I find a snack?"
          : note?.en || "I wonder what could live here.",
        need ? "我有点饿，哪里有吃的？" : note?.title || "我在想，这里还能住下谁呢？",
        need ? 0 : note?.no,
      );
    }
    this.notify();
  }
  seen = (no: number) => {
    this.event = no;
    this.panel("trace");
  };
  cancelReply = () => {
    if (!this.replyTo || (this.recording && !this.atHome)) return;
    this.work.clearOffer();
    this.follow.clear();
    if (this.failed?.replyTo === this.replyTo) this.failed = undefined;
    setDialogue(this.replyTo, false);
    this.replyTo = undefined;
    if (this.draft === acceptRemoval || this.draft === keepObject) this.draft = "";
    if (!this.active) this.retain("");
    this.notify();
  };
  quote(item: World["archive"][number]): ReplyTo {
    const quote = {
      original: item.replyOnly?.original || item.request,
      request: item.request,
      answer: item.answer,
      selected: item.replyOnly?.selected,
    };
    this.work.bindOffer(item, quote);
    return quote;
  }
  retain = (text: string, replyTo?: ReplyTo) => {
    const key = "guji-retry-" + this.book.id;
    try {
      const quoted = "guji-quote-" + this.book.id;
      if (text && replyTo) sessionStorage.setItem(quoted, JSON.stringify(replyTo));
      else sessionStorage.removeItem(quoted);
      if (text) sessionStorage.setItem(key, text);
      else sessionStorage.removeItem(key);
    } catch {}
  };
  draftText = (text: string) => {
    const session = dialogue(this.replyTo);
    if (session?.choice && session.choice.text !== text.trim()) session.choice = undefined;
    if (this.follow.houses.length && this.draft !== text) this.follow.cancelHouse();
    if (this.notes.selected?.paint && text !== this.draft) {
      this.notes.selected.paint = undefined;
      this.notes.selected.text = "指令变了，确认前请重新发送。";
    }
    this.draft = text;
    if (!text && !this.active && !this.queue.length) this.retain("");
    this.notify();
  };
  commit(
    work: Work,
    requestText: string,
    lib: Library,
    select = true,
    pcm?: string | Uint8Array,
    soundId?: string,
  ) {
    if (this.dragging) this.stage?.drag.cancel();
    const prior = this.w;
    const snapshot = structuredClone(prior);
    const affected = editSnapshot(snapshot, lib, work, requestText);
    this.follow.clear();
    this.notes.clear();
    const recording = work.origin === "voice" ? this.newRecording(pcm) : undefined;
    if (work.origin === "voice" && snapshot.archive.length)
      snapshot.archive.at(-1)!.recording = recording?.key ?? soundId;
    const changes = work.laws.length + work.ops.length;
    const pin = changes ? store.capture(this.book, "之前 · " + requestText.slice(0, 70)) : undefined;
    this.revision++;
    this.endObservation();
    this.book.world = snapshot;
    const observing = tracking(this.book.goal);
    afterGoalEdit(this.book.goal, snapshot, prior.minute, work.ops);
    if (observing && this.book.goal?.stopped === "clock") {
      this.speed = this.stepTo = 0;
      this.toast("已调钟，本次目标不作判定。可以从起点重试。");
    }
    this.library = lib;
    for (const l of snapshot.laws.filter((l) => work.laws.some((a) => a.id === l.id))) {
      const r = recipe(snapshot, l, lib);
      if (!this.recipes.some((b) => b.key === r.key)) this.recipes.push(r);
    }
    if (pin) {
      this.history.push(pin);
      this.history = this.history.slice(-30);
      this.future = [];
      this.withPin(
        pin,
        work.species.map((s) => lib[s.kind]),
        remember(prior, snapshot, work, affected, this.book.id),
        recording,
      );
    } else this.persist({ assets: work.species.map((s) => lib[s.kind]), recording });
    if (this.selected && !one(snapshot, this.selected)) {
      this.selected = undefined;
      if (this.tab === "detail") this.tab = undefined;
    }
    const focus = affected.find((x) => one(snapshot, x));
    if (focus && select) {
      this.selected = focus;
      if (this.tab === "detail") this.tab = undefined;
      const pos = one(snapshot, focus)!;
      if (pos.data.groupId && pos.data.locomotion) this.stage?.focus(focus);
      else if (Math.hypot(pos.x, pos.z) > 5.6) this.stage?.focus(focus, false);
    }
    for (const id of affected.slice(0, 4)) this.stage?.flash(id);
    this.error = "";
    if (work.origin === "voice" || work.origin === "typed") {
      this.rehearsal = "";
      if (this.tab === "english") this.tab = undefined;
    }
    if (work.origin !== "control") {
      const line = snapshot.archive.at(-1)!;
      this.say(line.answer, line.cn);
    } else {
      const stopped = snapshot.history.findLast((t) => t.no > prior.serial && t.status === "failed");
      if (stopped) this.say(stopped.en, stopped.title, stopped.no);
      else if (work.paint || (this.words.localOnly && !lastCaption(snapshot))) this.restoreCaption();
      else this.notify();
    }
    if (!this.speed && work.ops.some((o) => o.op === "hunt"))
      this.toast("已选好目标，点击播放开始追鱼。");
    if (!this.speed && work.ops.some((o) => o.op === "signal"))
      this.toast("口令已收到，点击播放让法则运行。");
    if (!this.speed && work.laws.length) this.toast("已写入世界法典。点击播放让法则运行。");
    return affected;
  }
  apply = (label: string, ops: Change[], en = "") => {
    try {
      const work = blank(en, label, ops);
      work.origin = "control";
      const custom = ops.some((op) => op.op === "create" && !!this.library[op.kind || ""]?.source);
      if (custom) this.enqueue(label, undefined, false, work);
      else this.commit(work, label, this.library, false);
    } catch (e) {
      this.warn(String(e));
    }
  };
  add = (kind: string) => {
    const s = designs.get(kind) ?? this.library[kind];
    if (!s) return;
    const cmd = blank("Meet our new " + s.en + "!", "新增" + s.title, [{ op: "create", kind }]);
    this.panel();
    this.enqueue("Add a " + s.en, undefined, false, cmd);
  };
  dismiss = () => {
    this.repair.notice = undefined;
    this.failed = undefined;
    this.error = "";
    this.notify();
  };

  notes = new IslandMemories(this);
  private work = new CreationQueue(this);
  follow = this.work.follow;
  chooseTopic = this.work.chooseTopic;
  leaveReplies = this.work.leaveReplies;
  canReplace = this.work.canReplace;
  enqueue = this.work.enqueue;
  artFailure = this.work.artFailure;
  retry = this.work.retry;
  cancel = this.work.cancel;
  abortAll = () => {
    this.replyTo = undefined;
    this.reel = undefined;
    this.notes.reset();
    this.work.abortAll();
    this.repair.reset();
  };
}
