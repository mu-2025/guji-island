import * as T from "three";
import { previewPlace } from "../engine/changes";
import { lift, MAX_LIFT, GROUND, worldY } from "../engine/position";
import { attach } from "../engine/rules";
import { type Change, type Library, type World, one, cap, movable, visible } from "../engine/types";
import type { Actor } from "./figures";

type Axis = "ground" | "height";
export interface DragBindings {
  world: () => World;
  catalog: () => Library;
  allowDrag: () => boolean;
  onDrag: (id?: string, axis?: Axis, commit?: boolean) => void;
  onDrop: (op: Change) => void;
  hint: (message: string) => void;
  onInspect: (id: string) => void;
  onTap: (id?: string, point?: { x: number; z: number }) => void;
}
type Press = {
  pointer: number;
  startX: number;
  startY: number;
  id?: string;
  axis: Axis;
  handle: boolean;
  blocked?: boolean;
};
const round = (n: number) => Math.round(n * 100) / 100;
const plane = new T.Plane(new T.Vector3(0, 1, 0), -GROUND);

// OrbitControls continues to own pointerdown/up. Capturing single-finger motion
// keeps a drag out of camera rotation, while a second finger hands control back to pinch.
export class Drag {
  private press?: Press;
  private source?: World;
  private op?: Change;
  private invalid = "";
  private lastHover = 0;
  private ray = new T.Raycaster();
  private stop = new AbortController();
  preview?: World;
  get active() {
    return !!this.source;
  }
  constructor(
    private canvas: HTMLCanvasElement,
    private camera: T.OrthographicCamera,
    private actors: Map<string, Actor>,
    private ui: DragBindings,
    private manual: () => void,
  ) {
    const opts = { capture: true, signal: this.stop.signal };
    window.addEventListener("pointerdown", this.down, opts);
    window.addEventListener("pointermove", this.move, opts);
    window.addEventListener("pointerup", this.up, opts);
    window.addEventListener("pointercancel", this.cancel, opts);
    window.addEventListener("lostpointercapture", this.lost, opts);
    // A button losing focus during pointerdown is an element blur, not a lost window.
    window.addEventListener("blur", this.cancel, { signal: this.stop.signal });
    document.addEventListener("visibilitychange", this.cancel, opts);
    canvas.addEventListener("wheel", this.wheel, { ...opts, passive: false });
  }
  private wheel = (e: WheelEvent) => {
    if (this.active) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    this.manual();
  };
  private at(x: number, y: number) {
    const rc = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(
      new T.Vector2((2 * (x - rc.left)) / rc.width - 1, 1 - (2 * (y - rc.top)) / rc.height),
      this.camera,
    );
    return this.ray;
  }
  private ground(x: number, y: number) {
    return this.at(x, y).ray.intersectPlane(plane, new T.Vector3());
  }
  private pick(x: number, y: number) {
    const targets: T.Object3D[] = [];
    const hitRadius =
      (5 * (this.camera.top - this.camera.bottom)) / (this.canvas.clientHeight * this.camera.zoom);
    this.ray.params.Line.threshold = hitRadius;
    this.ray.params.Points.threshold = hitRadius;
    for (const a of this.actors.values())
      if (a.group.visible)
        for (const root of [a.figure.root, a.mounts?.root, a.lift?.root])
          root?.traverseVisible((o) => {
            if (
              (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points) &&
              o.material.opacity > 0.22
            )
              targets.push(o);
          });
    const hit = this.at(x, y).intersectObjects(targets, false)[0];
    let obj: T.Object3D | null = hit?.object;
    while (obj && !obj.userData.actor) obj = obj.parent;
    return obj?.userData.actor as string | undefined;
  }
  private down = (event: PointerEvent) => {
    if (!event.isPrimary) {
      this.cancel();
      return;
    }
    if (event.target !== this.canvas || event.button !== 0) return;
    this.press = {
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      id: this.pick(event.clientX, event.clientY),
      axis: event.shiftKey ? "height" : "ground",
      handle: false,
    };
  };
  handle = (event: PointerEvent, id: string, axis: Axis) => {
    if (!event.isPrimary || event.button !== 0 || !this.ui.allowDrag()) return;
    this.press = {
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      id,
      axis,
      handle: true,
    };
  };
  private start(p: Press) {
    const w = this.ui.world(),
      e = one(w, p.id);
    if (!e || !visible(e) || !movable(e)) {
      p.blocked = true;
      if (e && !movable(e)) this.ui.hint(e.name + " 已锁定位置，点名字可在详情中解锁。");
      return;
    }
    this.source = w;
    this.manual();
    this.canvas.dataset.drag = p.axis;
    this.ui.onDrag(e.id, p.axis);
  }
  private update(p: Press, x: number, y: number) {
    const w = this.source!,
      e = one(w, p.id)!;
    if (this.ui.world() !== w || !this.ui.allowDrag() || !movable(e)) {
      this.cancel();
      return;
    }
    const rc = this.canvas.getBoundingClientRect();
    const op: Change = { op: "place", id: e.id };
    if (p.axis === "height") {
      const units = (this.camera.top - this.camera.bottom) / this.camera.zoom / rc.height;
      const vertical = this.camera.matrixWorld.elements[5];
      const target = cap(lift(w, e) + ((p.startY - y) * units) / Math.max(0.36, vertical), 0, MAX_LIFT);
      op.height = Math.round(target * 20) / 20;
    } else {
      const atStart = this.ground(p.startX, p.startY),
        here = this.ground(x, y);
      if (!atStart || !here) return;
      // Under an orthographic camera the displacement on parallel planes is the same.
      // Preserve the original grab offset, including for large and elevated objects.
      op.x = round(cap(e.x + here.x - atStart.x, -18, 18));
      op.z = round(cap(e.z + here.z - atStart.z, -18, 18));
    }
    this.invalid = "";
    try {
      const view = previewPlace(w, this.ui.catalog(), op);
      attach(view, this.ui.catalog());
      this.op = op;
      this.preview = view;
    } catch (err) {
      this.invalid = err instanceof Error ? err.message : "这里暂时无法放置。";
      this.op = undefined;
    }
  }
  private move = (event: PointerEvent) => {
    const p = this.press,
      x = event.clientX,
      y = event.clientY;
    if (!p) {
      if (
        event.target === this.canvas &&
        !event.buttons &&
        event.pointerType === "mouse" &&
        event.timeStamp > this.lastHover + 65
      ) {
        this.lastHover = event.timeStamp;
        const e = one(this.ui.world(), this.pick(x, y));
        this.canvas.dataset.hit = e ? (this.ui.allowDrag() && movable(e) ? "free" : "fixed") : "";
      }
      return;
    }
    if (event.pointerId !== p.pointer) return;
    const delta = Math.hypot(x - p.startX, y - p.startY);
    if (!p.id || !this.ui.allowDrag()) {
      if (delta > 6) {
        this.manual();
        this.cancel();
      }
      return;
    }
    event.stopImmediatePropagation();
    if (event.cancelable) event.preventDefault();
    if (
      p.blocked ||
      (!this.active &&
        (p.axis === "height" ? Math.abs(y - p.startY) : delta) < (event.pointerType === "touch" ? 8 : 5))
    )
      return;
    if (!this.active) this.start(p);
    if (this.active) this.update(p, x, y);
  };
  private up = (event: PointerEvent) => {
    const p = this.press;
    if (!p || event.pointerId !== p.pointer) return;
    if (this.active) {
      this.update(p, event.clientX, event.clientY);
      const op = this.op,
        e = this.source && one(this.source, p.id),
        bad = this.invalid;
      const b = this.canvas.getBoundingClientRect();
      const inside =
        p.axis === "height" ||
        (event.clientX >= b.left &&
          event.clientX <= b.right &&
          event.clientY >= b.top &&
          event.clientY <= b.bottom);
      const changed =
        op &&
        e &&
        (op.height != null
          ? Math.abs(op.height - lift(this.source!, e)) > 0.001
          : Math.hypot(op.x! - e.x, op.z! - e.z) > 0.012);
      this.finish(!!changed && inside);
      if (bad) this.ui.hint(bad);
      else if (!inside) this.ui.hint("已取消移动。");
      else if (changed && op) this.ui.onDrop(op);
      return;
    }
    this.press = undefined;
    if (p.blocked || Math.hypot(event.clientX - p.startX, event.clientY - p.startY) > 6) return;
    if (p.handle) {
      if (p.axis === "ground" && p.id) this.ui.onInspect(p.id);
      else this.ui.hint("上下拖动箭头调节高度。");
      return;
    }
    const q = this.ground(event.clientX, event.clientY);
    this.ui.onTap(p.id, q ? { x: round(q.x), z: round(q.z) } : undefined);
  };
  private lost = (event: PointerEvent) => {
    if (this.press?.pointer === event.pointerId) this.cancel();
  };
  private finish(commit: boolean) {
    const active = this.active;
    if (!commit && this.preview && this.source) {
      for (const e of this.source.entities) {
        const actor = this.actors.get(e.id),
          shown = one(this.preview, e.id);
        if (!actor || !shown) continue;
        if (
          shown.x !== e.x ||
          shown.z !== e.z ||
          worldY(this.preview, shown) !== worldY(this.source, e)
        ) {
          actor.x = e.x;
          actor.z = e.z;
          actor.y = worldY(this.source, e);
        }
      }
    }
    this.press = undefined;
    this.source = undefined;
    this.preview = undefined;
    this.op = undefined;
    this.invalid = "";
    delete this.canvas.dataset.drag;
    delete this.canvas.dataset.hit;
    if (active) this.ui.onDrag(undefined, undefined, commit);
  }
  cancel = () => this.finish(false);
  dispose() {
    this.cancel();
    this.stop.abort();
  }
}
