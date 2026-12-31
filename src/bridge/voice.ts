import { lite } from "../edition";
export async function record(meter: (n: number) => void, maxSeconds = 120, signal?: AbortSignal) {
  if (lite) throw Error("轻量版不连接本机服务。");
  const stop = await capture(meter, maxSeconds, signal);
  return () => {
    const { peak, pcm } = stop();
    let binary = "";
    for (let i = 0; i < pcm.length; i += 8192)
      binary += String.fromCharCode(...pcm.subarray(i, i + 8192));
    return { peak, audio: btoa(binary) };
  };
}

// Both editions capture mono 16-bit PCM locally. Only their respective
// explicit stop handlers may deliver it to the chosen service.
export async function capture(meter: (n: number) => void, maxSeconds: number, signal?: AbortSignal) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    },
  });
  let context: AudioContext | undefined;
  const close = () => {
    signal?.removeEventListener("abort", close);
    for (const track of stream.getTracks()) track.stop();
    if (context && context.state !== "closed") void context.close();
  };
  try {
    signal?.throwIfAborted();
    signal?.addEventListener("abort", close, { once: true });
    const ac = new AudioContext({ sampleRate: 16000 });
    context = ac;
    if (ac.sampleRate !== 16000) throw Error("Unsupported sample rate");
    await ac.resume();
    signal?.throwIfAborted();
    const src = ac.createMediaStreamSource(stream),
      recorder = ac.createScriptProcessor(lite ? 512 : 2048, 1, 1);
    const chunks: Int16Array[] = [];
    let peak = 0,
      samples = 0;
    recorder.onaudioprocess = (e) => {
      if (samples >= 16000 * maxSeconds) return;
      const pcm = e.inputBuffer.getChannelData(0).subarray(0, 16000 * maxSeconds - samples);
      samples += pcm.length;
      const chunk = new Int16Array(pcm.length);
      let sq = 0;
      for (let i = 0; i < pcm.length; i++) {
        sq += pcm[i] ** 2;
        chunk[i] = Math.min(1, Math.max(-1, pcm[i])) * 32767;
      }
      const rms = Math.sqrt(sq / pcm.length);
      meter(Math.min(1, rms * 9));
      peak = Math.max(peak, rms);
      chunks.push(chunk);
    };
    src.connect(recorder);
    recorder.connect(ac.destination);
    return () => {
      recorder.disconnect();
      src.disconnect();
      close();
      meter(0);
      const pcm = new Uint8Array(samples * 2);
      let offset = 0;
      for (const chunk of chunks) {
        pcm.set(new Uint8Array(chunk.buffer), offset);
        offset += chunk.byteLength;
      }
      return { peak, pcm };
    };
  } catch (e) {
    close();
    throw e;
  }
}
