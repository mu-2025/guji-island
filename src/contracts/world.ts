// Public wire format. Only the provider adapter may turn this into a network request.
export const worldEndpoint = "/api/world/v1";
export type Creation = { text: string; scene: string };
export type Study = { mode: "translate" | "ideas" | "coach"; input: string };
export type WorldRequest =
  ({ version: 1; kind: "create" } & Creation) | ({ version: 1; kind: "study" } & Study);
export type WorldResponse = { version: 1; output: string };

export function worldRequest(payload: Creation | Study): WorldRequest {
  // Construct an allowlist. Never spread connection metadata or a queue job onto the wire.
  return "mode" in payload
    ? { version: 1, kind: "study", mode: payload.mode, input: payload.input }
    : { version: 1, kind: "create", text: payload.text, scene: payload.scene };
}

export function worldOutput(value: unknown): string {
  const result = value as Partial<WorldResponse> | null;
  if (result?.version !== 1 || typeof result.output !== "string" || !result.output.trim())
    throw Error("世界服务响应无效。");
  return result.output;
}
