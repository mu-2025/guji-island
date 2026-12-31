// Read only fenced data. Never execute code from Markdown.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync(new URL("../docs/world-service.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");

export function example(heading, language = "json") {
  const section = doc.split(/^#{2,3} /m).find((part) => part.startsWith(heading + "\n"));
  const block = section?.split("```" + language + "\n")[1]?.split("\n```")[0];
  assert(block, "Missing protocol example: " + heading);
  return language === "json" ? JSON.parse(block) : block;
}

export function checkProtocolLinks() {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  for (const name of ["造物", "能力", "法则", "感知", "行动", "反馈"]) {
    const anchor = name + "协议";
    assert(doc.includes("\n### " + anchor + "\n"), "Missing protocol heading: " + anchor);
    assert(readme.includes("(docs/world-service.md#" + anchor + ")"), "Missing README link: " + anchor);
  }
}
