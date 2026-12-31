import { muted } from "../audio/mix";
import { lite } from "../edition";
import type { Game } from "../engine/game";
import { recall, type Line, type Take } from "./memory";
import { tracePath } from "./scan";
import { planFor, timing, selectors, type Path, type Options, type Plan } from "./path";
import { getVoice, getDubText, setVoice, uuid } from "../engine/storage";
import { narrate, mixTrack, unvoiced, original, type Cadence } from "./sound";
import { source, encode } from "./encode";
import { FilmScene } from "./scene";
import { composite } from "./graphics";
import { cap } from "../engine/types";

export type VoiceMode = "original" | "retake" | "computer" | "silent";
export type RecordState = {
  loaded: boolean;
  playing: boolean;
  time: number;
  duration: number;
  phase: string;
  error: string;
  notice: string;
  record?: number;
  file?: string;
  ext?: string;
};
export class Player {
  private ctrl = new AbortController();
  private exporting?: AbortController;
  private voiceJob?: AbortController;
  private cinema?: FilmScene;
  private speaker: AudioContext;
  private node?: AudioBufferSourceNode;
  private mix = new Float32Array(0);
  private tick = 0;
  private painting: Promise<void> = Promise.resolve();
  private start = 0;
  private revision = 0;
  private read!: Cadence;
  private plan!: Plan;
  private context: CanvasRenderingContext2D;
  private path!: Path;
  private take!: Take;
  private url?: string;
  private message = "";
  clock!: ReturnType<typeof timing>;
  text: string;
  voiceOK = false;
  mode: VoiceMode = "computer";
  mic?: Blob;
  dub?: Blob;
  private soundKey: string;
  options: Options = { style: "orbit", voice: true, captions: true, vertical: false };
  state: RecordState = {
    loaded: false,
    playing: false,
    time: 0,
    duration: 0,
    phase: "准备创作副本",
    error: "",
    notice: "",
  };
  subjects = new Map<string, string>();
  constructor(
    private canvas: HTMLCanvasElement,
    private g: Game,
    private line: Line,
    private tone: string,
    private update: (state: RecordState) => void,
  ) {
    this.context = canvas.getContext("2d", { alpha: false })!;
    this.speaker = new AudioContext({ sampleRate: 48000 });
    void this.speaker.resume().catch(() => {});
    this.text = initialLine(line.request);
    this.soundKey = line.recording || line.take || uuid();
  }
  private patch(change: Partial<RecordState>) {
    if (this.ctrl.signal.aborted) return;
    this.state = { ...this.state, ...change };
    this.update(this.state);
  }
  get legacy() {
    return this.take?.legacy;
  }
  get hasArc() {
    return this.plan?.ascending;
  }
  get highlight() {
    return this.clock ? this.clock.freeze / this.clock.total : 0;
  }
  get focusTime() {
    return this.clock?.at(this.state.time).index ?? -1;
  }
  private clearFile() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = undefined;
    this.patch({ file: undefined, ext: undefined });
  }
  private async loadAudio() {
    [this.mic, this.dub] = await Promise.all([getVoice(this.soundKey), getVoice(this.soundKey, true)]);
    this.ctrl.signal.throwIfAborted();
    this.mode = this.mic
      ? "original"
      : this.dub
        ? "retake"
        : this.line.origin === "voice" || lite
          ? "silent"
          : "computer";
    if (this.mic) this.text = this.line.request.trim();
    else if (this.dub) this.text = (await getDubText(this.soundKey)) || this.line.request.trim();
    await this.speech(this.text);
  }
  private async speech(input: string) {
    this.voiceJob?.abort();
    const job = (this.voiceJob = new AbortController());
    const signal = AbortSignal.any([job.signal, this.ctrl.signal]);
    try {
      const saved = this.mode === "original" ? this.mic : this.mode === "retake" ? this.dub : undefined;
      this.read = saved
        ? await original(input, saved)
        : this.mode === "silent" || lite
          ? unvoiced(input)
          : await narrate(input, this.tone, signal);
      this.options.voice = this.mode !== "silent";
      this.voiceOK = true;
    } catch {
      signal.throwIfAborted();
      this.read = unvoiced(input);
      this.voiceOK = false;
      this.options.voice = false;
      this.mode = "silent";
    }
  }
  async init() {
    const signal = this.ctrl.signal;
    try {
      const lib = this.g.library;
      const take = (this.take = await recall(this.g.w, this.g.snapshots, this.line));
      signal.throwIfAborted();
      this.patch({ phase: "寻找动作高光" });
      const [path] = await Promise.all([tracePath(take, lib, signal), this.loadAudio()]);
      signal.throwIfAborted();
      this.path = path;
      this.message = path.fault
        ? "法则运行中断，只展示已发生的部分。"
        : take.rules.length && !path.fired
          ? "副本中尚未触发这条法则，画面只展示创建结果。"
          : "";
      this.subjects = selectors(take, path);
      this.patch({ phase: "载入三维场景" });
      this.cinema = new FilmScene(take, path, lib);
      await this.cinema.prepare(signal);
      signal.throwIfAborted();
      await this.rebuild(0);
      this.play();
    } catch (e) {
      this.failure(e);
    }
  }
  private size(hd = false) {
    const [w, h] = hd ? [1920, 1080] : [960, 540];
    const width = this.options.vertical ? h : w,
      height = this.options.vertical ? w : h;
    this.canvas.width = width;
    this.canvas.height = height;
    this.cinema?.resize(width, height);
  }
  private notice() {
    return [
      this.message,
      !this.voiceOK
        ? "录音暂时无法播放，已保留字幕。"
        : this.mode === "silent" && this.line.origin === "voice" && !this.mic
          ? lite
            ? "这条对话没有保留原声，短片将保留英文字幕和音效。"
            : "这条对话没有保留原声，可以补录或导入。"
          : lite && this.mode === "silent" && !this.mic && !this.dub
            ? "在线版使用英文字幕和音效，不提供配音。"
            : "",
      this.text !== this.line.request.trim() ? "片中台词已编辑，原话不变。" : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  private async rebuild(position?: number) {
    this.plan = planFor(this.take, this.path, this.g.library, this.options);
    this.clock = timing(this.plan, this.read.duration, this.line.seconds || 0, this.options.style);
    this.mix = mixTrack(this.clock, this.read, this.options.voice);
    this.size();
    const t = position ?? this.clock.freeze;
    this.patch({ duration: this.clock.total, notice: this.notice(), time: t, error: "" });
    await this.render(t);
    this.patch({ loaded: true });
  }
  private failure(err: unknown) {
    this.pause();
    this.patch({ error: err instanceof Error ? err.message : "无法完成这段回放。" });
  }
  private async draw(t: number) {
    const scene = this.cinema;
    if (!scene || this.ctrl.signal.aborted) return;
    const v = this.clock.at(t);
    await scene.draw(v, this.plan, this.options);
    if (this.ctrl.signal.aborted) return;
    composite(
      this.context,
      scene.canvas,
      v,
      t,
      this.clock,
      this.read,
      this.line.seconds || 0,
      this.take,
      this.options.captions,
    );
  }
  private render(t: number) {
    const seq = ++this.revision;
    this.painting = this.painting
      .catch(() => {})
      .then(async () => {
        if (seq !== this.revision || this.ctrl.signal.aborted) return;
        await this.draw(t);
        if (seq === this.revision) this.patch({ time: t, phase: this.phase(t) });
      });
    return this.painting;
  }
  private phase(t: number) {
    return {
      speech: "说出想法",
      build: "正在造物",
      show: "实现心愿",
      hold: "子弹时间",
      end: "高光回放",
    }[this.clock.at(t).phase];
  }
  pause() {
    cancelAnimationFrame(this.tick);
    if (this.node) {
      this.node.stop();
      this.node.disconnect();
      this.node = undefined;
    }
    this.patch({ playing: false });
  }
  play() {
    if (!this.state.loaded || this.state.record != null || this.ctrl.signal.aborted || this.state.error)
      return;
    this.pause();
    const offset = this.state.time >= this.clock.total - 0.08 ? 0 : this.state.time;
    this.patch({ playing: true, time: offset });
    void this.speaker.resume().catch(() => {});
    const node = (this.node = source(this.speaker, this.mix));
    this.start = this.speaker.currentTime - offset;
    if (!muted()) node.connect(this.speaker.destination);
    node.start(0, offset);
    const animate = async () => {
      if (this.node !== node || this.ctrl.signal.aborted) return;
      const p = Math.min(this.clock.total, this.speaker.currentTime - this.start);
      try {
        await this.render(p);
      } catch (e) {
        this.failure(e);
        return;
      }
      if (this.node !== node || this.ctrl.signal.aborted) return;
      if (p >= this.clock.total) this.pause();
      else this.tick = requestAnimationFrame(animate);
    };
    this.tick = requestAnimationFrame(animate);
  }
  seek(t: number) {
    if (!this.state.loaded || this.state.record != null) return;
    this.pause();
    t = cap(t, 0, this.clock.total);
    this.patch({ time: t });
    void this.render(t).catch((e) => this.failure(e));
  }
  async edit(opts: Partial<Options>, line?: string) {
    if (!this.state.loaded || this.exporting) return;
    const time = this.state.time;
    this.pause();
    this.clearFile();
    this.patch({ loaded: false, phase: line ? "正在配音" : "调整镜头" });
    try {
      await this.painting;
      if (this.ctrl.signal.aborted) return;
      if (line && line !== this.text) {
        this.text = line;
        this.options.voice = true;
        await this.speech(line);
      }
      this.options = { ...this.options, ...opts };
      await this.rebuild(
        line ? 0 : "peak" in opts || "focus" in opts || "style" in opts ? undefined : time,
      );
      if (line) this.play();
    } catch (err) {
      this.failure(err);
    }
  }
  async changeSound(mode: VoiceMode, newDub?: Blob, remove = false) {
    if (!this.state.loaded || this.exporting) return;
    this.pause();
    this.patch({ loaded: false, phase: newDub ? "整理录音" : "切换声音" });
    try {
      await this.painting;
      if (this.ctrl.signal.aborted) return;
      if (newDub) {
        const next = await original(this.text, newDub);
        this.ctrl.signal.throwIfAborted();
        await setVoice(this.soundKey, true, newDub, this.text);
        this.read = next;
        this.mode = "retake";
        this.voiceOK = true;
        this.options.voice = true;
        this.dub = newDub;
        if (!this.line.take && !this.line.recording) {
          const item = this.g.w.archive.findLast(
            (a) => a.request === this.line.request && a.time === this.line.time,
          );
          if (item) {
            item.recording = this.soundKey;
            this.line.recording = this.soundKey;
            this.g.persist();
          }
        }
      } else {
        if (remove) {
          await setVoice(this.soundKey, true);
          this.dub = undefined;
        }
        this.mode = mode;
        if (mode === "original") this.text = this.line.request.trim();
        else if (mode === "retake")
          this.text = (await getDubText(this.soundKey)) || this.line.request.trim();
        await this.speech(this.text);
      }
      this.clearFile();
      await this.rebuild(0);
      this.play();
    } catch (err) {
      if (!this.ctrl.signal.aborted)
        this.patch({
          loaded: true,
          notice: err instanceof Error ? err.message : "无法读取录音，请换一个文件。",
        });
    }
  }
  async record() {
    if (!this.state.loaded || this.exporting) return;
    this.pause();
    this.clearFile();
    const job = (this.exporting = new AbortController());
    const signal = AbortSignal.any([this.ctrl.signal, job.signal]);
    const prev = this.state.time;
    this.patch({ record: 0, error: "", notice: "" });
    try {
      await this.painting;
      signal.throwIfAborted();
      this.size(true);
      const blob = await encode({
        duration: this.clock.total,
        ctx: this.speaker,
        canvas: this.canvas,
        track: this.mix,
        signal,
        draw: (t) => this.draw(t),
        progress: (p) => this.patch({ record: p, time: p * this.clock.total, phase: "录制中" }),
      });
      signal.throwIfAborted();
      this.url = URL.createObjectURL(blob);
      this.patch({ file: this.url, ext: blob.type.includes("mp4") ? "mp4" : "webm" });
    } catch (err) {
      if (!signal.aborted) this.patch({ notice: err instanceof Error ? err.message : "未能录制视频。" });
    } finally {
      this.exporting = undefined;
      if (!this.ctrl.signal.aborted) {
        this.size();
        this.patch({
          record: undefined,
          notice: signal.aborted ? "已取消录制。" : this.state.notice || this.notice(),
        });
        await this.render(prev).catch((err) => this.failure(err));
      }
    }
  }
  cancel() {
    this.exporting?.abort();
  }
  close() {
    this.ctrl.abort();
    this.pause();
    this.clearFile();
    this.cinema?.close();
    void this.speaker.close().catch(() => {});
  }
}
export function initialLine(text: string) {
  const s = text.trim();
  if (s.length <= 360) return s;
  const words = s.slice(0, 360).replace(/\s+\S*$/, "");
  return words.split(/(?<=[.!?])\s+/)[0] || words;
}
