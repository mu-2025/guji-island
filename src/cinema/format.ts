export function videoMime(audio: boolean) {
  const types = audio
    ? [
        "video/mp4;codecs=avc1.420028,mp4a.40.2",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
        "video/mp4",
      ]
    : [
        "video/mp4;codecs=avc1.420028",
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
        "video/mp4",
      ];
  return types.find((type) => MediaRecorder.isTypeSupported(type));
}
export function videoExt(type: string) {
  return type.includes("mp4") ? "mp4" : "webm";
}
