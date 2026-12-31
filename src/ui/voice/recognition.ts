export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onsoundstart?: () => void;
  onsoundend?: () => void;
  onaudiostart?: () => void;
  onresult: (event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
};
type SpeechConstructor = new () => Recognition;
export function recognitionAPI() {
  const browser = window as Window & {
    SpeechRecognition?: SpeechConstructor;
    webkitSpeechRecognition?: SpeechConstructor;
  };
  return window.isSecureContext && (browser.SpeechRecognition || browser.webkitSpeechRecognition);
}
