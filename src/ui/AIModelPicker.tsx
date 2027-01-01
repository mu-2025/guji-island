import { Check, ChevronDown, RefreshCw } from "lucide-react";
import { useEffect, useLayoutEffect, useId, useRef, useState } from "react";
import { listModels } from "../bridge/browserAI";
import { readCatalog, newest, type Catalog } from "../bridge/modelCatalog";
import type { Provider } from "../bridge/aiProviders";
import { SettingsButton } from "./primitives/configuration";

// Keep the secret in the form. Only a deliberate click may use it for discovery.
export function AIModelPicker({
  provider,
  address,
  reuse,
  initial,
  locked,
}: {
  provider?: Provider;
  address: string;
  reuse: string;
  initial?: string;
  locked: boolean;
}) {
  const [catalog, setCatalog] = useState<Catalog>(new Map());
  const fallback = provider?.models[0] ?? "";
  const [typedKey, setTypedKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [fetching, setFetching] = useState(false);
  const [error, warn] = useState("");
  const [model, setModel] = useState<{ id: string; manual: boolean }>({
    id: initial ?? fallback,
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
    : catalog.size
      ? newest(catalog)
      : [...(provider?.models ?? [])];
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
  const changeKey = () => {
    pending.current?.abort();
    setFetching(false);
    warn("");
    show(false);
    if (models.length && !model.manual) setModel({ id: "", manual: false });
    setModels([]);
  };
  useLayoutEffect(() => {
    changeKey();
    setTypedKey(false);
    return () => pending.current?.abort();
  }, [address, reuse]);
  useEffect(() => {
    if (!provider) return;
    const request = new AbortController();
    readCatalog(provider.name, request.signal)
      .then((data) => {
        if (!request.signal.aborted && !pending.current) setCatalog(data);
      })
      .catch(() => {}); // Keep the bundled choices when offline.
    return () => request.abort();
  }, [provider]);
  useEffect(() => {
    if (!expanded) return;
    // Keep option clicks usable even when focus moves to a touch target.
    const outside = (event: MouseEvent) => {
      if (!picker.current?.contains(event.target as Node)) show(false);
    };
    document.addEventListener("click", outside, true);
    return () => document.removeEventListener("click", outside, true);
  }, [expanded]);
  useLayoutEffect(() => {
    const field = input.current,
      menu = list.current;
    if (!open || !field || !menu) return;
    const viewport = window.visualViewport;
    const place = () => {
      const r = field.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? innerHeight);
      const below = bottom - r.bottom - 14;
      const above = r.top - top - 14;
      const up = below < Math.min(menu.scrollHeight, 200) && above > below;
      menu.style.width = r.width + "px";
      menu.style.left = r.left + "px";
      menu.style.maxHeight = Math.max(48, Math.min(226, up ? above : below)) + "px";
      menu.style.top = (up ? r.top - menu.offsetHeight - 6 : r.bottom + 6) + "px";
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(field);
    resize.observe(menu);
    const sheet = field.closest("dialog");
    sheet?.addEventListener("scroll", place);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      resize.disconnect();
      sheet?.removeEventListener("scroll", place);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  }, [open, matches.length]);
  useEffect(() => {
    if (open && cursor >= 0) list.current?.children[cursor]?.scrollIntoView({ block: "nearest" });
  }, [cursor, open]);

  async function fetchModels(button: HTMLButtonElement) {
    const form = button.form;
    if (locked || fetching || !form) return;
    const key = String(new FormData(form).get("key") ?? "");
    show(false);
    if (!address.trim()) {
      warn("请填写 API 地址。");
      form.querySelector<HTMLInputElement>("[name=endpoint]")?.focus();
      return;
    }
    if (!provider && !reuse && !key.trim()) {
      warn("请填写 API 密钥。");
      form.querySelector<HTMLInputElement>("[name=key]")?.focus();
      return;
    }
    const request = new AbortController();
    button.focus({ preventScroll: true });
    pending.current = request;
    setFetching(true);
    warn("");
    try {
      const account = key.trim() || reuse;
      let latest = catalog;
      if (provider) {
        try {
          latest = await readCatalog(provider.name, request.signal, true);
          if (!request.signal.aborted) setCatalog(latest);
        } catch {
          if (!account) throw Error("目录暂不可用，可手填模型 ID。");
        }
      }
      if (request.signal.aborted) return;
      const ids = account
        ? await listModels(address, key, key.trim() ? "" : reuse, request.signal, latest)
        : newest(latest);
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
      <label className="ai-secret">
        API 密钥
        <input
          key={address}
          type="password"
          required={!reuse}
          name="key"
          autoComplete="new-password"
          maxLength={4096}
          pattern=".*\S.*"
          placeholder={reuse ? "已保存，输入新密钥可替换" : "输入 API Key"}
          onChange={(e) => {
            changeKey();
            setTypedKey(!!e.target.value.trim());
          }}
        />
      </label>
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
            aria-label="刷新模型列表"
            title={typedKey || reuse ? "用当前密钥向服务商刷新模型" : "刷新模型目录"}
            aria-busy={fetching}
            className="ai-fetch"
            disabled={locked}
            aria-disabled={locked || fetching}
            onClick={(e) => void fetchModels(e.currentTarget)}
          >
            <RefreshCw size={16} aria-hidden />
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
              if (e.nativeEvent.isComposing || !options.length) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (!open) show(true);
                const count = open ? matches.length : options.length;
                point(
                  e.key === "ArrowDown" ? (cursor + 1) % count : cursor <= 0 ? count - 1 : cursor - 1,
                );
              } else if (open && e.key === "Enter" && cursor >= 0 && matches[cursor]) {
                e.preventDefault();
                pick(matches[cursor]);
              }
            }}
          />
          <button
            type="button"
            disabled={!options.length}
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
          {error}
        </small>
      </div>
    </>
  );
}
