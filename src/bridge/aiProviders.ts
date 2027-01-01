// Browser-direct APIs. The short offline list is a fallback, never a reason to contact a provider.
export const deepSeek = {
  name: "DeepSeek",
  endpoint: "https://api.deepseek.com/chat/completions",
  models: ["deepseek-flash", "deepseek-v4-pro"],
} as const;
export const claude = {
  name: "Claude",
  endpoint: "https://api.anthropic.com/v1/messages",
  models: ["claude-sonnet-4-6", "claude-sonnet-5-6"],
} as const;
export const gemini = {
  name: "Gemini",
  endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  models: ["gemini-helium", "gemini-4-neon"],
} as const;
export const providers = [
  {
    name: "OpenAI",
    endpoint: "https://api.openai.com/v1/chat/completions",
    models: ["gpt-5-mini", "gpt-5-nano"],
  },
  claude,
  gemini,
  deepSeek,
  {
    name: "Kimi",
    endpoint: "https://api.moonshot.cn/v1/chat/completions",
    models: ["kimi-k3.1-pro", "kimi-k3"],
  },
  {
    name: "智谱",
    endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    models: ["glm-5.3-flash", "glm-5.4"],
  },
] as const;
export type Provider = (typeof providers)[number];
