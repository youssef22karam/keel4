import * as THREE from "three";
import { VesselBuilder } from "./vessel-builder.js";
import { clamp } from "./util.js";

/**
 * Geometry audit. After a vessel is built, every vertex of every fitting is tested against the hull:
 *  - "penetrations": vertices that lie inside the steel of the bulwark between the deck and the rail (a box poking through the side);
 *  - "sight": whether the helm eye sees the sea ahead over the stem head (see layout.js).
 * The audit is cheap enough to run on every generation, and is what the fuzz tests in window.keel.audit() report.
 */
export function auditVessel(model) {
  const h = model.hull,
    d = model.dna,
    inv = 1 / d.scale,
    v = new THREE.Vector3(),
    bad = new Map();
  let checked = 0,
    inside = 0;
  model.root.updateMatrixWorld(true);
  model.root.traverse((o) => {
    if (!o.isMesh || o.userData.hull || o.userData.isHull) return;
    const pos = o.geometry.getAttribute("position");
    if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).multiplyScalar(inv);
      // The stem is raked, so station t is not simply z/L: invert the hull's own z(t) at this height.
      let t = v.z / h.L + 0.5;
      for (let k = 0; k < 4 && t > 0.05 && t < 0.99; k++)
        t = clamp(t + (v.z - h.atY(t, clamp(v.y, h.bottomAt(t), h.sheerAt(t)), 1).z) / h.L, 0, 1);
      if (t < 0.03 || t > 0.97) continue;
      checked++;
      const sheer = h.sheerAt(t),
        deck = h.deckAt(t);
      if (v.y < deck + 0.02 || v.y > sheer - 0.05) continue;
      const x = Math.abs(v.x),
        inner = h.innerHalf(t, v.y),
        outer = Math.abs(h.atY(t, Math.min(v.y, sheer), 1).x);
      if (x > inner + h.th * 0.35 && x < outer - h.th * 0.35) {
        inside++;
        const nm = o.userData.tag || o.material?.name || o.name || "mesh",
          key = nm + "@" + Math.round(v.z);
        const e = bad.get(key) || { name: nm, z: +v.z.toFixed(2), x: +v.x.toFixed(2), y: +v.y.toFixed(2), n: 0 };
        e.n++;
        bad.set(key, e);
      }
    }
  });
  const eye = model.helmEye ? model.helmEye() : null;
  return {
    checked,
    penetrations: inside,
    worst: [...bad.values()].sort((a, b) => b.n - a.n).slice(0, 4),
    sightClear: model.sightClear !== false,
    eye: eye && { y: +eye.y.toFixed(2), z: +eye.z.toFixed(2) },
    bowRise: +h.bowRise.toFixed(2),
    deckAboveWater: +(h.mainDeckY).toFixed(2),
    bulwark: +(h.sheerAt(0.5) - h.mainDeckY).toFixed(2),
  };
}

/** Debug aid: every builder method tags the meshes it creates, so an audit can name the offending fitting. */
let tagged = false;
export function installTags() {
  if (tagged) return;
  tagged = true;
  for (const k of Object.getOwnPropertyNames(VesselBuilder.prototype)) {
    const fn = VesselBuilder.prototype[k];
    if (typeof fn !== "function" || k === "constructor" || k === "build") continue;
    VesselBuilder.prototype[k] = function (...args) {
      const prev = this.p.tag;
      this.p.tag = k;
      try {
        return fn.apply(this, args);
      } finally {
        this.p.tag = prev;
      }
    };
  }
}
