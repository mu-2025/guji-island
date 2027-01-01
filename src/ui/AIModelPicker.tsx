import { Check, ChevronDown, RefreshCw } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { listModels, useProfiles } from "../bridge/browserAI";
import type { Provider } from "../bridge/aiProviders";
import { SettingsButton } from "./primitives/configuration";

// Keep the secret in the form. Only a deliberate click may use it for discovery.
export function AIModelPicker({ provider, locked }: { provider: Provider; locked: boolean }) {
  const profiles = useProfiles();
  const here = profiles.filter((p) => p.endpoint === provider.endpoint && p.available);
  const saved = here.filter((p) => p.remembered);
  const [reuse, setReuse] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [fetching, setFetching] = useState(false);
  const [error, warn] = useState("");
  const [model, setModel] = useState<{ id: string; manual: boolean }>({
    id: provider.models[0],
    manual: false,
  });
  const [expanded, expand] = useState(false);
  const [filter, setFilter] = useState("");
  const [cursor, point] = useState(-1);
  const pending = useRef<AbortController | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const options = models.length
    ? models
    : [...new Set([...provider.models, ...here.map((p) => p.model)])];
  const query = filter.trim().toLowerCase();
  const matches = query ? options.filter((item) => item.toLowerCase().includes(query)) : options;
  const open = expanded && matches.length > 0;
  const show = (visible: boolean) => {
    expand(visible);
    point(-1);
    setFilter("");
  };
  const pick = (value: string) => {
    setModel({ id: value, manual: false });
    show(false);
    input.current?.focus();
  };
  const changeKey = (uid: string) => {
    pending.current?.abort();
    setReuse(uid);
    setFetching(false);
    warn("");
    show(false);
    if (models.length && !model.manual) setModel({ id: "", manual: false });
    setModels([]);
  };
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!expanded) return;
    // Let the outside control receive its click before collapsing the inline list.
    // Closing on blur would move the control between pointerdown and pointerup.
    const outside = (event: MouseEvent) => {
      if (!picker.current?.contains(event.target as Node)) show(false);
    };
    document.addEventListener("click", outside, true);
    return () => document.removeEventListener("click", outside, true);
  }, [expanded]);
  useEffect(() => {
    if (reuse && !saved.some((p) => p.uid === reuse)) changeKey("");
  }, [profiles, reuse]);
  useEffect(() => {
    if (open && cursor >= 0) list.current?.children[cursor]?.scrollIntoView({ block: "nearest" });
  }, [cursor, open]);

  async function fetchModels(button: HTMLButtonElement) {
    const form = button.form;
    if (locked || fetching || !form) return;
    const key = String(new FormData(form).get("key") ?? "");
    show(false);
    if (!reuse && !key.trim()) {
      warn("请先填写 API 密钥。");
      form.querySelector<HTMLInputElement>("[name=key]")?.focus();
      return;
    }
    const request = new AbortController();
    button.focus({ preventScroll: true });
    pending.current = request;
    setFetching(true);
    warn("");
    try {
      const ids = await listModels(provider.endpoint, key, reuse, request.signal);
      if (request.signal.aborted) return;
      setModels(ids);
      // Never silently select a different, potentially billable model.
      setModel((m) => (m.manual || ids.includes(m.id) ? m : { id: "", manual: false }));
      if (document.activeElement === button) {
        show(true);
        input.current?.focus({ preventScroll: true });
      }
    } catch (err) {
      if (!request.signal.aborted)
        warn(err instanceof Error ? err.message : "获取失败，请手动填写模型 ID。");
    } finally {
      if (!request.signal.aborted) setFetching(false);
    }
  }

  return (
    <>
      <div className="ai-secret">
        <div className="ai-line">
          <label htmlFor={id + (reuse ? "-reuse" : "-key")}>API 密钥</label>
          {saved.length > 0 && (
            <select
              id={id + "-reuse"}
              className="ai-key-choice"
              name="reuse"
              aria-label="选择密钥"
              value={reuse}
              onChange={(e) => changeKey(e.target.value)}
            >
              <option value="">使用新密钥</option>
              {saved.map((p) => (
                <option key={p.uid} value={p.uid}>
                  沿用 {p.model} 的密钥
                </option>
              ))}
            </select>
          )}
        </div>
        {!reuse && (
          <input
            id={id + "-key"}
            type="password"
            required
            pattern=".*\S.*"
            name="key"
            autoComplete="off"
            maxLength={4096}
            placeholder={"粘贴 " + provider.name + " API Key"}
            onChange={() => changeKey("")}
          />
        )}
      </div>
      <small className="ai-destination">
        查询和调用时，密钥直接发给 {new URL(provider.endpoint).hostname}
      </small>
      <div
        className="ai-picker"
        ref={picker}
        onKeyDown={(e) => {
          if (e.key === "Tab") show(false);
          if (open && e.key === "Escape" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            show(false);
          }
        }}
      >
        <div className="ai-line">
          <label htmlFor={id}>模型</label>
          <SettingsButton
            variant="pale"
            className="ai-fetch"
            disabled={locked}
            aria-disabled={locked || fetching}
            onClick={(e) => void fetchModels(e.currentTarget)}
          >
            <RefreshCw size={14} aria-hidden />
            {fetching ? "获取中…" : models.length ? "刷新列表" : "获取模型列表"}
          </SettingsButton>
        </div>
        <div className="ai-combo">
          <input
            id={id}
            ref={input}
            name="model"
            required
            value={model.id}
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-controls={open ? id + "-options" : undefined}
            aria-activedescendant={open && cursor >= 0 ? id + "-" + cursor : undefined}
            maxLength={160}
            autoCapitalize="none"
            spellCheck={false}
            placeholder="选择或输入模型 ID"
            onClick={() => show(true)}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              setModel({ id: e.target.value, manual: true });
              setFilter(e.target.value);
              point(-1);
              expand(true);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (!open) show(true);
                const count = open ? matches.length : options.length;
                point(
                  e.key === "ArrowDown" ? (cursor + 1) % count : cursor <= 0 ? count - 1 : cursor - 1,
                );
              } else if (open && e.key === "Enter" && cursor >= 0) {
                e.preventDefault();
                pick(matches[cursor]);
              }
            }}
          />
          <button
            type="button"
            aria-label={open ? "收起模型列表" : "展开模型列表"}
            onClick={() => {
              input.current?.focus();
              show(!open);
            }}
          >
            <ChevronDown size={18} aria-hidden />
          </button>
        </div>
        {open && (
          <div
            className="ai-options"
            role="listbox"
            id={id + "-options"}
            aria-label="模型列表"
            ref={list}
          >
            {matches.map((item, i) => (
              <button
                type="button"
                role="option"
                key={item}
                id={id + "-" + i}
                tabIndex={-1}
                aria-selected={item === model.id}
                data-highlight={i === cursor}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(item)}
              >
                {item}
                {item === model.id && <Check size={16} aria-hidden />}
              </button>
            ))}
          </div>
        )}
        <small className="ai-model-status" role="status">
          {error || (models.length ? "已获取 " + models.length + " 个模型" : "")}
        </small>
      </div>
    </>
  );
}
