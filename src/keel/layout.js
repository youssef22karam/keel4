import { clamp, lerp } from "./util.js";
import { VesselBuilder } from "./vessel-builder.js";

/**
 * KEEL layout engine.
 *
 * Everything that stands on a deck is placed through this module. It answers three questions the old engine never asked:
 *   1. Does the footprint fit between the bulwarks over its whole length and height?   (deckFit / sideRoom)
 *   2. Is it standing on one single, continuous deck level, never straddling a step?    (deckFit)
 *   3. Is the ground already taken by the house or by other gear?                       (reserve / rectFree)
 * and it trims the bow so that whoever stands at the helm can actually see the sea ahead.  (clearSightline)
 */
const DEG = Math.PI / 180;

Object.assign(VesselBuilder.prototype, {
  /** Usable inner half-breadth between the bulwarks over a z-span and a height band. */
  sideRoom(z0, z1, y0, y1) {
    const h = this.hull,
      L = h.L;
    let w = Infinity;
    for (let i = 0; i <= 6; i++) {
      const z = lerp(Math.min(z0, z1), Math.max(z0, z1), i / 6),
        t = h.stationAt(z, (y0 + y1) * 0.5);
      if (z / L + 0.5 < 0.01 || z / L + 0.5 > 0.985 || t > 0.985) return 0;
      const sheer = h.sheerAt(t);
      // A transom closes the stern: nothing may stand aft of its inner face.
      if (h.hasTransom && z < h.atY(0, clamp(y0, h.bottomAt(0), sheer), 1).z + h.th * 1.4) return 0;
      for (const y of [y0, (y0 + y1) * 0.5, y1]) w = Math.min(w, h.innerHalf(t, Math.min(y, sheer - 0.03)));
    }
    return Math.max(0, w);
  },
  /** The deck level under a z-span, or null when the span crosses a step in the deck. */
  deckLevel(z0, z1) {
    const h = this.hull;
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i <= 6; i++) {
      const z = lerp(Math.min(z0, z1), Math.max(z0, z1), i / 6),
        dk = h.deckAt(h.stationAt(z, h.mainDeckY + 0.15));
      lo = Math.min(lo, dk);
      hi = Math.max(hi, dk);
    }
    return hi - lo > 0.03 ? null : hi;
  },
  /** Is the footprint (centre x,z; size w,l; height ht) fully inside the hull on a single deck? Returns the deck y, or null. */
  deckFit(x, z, w, l, ht = 0.4, margin = 0.05) {
    const dk = this.deckLevel(z - l * 0.5, z + l * 0.5);
    if (dk === null) return null;
    const room = this.sideRoom(z - l * 0.5, z + l * 0.5, dk + 0.03, dk + ht);
    return Math.abs(x) + w * 0.5 <= room - margin ? dk : null;
  },
  /** Widest centred item that fits across a z-span. */
  maxWidth(z0, z1, ht = 0.4, margin = 0.05) {
    const dk = this.deckLevel(z0, z1);
    if (dk === null) return 0;
    return Math.max(0, 2 * (this.sideRoom(z0, z1, dk + 0.03, dk + ht) - margin));
  },
  // Footprint registry: every placed fitting claims its ground so nothing is ever stacked inside something else.
  reserve(x, z, w, l, tag = "") {
    (this.rects || (this.rects = [])).push({ x0: x - w * 0.5, x1: x + w * 0.5, z0: z - l * 0.5, z1: z + l * 0.5, tag });
  },
  rectFree(x, z, w, l, pad = 0.12) {
    const a = { x0: x - w * 0.5 - pad, x1: x + w * 0.5 + pad, z0: z - l * 0.5 - pad, z1: z + l * 0.5 + pad };
    return !(this.rects || []).some((r) => a.x0 < r.x1 && a.x1 > r.x0 && a.z0 < r.z1 && a.z1 > r.z0);
  },
  /** Half-breadth of a (convex, symmetric) plan polygon at height z of the plan. */
  planHalf(plan, z) {
    let best = 0;
    for (let i = 0; i < plan.length; i++) {
      const a = plan[i],
        b = plan[(i + 1) % plan.length];
      if ((a[1] - z) * (b[1] - z) > 0 || a[1] === b[1]) continue;
      best = Math.max(best, Math.abs(lerp(a[0], b[0], (z - a[1]) / (b[1] - a[1]))));
    }
    return best;
  },
  planHalfSpan(plan, z0, z1) {
    let w = Infinity;
    for (let i = 0; i <= 5; i++) w = Math.min(w, this.planHalf(plan, lerp(z0, z1, i / 5)));
    return Number.isFinite(w) ? w : 0;
  },

  // ---------------------------------------------------------------------------------------------------------------
  // Open boats: where the thwarts are, how high a seated person's eyes are, and who sits where.
  seatTop(z) {
    const h = this.hull,
      t = h.stationAt(z, h.mainDeckY + 0.3),
      sole = h.deckAt(t),
      sheer = h.sheerAt(t);
    return Math.min(sole + clamp((sheer - sole) * 0.72, 0.17, 0.42), sheer - 0.05);
  },
  skiffSeats() {
    const d = this.dna,
      L = d.L,
      count = L > 5 ? 3 : 2,
      zs = [];
    for (let i = 0; i < count; i++) zs.push(lerp(-L * 0.26, L * 0.18, count === 1 ? 0.5 : i / (count - 1)));
    let eye = 0;
    zs.forEach((z, i) => {
      if (Math.abs(z + L * 0.04) < Math.abs(zs[eye] + L * 0.04)) eye = i;
    });
    return { zs, eye, eyeY: this.seatTop(zs[eye]) + 0.8, eyeZ: zs[eye] };
  },

  // ---------------------------------------------------------------------------------------------------------------
  // Sightline solver. The floor is raised in the DNA; here the bow is trimmed against the *actual* eye so that the sea
  // is always visible ahead: the stem head must sit at least ~3 degrees below the horizon seen from the helm.
  helmEye() {
    const d = this.dna,
      h = this.hull;
    if (d.tier === 0) {
      const s = this.skiffSeats();
      return { y: s.eyeY, z: s.eyeZ, u: 1 };
    }
    const con = d.cabinStyle === "console",
      u = this.H / (con ? 2.2 : 2.75),
      D = this.D,
      rel = con ? 0.22 * D - 1.98 * u : clamp(0.26 * D - 1.12 * u, -0.5 * D + 0.4 * u, 0.26 * D - 0.7 * u);
    return { y: h.mainDeckY + d.tiers * d.tierH + (con ? 1.62 : 1.65) * u, z: this.bridgeZ + rel, u };
  },
  sightViolation(eye, forward = true) {
    const h = this.hull,
      tanA = Math.tan(3.2 * DEG),
      min = Math.max(0.16, eye.u * 0.12);
    let v = -Infinity;
    for (let i = 0; i <= 80; i++) {
      const t = forward ? lerp(0.3, 1, i / 80) : lerp(0, 0.7, i / 80),
        P = h.point(t, 1, 1),
        dist = forward ? P.z - eye.z : eye.z - P.z;
      if (dist < 0.25) continue;
      const lim = eye.y - Math.max(min, dist * tanA);
      v = Math.max(v, P.y + h.capH + 0.02 - lim);
    }
    return v;
  },
  clearSightline() {
    const h = this.hull,
      d = this.dna;
    for (let k = 0; k < 40; k++) {
      const eye = this.helmEye();
      if (this.sightViolation(eye, true) <= 0) break;
      h.bowRise = k > 30 ? 0 : h.bowRise * 0.84;
      h.refresh();
    }
    if (d.tier === 0) {
      // Rowers also look aft: keep the sheer low at the transom as well.
      for (let k = 0; k < 24; k++) {
        const eye = this.helmEye();
        if (this.sightViolation(eye, false) <= 0) break;
        h.sternRise *= 0.8;
        h.refresh();
      }
    }
    this.sightClear = this.sightViolation(this.helmEye(), true) <= 0.001;
  },
});
