import { useSyncExternalStore } from "react";

/**
 * 全站只有横版和竖版两套布局（#887）。判定只写在这里：
 * 横向且宽度不小于 560px 为横版。宽度下限是为了竖着拿手机打字时，
 * 键盘把可视区域压成横向也不会跳到横版。
 */
export const landscapeLayoutQuery = "(orientation: landscape) and (min-width: 560px)";

export type LayoutMode = "landscape" | "portrait";

/**
 * 在 <html> 上写 data-layout（横版样式都写在这个标记之下），并随窗口变化更新。
 */
export function installLayoutMode(view: Window = window) {
  const root = view.document.documentElement;
  const media = view.matchMedia(landscapeLayoutQuery);
  const apply = () => {
    const mode: LayoutMode = media.matches ? "landscape" : "portrait";
    root.dataset["layout"] = mode;
  };
  apply();
  media.addEventListener("change", apply);
  view.addEventListener("resize", apply);
  return () => {
    media.removeEventListener("change", apply);
    view.removeEventListener("resize", apply);
  };
}

function subscribeLayoutMode(onChange: () => void) {
  const media = window.matchMedia(landscapeLayoutQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/**
 * 组件里读当前是横版还是竖版。只在两种布局要渲染不同内容时用（例如横版下场景图不能收起）；
 * 单纯换位置、换尺寸的写样式，不要用它。
 */
export function useLayoutMode(): LayoutMode {
  return useSyncExternalStore(
    subscribeLayoutMode,
    () => (window.matchMedia(landscapeLayoutQuery).matches ? "landscape" : "portrait"),
    () => "portrait",
  );
}
