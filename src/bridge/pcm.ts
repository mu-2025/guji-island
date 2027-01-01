// Preserve every signed 16-bit sample sent by the microphone. The WAV header is
// the only addition. Work and turn metadata always carry an opaque reference.
export function wav(pcm: string | Uint8Array) {
  const source = typeof pcm === "string" ? atob(pcm) : pcm;
  if (!source.length || source.length % 2 || source.length > 3840000) throw Error("原声长度无效。");
  const b = new Uint8Array(44 + source.length),
    v = new DataView(b.buffer);
  const write = (offset: number, s: string) => b.set(new TextEncoder().encode(s), offset);
  write(0, "RIFF");
  v.setUint32(4, b.length - 8, true);
  write(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  write(36, "data");
  v.setUint32(40, source.length, true);
  if (typeof source === "string") {
    for (let i = 0; i < source.length; i++) b[i + 44] = source.charCodeAt(i);
  } else b.set(source, 44);
  return new Blob([b], { type: "audio/wav" });
}
