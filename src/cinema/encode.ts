import { mp4, type Track } from "./mp4";
import { HZ } from "./sound";
import { videoMime } from "./format";
const FPS = 30;
function config(track: Track, data?: AllowSharedBufferSource) {
  if (!data) return;
  track.config = ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice()
    : new Uint8Array(data).slice();
}
function push(track: Track, chunk: EncodedAudioChunk | EncodedVideoChunk) {
  const bytes = new Uint8Array(chunk.byteLength);
  chunk.copyTo(bytes);
  track.samples.push(bytes);
  if (chunk.type === "key") track.sync.push(track.samples.length);
}
export type Recording = {
  canvas: HTMLCanvasElement;
  track: Float32Array;
  duration: number;
  draw: (t: number) => Promise<void>;
  signal: AbortSignal;
  progress: (p: number) => void;
  ctx: AudioContext;
};
export async function encode(opt: Recording) {
  const { canvas, signal, draw, progress } = opt;
  const { width, height } = canvas;
  const video: VideoEncoderConfig = {
    codec: "avc1.420028",
    width,
    height,
    framerate: FPS,
    bitrate: 14_000_000,
    avc: { format: "avc" },
    latencyMode: "realtime",
  };
  const audio: AudioEncoderConfig = {
    codec: "mp4a.40.2",
    sampleRate: HZ,
    numberOfChannels: 1,
    bitrate: 128000,
  };
  if (
    !globalThis.VideoEncoder ||
    !globalThis.AudioEncoder ||
    !(await VideoEncoder.isConfigSupported(video)).supported ||
    !(await AudioEncoder.isConfigSupported(audio)).supported
  )
    return realtime(opt);
  signal.throwIfAborted();
  const frameCount = Math.ceil(opt.duration * FPS);
  const pic: Track = { rate: 90000, step: 90000 / FPS, config: new Uint8Array(), sync: [], samples: [] };
  const sound: Track = {
    rate: HZ,
    step: 1024,
    config: new Uint8Array([0x11, 0x88]),
    sync: [],
    samples: [],
  };
  let error: Error | undefined;
  const fail = (e: Error) => {
    error = e;
  };
  let last = -1;
  const ve = new VideoEncoder({
    error: fail,
    output: (p, m) => {
      if (p.timestamp <= last) fail(Error("浏览器没有按时间顺序编码画面。"));
      last = p.timestamp;
      config(pic, m?.decoderConfig?.description);
      push(pic, p);
    },
  });
  const ae = new AudioEncoder({
    error: fail,
    output: (p, m) => {
      config(sound, m?.decoderConfig?.description);
      push(sound, p);
    },
  });
  try {
    ve.configure(video);
    ae.configure(audio);
    const samplesNeeded = Math.ceil((frameCount * HZ) / FPS);
    for (let i = 0; i < samplesNeeded; i += 1024) {
      signal.throwIfAborted();
      const samples = new Float32Array(1024);
      samples.set(opt.track.subarray(i, i + 1024));
      const packet = new AudioData({
        format: "f32",
        sampleRate: HZ,
        numberOfFrames: 1024,
        numberOfChannels: 1,
        timestamp: Math.round((i * 1e6) / HZ),
        data: samples,
      });
      ae.encode(packet);
      packet.close();
      while (ae.encodeQueueSize > 60) {
        signal.throwIfAborted();
        if (error) throw error;
        await new Promise((r) => setTimeout(r, 1));
      }
    }
    await ae.flush();
    // CoreAudio AAC pads the stream with 2,112 priming samples. Other common
    // encoders add a single 1,024-sample frame. Trim the extra audio in the edit list.
    const extra = sound.samples.length - Math.ceil(samplesNeeded / 1024);
    sound.lead = extra === 3 ? 2112 : extra > 0 ? 1024 : 0;
    for (let i = 0; i < frameCount; i++) {
      signal.throwIfAborted();
      if (error) throw error;
      await draw(i / FPS);
      signal.throwIfAborted();
      const stamp = Math.round((i * 1e6) / FPS);
      const frame = new VideoFrame(canvas, {
        timestamp: stamp,
        duration: Math.round(((i + 1) * 1e6) / FPS) - stamp,
      });
      try {
        ve.encode(frame, { keyFrame: i % 60 === 0 });
      } finally {
        frame.close();
      }
      if (ve.encodeQueueSize > 8) await ve.flush();
      if (i % 3 === 0) {
        progress(i / frameCount);
        await new Promise<void>((r) => setTimeout(r, 0));
      }
    }
    await ve.flush();
    signal.throwIfAborted();
    if (error) throw error;
    if (pic.samples.length !== frameCount) throw Error("视频帧不完整，请重新录制。");
    return mp4(pic, sound, width, height);
  } finally {
    if (ve.state !== "closed") ve.close();
    if (ae.state !== "closed") ae.close();
  }
}
export function source(ctx: AudioContext, track: Float32Array) {
  const buffer = ctx.createBuffer(1, track.length, HZ);
  buffer.getChannelData(0).set(track);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  return src;
}
// Browsers without the H.264 + AAC WebCodecs pair can still capture the canvas
// and the private audio graph. Never request the microphone or capture a desktop.
async function realtime(opt: Recording) {
  const { ctx, canvas, signal, draw, duration, progress } = opt;
  if (!window.MediaRecorder || !canvas.captureStream)
    throw Error("这个浏览器不支持视频录制，建议用 Chrome 打开游戏。");
  const mimeType = videoMime(true);
  if (!mimeType) throw Error("这个浏览器暂不支持保存视频。");
  await ctx.resume();
  await draw(0);
  signal.throwIfAborted();
  const feed = canvas.captureStream(FPS),
    out = ctx.createMediaStreamDestination();
  const audio = source(ctx, opt.track);
  audio.connect(out);
  feed.addTrack(out.stream.getAudioTracks()[0]);
  const rec = new MediaRecorder(feed, { mimeType, videoBitsPerSecond: 12000000 }),
    parts: Blob[] = [];
  const complete = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
  rec.ondataavailable = ({ data }) => {
    if (data.size) parts.push(data);
  };
  try {
    rec.start(500);
    const start = ctx.currentTime;
    audio.start();
    while (ctx.currentTime - start < duration) {
      signal.throwIfAborted();
      if (document.hidden || rec.state === "inactive") throw Error("实时录制中断，请让游戏保持在前台。");
      const t = ctx.currentTime - start;
      await draw(t);
      progress(t / duration);
      await new Promise((r) => setTimeout(r, 12));
    }
    rec.stop();
    await complete;
    signal.throwIfAborted();
    if (!parts.length) throw Error("视频没有录好，请重试。");
    return new Blob(parts, { type: mimeType.split(";")[0] });
  } finally {
    if (rec.state !== "inactive") rec.stop();
    audio.disconnect();
    feed.getTracks().forEach((t) => t.stop());
  }
}
