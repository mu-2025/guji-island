// Browser-direct API endpoints. No discovery requests before consent.
export const deepSeek = {
  name: "DeepSeek",
  endpoint: "https://api.deepseek.com/chat/completions",
  model: "deepseek-flash",
};
export const claude = {
  name: "Claude",
  endpoint: "https://api.anthropic.com/v1/messages",
  model: "claude-sonnet-4-6",
};
export const providers = [
  { name: "OpenAI", endpoint: "https://api.openai.com/v1/chat/completions", model: "gpt-5-mini" },
  claude,
  {
    name: "Gemini",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    model: "gemini-helium",
  },
  deepSeek,
  {
    name: "千问（北京）",
    endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    model: "qwen-plus",
  },
  { name: "Kimi", endpoint: "https://api.moonshot.cn/v1/chat/completions", model: "kimi-k3.1-pro" },
  {
    name: "智谱 GLM",
    endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    model: "glm-5.3-flash",
  },
  {
    name: "Mistral",
    endpoint: "https://api.mistral.ai/v1/chat/completions",
    model: "mistral-large-latest",
  },
  {
    name: "Groq",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    model: "llama-3.3-70b-versatile",
  },
];
export const custom = { name: "自定义接口", endpoint: "", model: "" };
