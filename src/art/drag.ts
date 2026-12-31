import * as T from "three";
import { previewPlace } from "../engine/changes";
import { floorAt, lift, MAX_LIFT, GROUND, worldY } from "../engine/position";
import { attach } from "../engine/rules";
import { type Change, type Library, type World, one, cap, movable, visible } from "../engine/types";
import type { Actor } from "./figures";

type Axis = "ground" | "height";
export interface DragBindings {
  world: () => World;
  catalog: () => Library;
  selected: () => string | undefined;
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
  editable: boolean;
  blocked?: boolean;
};
const round = (n: number) => Math.round(n * 100) / 100;
const plane = new T.Plane(new T.Vector3(0, 1, 0), -GROUND);
const upAxis = new T.Vector3(0, 1, 0);
const scratchPlane = new T.Plane();
const scratchHit = new T.Vector3();
const scratchFoot = new T.Vector3();
const scratchHead = new T.Vector3();

function pickableMaterial(material: T.Material | T.Material[]) {
  return Array.isArray(material)
    ? material.some((m) => m.opacity > 0.22)
    : material.opacity > 0.22;
}

// Non-touch drags on editable objects stop pointerdown on canvas before OrbitControls
// can start rotating. Touch still flows through so a second finger can take over for pinch.
export class Drag {
  private press?: Press;
  private captureTarget?: Element;
  private swallowPointer?: number;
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
    window.addEventListener("pointerdown", this.secondaryDown, opts);
    if (canvas.parentElement) canvas.parentElement.addEventListener("pointerdown", this.down, opts);
    else window.addEventListener("pointerdown", this.down, opts);
    window.addEventListener("pointermove", this.move, opts);
    window.addEventListener("pointerup", this.up, opts);
    window.addEventListener("pointercancel", this.pointerCancel, opts);
    window.addEventListener("lostpointercapture", this.lost, opts);
    // A button losing focus during pointerdown is an element blur, not a lost window.
    window.addEventListener("blur", this.resetAll, { signal: this.stop.signal });
    document.addEventListener("visibilitychange", this.resetAll, opts);
    canvas.addEventListener("wheel", this.wheel, { ...opts, passive: false });
  }
  private capture(target: Element, pointerId: number) {
    this.releaseCapture();
    try {
      target.setPointerCapture(pointerId);
      this.captureTarget = target;
    } catch {
      this.captureTarget = undefined;
    }
  }
  private releaseCapture(pointerId = this.press?.pointer) {
    const target = this.captureTarget;
    this.captureTarget = undefined;
    if (!target || pointerId == null) return;
    try {
      if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
    } catch {
      /* Already released by the browser. */
    }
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
  private pickSelectedFallback(x: number, y: number) {
    if (!this.ui.allowDrag()) return undefined;
    const id = this.ui.selected();
    if (!id) return undefined;
    const w = this.ui.world();
    const e = one(w, id);
    const a = this.actors.get(id);
    if (!e || !a || !visible(e) || !a.group.visible) return undefined;
    const spec = this.ui.catalog()[a.kind];
    if (!spec) return undefined;
    const worldPerPx =
      (this.camera.top - this.camera.bottom) /
      Math.max(1, this.canvas.clientHeight * this.camera.zoom);
    const ray = this.at(x, y).ray;
    const checkAnchor = (ax: number, ay: number, az: number) => {
      // Accept clicks inside the selected object's ground ring even on thin or gapped meshes.
      const floor = floorAt(w, e, ax, az);
      const base = e.kind === "isle" ? ay + 0.55 * a.s : floor;
      scratchPlane.set(upAxis, -base);
      const hit = ray.intersectPlane(scratchPlane, scratchHit);
      const ringRadius = Math.max(0.42, spec.radius * a.s + 0.14) + Math.min(0.35, 8 * worldPerPx);
      if (hit && Math.hypot(hit.x - ax, hit.z - az) <= ringRadius) return true;
      // Also accept a small tolerance around the selected object's vertical core (for foliage/elevated items).
      scratchFoot.set(ax, ay, az);
      scratchHead.set(ax, ay + Math.max(0.3, spec.height * a.s), az);
      const bodyRadius = Math.max(0.34, spec.radius * a.s * 0.95) + Math.min(0.35, 10 * worldPerPx);
      return ray.distanceSqToSegment(scratchFoot, scratchHead) <= bodyRadius * bodyRadius;
    };
    if (checkAnchor(a.x, a.y, a.z)) return id;
    if (e.x !== a.x || e.z !== a.z) {
      if (checkAnchor(e.x, worldY(w, e), e.z)) return id;
    }
    return undefined;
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
              pickableMaterial(o.material)
            )
              targets.push(o);
          });
    const hit = this.at(x, y).intersectObjects(targets, false)[0];
    let obj: T.Object3D | null = hit?.object;
    while (obj && !obj.userData.actor) obj = obj.parent;
    return (obj?.userData.actor as string | undefined) ?? this.pickSelectedFallback(x, y);
  }
  private secondaryDown = (event: PointerEvent) => {
    if (!event.isPrimary) this.finish(false, false);
  };
  private down = (event: PointerEvent) => {
    if (!event.isPrimary || event.target !== this.canvas || event.button !== 0) return;
    this.swallowPointer = undefined;
    const id = this.pick(event.clientX, event.clientY);
    const editable = !!id && this.ui.allowDrag();
    this.press = {
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      id,
      axis: event.shiftKey ? "height" : "ground",
      handle: false,
      editable,
    };
    if (editable && event.pointerType !== "touch") {
      event.stopImmediatePropagation();
      this.capture(this.canvas, event.pointerId);
    }
  };
  handle = (event: PointerEvent, id: string, axis: Axis, target?: Element) => {
    if (!event.isPrimary || event.button !== 0 || !this.ui.allowDrag()) return;
    this.swallowPointer = undefined;
    this.press = {
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      id,
      axis,
      handle: true,
      editable: true,
    };
    if (target) this.capture(target, event.pointerId);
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
  private refreshHit(x: number, y: number) {
    const e = one(this.ui.world(), this.pick(x, y));
    this.canvas.dataset.hit = e ? (this.ui.allowDrag() && movable(e) ? "free" : "fixed") : "";
  }
  private move = (event: PointerEvent) => {
    if (this.swallowPointer === event.pointerId) {
      event.stopImmediatePropagation();
      if (event.cancelable) event.preventDefault();
      return;
    }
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
        this.refreshHit(x, y);
      }
      return;
    }
    if (event.pointerId !== p.pointer) return;
    if (event.pointerType === "mouse" && event.buttons === 0 && !this.captureTarget) {
      this.up(event);
      return;
    }
    const delta = Math.hypot(x - p.startX, y - p.startY);
    if (!p.id || !this.ui.allowDrag()) {
      if (p.editable) {
        event.stopImmediatePropagation();
        if (event.cancelable) event.preventDefault();
        this.finish(false, true);
        return;
      }
      if (delta > 6) {
        this.manual();
        this.finish(false, false);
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
    if (this.swallowPointer === event.pointerId) {
      this.swallowPointer = undefined;
      return;
    }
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
      this.finish(!!changed && inside, false);
      if (bad) this.ui.hint(bad);
      else if (!inside) this.ui.hint("已取消移动。");
      else if (changed && op) this.ui.onDrop(op);
      if (event.pointerType === "mouse" && inside) this.refreshHit(event.clientX, event.clientY);
      return;
    }
    this.releaseCapture(p.pointer);
    this.press = undefined;
    if (p.blocked || Math.hypot(event.clientX - p.startX, event.clientY - p.startY) > 6) return;
    if (p.handle) {
      if (p.axis === "ground" && p.id) this.ui.onInspect(p.id);
      else this.ui.hint("上下拖动箭头调节高度。");
      return;
    }
    const q = this.ground(event.clientX, event.clientY);
    this.ui.onTap(p.id, q ? { x: round(q.x), z: round(q.z) } : undefined);
    if (event.pointerType === "mouse") this.refreshHit(event.clientX, event.clientY);
  };
  private pointerCancel = (event: PointerEvent) => {
    if (this.swallowPointer === event.pointerId) {
      this.swallowPointer = undefined;
      return;
    }
    if (this.press?.pointer === event.pointerId) this.finish(false, false);
  };
  private lost = (event: PointerEvent) => {
    // Browsers (e.g. Chrome on macOS) can fire lostpointercapture right before pointerup
    // or mid-drag. Keep the drag alive since window capture listeners still track pointermove/up.
    if (this.captureTarget && event.target === this.captureTarget) {
      if (!this.captureTarget.hasPointerCapture(event.pointerId)) this.captureTarget = undefined;
    }
  };
  private resetAll = () => {
    this.swallowPointer = undefined;
    this.finish(false, false);
  };
  private finish(commit: boolean, swallow = true) {
    const active = this.active;
    const pointer = this.press?.pointer;
    if (swallow && pointer != null && (active || this.press?.editable)) {
      // Keep the remaining motion of a cancelled drag from leaking into OrbitControls.
      this.swallowPointer = pointer;
    }
    this.releaseCapture(pointer);
    const targetWorld = commit ? this.preview : this.source;
    const otherWorld = commit ? this.source : this.preview;
    if (targetWorld && otherWorld) {
      for (const e of targetWorld.entities) {
        const actor = this.actors.get(e.id),
          other = one(otherWorld, e.id);
        if (!actor || !other) continue;
        const y = worldY(targetWorld, e);
        if (other.x !== e.x || other.z !== e.z || worldY(otherWorld, other) !== y) {
          actor.x = e.x;
          actor.z = e.z;
          actor.y = y;
          actor.group.position.set(actor.x, actor.y, actor.z);
          actor.group.updateMatrixWorld(true);
        }
      }
    }
    this.press = undefined;
    this.source = undefined;
    this.preview = undefined;
    this.op = undefined;
    this.invalid = "";
    this.lastHover = 0;
    delete this.canvas.dataset.drag;
    delete this.canvas.dataset.hit;
    if (active) this.ui.onDrag(undefined, undefined, commit);
  }
  cancel = () => this.finish(false, true);
  dispose() {
    this.resetAll();
    this.stop.abort();
  }
}
