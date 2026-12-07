import * as THREE from "three";
import { V, clamp, lerp, smooth } from "./util.js";
const sstep = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
// Layout of the hull paint texture, shared with paint.js:
// [ port topsides | starboard topsides (mirrored so lettering reads) | transom patch ]
export const PAINT = { W: 2048, H: 512, side: 896, transom: 256, pad: 4 };
export const paintX = (t, side) =>
  side < 0 ? PAINT.pad + t * (PAINT.side - 2 * PAINT.pad) : PAINT.side + PAINT.pad + (1 - t) * (PAINT.side - 2 * PAINT.pad);
// One evaluator supplies the shell, the gunwale, the bulwark, the deck and every hull-mounted fitting.
// t runs stern (0) to bow (1); q runs keel (0) to sheer (1).
export class HullSculptor {
  constructor(d, o = {}) {
    Object.assign(this, d.form, { L: d.L, B: d.B, D: d.D, F: d.F }, o);
    this.th = o.th ?? clamp(this.B * 0.02, 0.03, 0.5);
    this.capH = this.th * 0.32;
    this.guard = this.th * 0.5;
    this.guardH = this.th * 1.3;
    this.waterBand = this.D * 0.075;
    this.mesh = null;
    this.refresh(o);
  }
  refresh(o = {}) {
    let hi = -Infinity;
    for (let i = 0; i <= 48; i++) hi = Math.max(hi, this.sheerAt(i / 48));
    this.sheerMax = hi;
    this.yMin = o.yMin ?? this.yMinFixed ?? -this.D * 1.05;
    this.yMax = o.yMax ?? this.yMaxFixed ?? hi + this.capH + this.D * 0.05;
    if (o.yMin !== undefined) {
      this.yMinFixed = o.yMin;
      this.yMaxFixed = o.yMax;
    }
    this.mainDeckY = this.F - this.deckDrop;
    this.foreDeckY = this.focsle
      ? Math.min(
          this.mainDeckY + (this.foreMax ?? Infinity),
          Math.max(this.mainDeckY + 0.02, this.sheerAt(Math.min(1, this.focsle + 0.045)) - this.focsleDrop),
        )
      : this.mainDeckY;
    this.transomHalf = this.B * 0.5 * this.half(0);
    this.hasTransom = this.transomHalf > this.th * 2.2;
  }
  // A raised foredeck that begins at station t. The main deck stays one flat floor aft of it.
  setFocsle(t, maxRise = Infinity) {
    this.focsle = t;
    this.foreMax = maxRise;
    if (this.sheerType === "stepped") this.step = Math.min(0.9, t + 0.02);
    this.refresh();
  }
  // Plan form: half-breadth at the sheer as a fraction of half the beam.
  half(t) {
    const m = this.maxBeamAt;
    if (t >= m) return Math.pow(Math.max(0, 1 - Math.pow((t - m) / (1 - m), this.bowPow)), this.bowFull);
    const u = (m - t) / m,
      sw = this.sternWidth;
    if (sw < 0.02) return Math.pow(Math.max(0, 1 - Math.pow(u, this.sternPow)), this.sternFull);
    return sw + (1 - sw) * (1 - Math.pow(u, this.sternPow));
  }
  sheerAt(t) {
    const F = this.F,
      r = this.bowRise,
      s = this.sternRise,
      t0 = this.sheerLow;
    const sweep = t > t0 ? r * Math.pow((t - t0) / (1 - t0), this.sheerPow) : s * Math.pow((t0 - t) / t0, 2);
    switch (this.sheerType) {
      case "flat":
        return F + r * 0.6 * Math.pow(t, 1.3) + s * 0.3 * (1 - t);
      case "reverse": {
        const u = (t - 0.66) / 0.66;
        return F + r * 0.85 * (1 - u * u);
      }
      case "stepped":
        return F + sweep * 0.4 + r * 0.6 * sstep(this.step - 0.02, this.step + 0.02, t);
      default:
        return F + sweep;
    }
  }
  bottomAt(t) {
    return -this.D * (1 - this.keelAft * Math.pow(1 - t, this.keelAftPow) - this.keelFore * Math.pow(t, this.keelForePow));
  }
  stemOff(q) {
    const k = 1 - q;
    switch (this.stem) {
      case "plumb":
        return -0.1 * k;
      case "clipper":
        return -(1 - Math.pow(q, 2.4));
      case "spoon":
        return -Math.pow(k, 2.1);
      case "axe":
        return -0.85 * Math.pow(q, 1.4);
      default:
        return -k;
    }
  }
  zoff(t, q) {
    return this.bowRake * this.D * this.stemOff(q) * Math.pow(t, 9) + this.sternRake * this.D * (1 - q) * Math.pow(1 - t, 9);
  }
  chineAt(t) {
    return clamp(lerp(this.chineQ, this.chineQBow, sstep(0.5, 1, t)), 0.03, 0.85);
  }
  // Section shape: breadth at girth fraction q relative to the breadth at the sheer.
  shape(t, q) {
    const bow = sstep(0.5, 1, t);
    if (this.sectionType === "round") {
      const b = lerp(this.bilge, this.bilgeBow, bow),
        a = 1 - Math.pow(q, 1 / b);
      return Math.sqrt(Math.max(0, 1 - a * a)) * (1 - (this.flare + this.bowFlare * bow) * (1 - q));
    }
    const qc = this.chineAt(t),
      cx = lerp(this.chineX, this.chineXBow, bow);
    if (q <= qc) return cx * Math.pow(q / qc, this.bottomPow);
    return lerp(cx, 1, Math.pow((q - qc) / (1 - qc), this.sidePow));
  }
  point(t, q, side = 1) {
    t = clamp(t, 0, 1);
    q = clamp(q, 0, 1);
    return V(
      side * this.B * 0.5 * this.half(t) * this.shape(t, q),
      lerp(this.bottomAt(t), this.sheerAt(t), q),
      (t - 0.5) * this.L + this.zoff(t, q),
    );
  }
  atY(t, y, side = 1) {
    const b = this.bottomAt(t),
      s = this.sheerAt(t);
    return this.point(t, clamp((y - b) / Math.max(1e-6, s - b), 0, 1), side);
  }
  // Analytic surface normal. mode -1/+1 takes a one-sided girth derivative (crisp chines and sheer).
  nrm(t, q, side = 1, mode = 0) {
    const e = 0.002,
      q0 = mode > 0 ? q : Math.max(0, q - e),
      q1 = mode < 0 ? q : Math.min(1, q + e);
    const a = this.point(Math.min(1, t + e), q, side).sub(this.point(Math.max(0, t - e), q, side)),
      b = this.point(t, q1, side).sub(this.point(t, q0, side));
    const n = side > 0 ? b.cross(a) : a.cross(b),
      l = n.length();
    return l > 1e-12 ? n.multiplyScalar(1 / l) : V(side, 0, 0);
  }
  normal(t, q, side = 1) {
    return this.nrm(t, q, side, 0);
  }
  deckAt(t, upper = false) {
    const base = this.focsle && (upper || t > this.focsle) ? this.foreDeckY : this.mainDeckY;
    return Math.min(Math.max(base, this.bottomAt(t) + this.th * 1.5), this.sheerAt(t) - 0.004);
  }
  innerHalf(t, y) {
    return Math.max(0, Math.abs(this.atY(t, y, 1).x) - this.th);
  }
  section(t) {
    t = clamp(t, 0, 1);
    const sheer = this.sheerAt(t),
      deck = this.deckAt(t);
    return {
      t,
      z: (t - 0.5) * this.L,
      width: this.B * 0.5 * this.half(t),
      sheer,
      bottom: this.bottomAt(t),
      deck,
      half: this.innerHalf(t, deck),
    };
  }
  // The stem and the stern post are raked, so the station t that really sits at a given z depends on the height.
  // Every lookup by z goes through this inversion, so fittings are always measured against the hull that is actually there.
  stationAt(z, y = this.mainDeckY) {
    let t = clamp(z / this.L + 0.5, 0, 1);
    for (let k = 0; k < 5; k++) {
      const yy = clamp(y, this.bottomAt(t), this.sheerAt(t));
      t = clamp(t + (z - this.atY(t, yy, 1).z) / this.L, 0, 1);
    }
    return t;
  }
  measure(z) {
    const s = this.section(this.stationAt(z, this.mainDeckY + 0.15));
    s.z = z;
    return s;
  }
  deckHeight(z) {
    return this.deckAt(this.stationAt(z, this.mainDeckY + 0.15));
  }
  // A point on top of the gunwale, optionally pulled inboard and lifted.
  railPoint(t, side = 1, inset = 0, up = 0) {
    const p = this.point(t, 1, side);
    return V(side * Math.max(0, Math.abs(p.x) - inset), p.y + this.capH + up, p.z);
  }
  stations() {
    const N = this.sectionCount || 44,
      ts = [];
    for (let i = 0; i <= N; i++) {
      const x = i / N;
      ts.push({ t: clamp(x - 0.1 * Math.sin(Math.PI * 2 * x), 0, 1) });
    }
    if (this.sheerType === "stepped") for (const dt of [-0.02, -0.007, 0.007, 0.02]) ts.push({ t: clamp(this.step + dt, 0.01, 0.99) });
    if (this.focsle) ts.push({ t: this.focsle, cut: true }, { t: this.focsle, upper: true });
    ts.sort((a, b) => a.t - b.t || (a.upper ? 1 : 0) - (b.upper ? 1 : 0));
    const out = [];
    for (const s of ts) {
      const last = out.at(-1),
        special = s.cut || s.upper;
      if (last && !special && s.t - last.t < 0.0025) continue;
      if (last && s.cut && !last.cut && !last.upper && s.t - last.t < 0.0025) out.pop();
      out.push(s);
    }
    return out;
  }
  levelsAt(t) {
    if (this.sectionType === "round")
      return this._round || (this._round = Array.from({ length: 12 }, (_, j) => ({ q: Math.pow(j / 11, 1.7) })));
    const qc = this.chineAt(t),
      out = [];
    for (let j = 0; j <= 3; j++) out.push({ q: (qc * j) / 3, crease: j === 3 });
    for (let j = 1; j <= 6; j++) out.push({ q: qc + ((1 - qc) * j) / 6 });
    return out;
  }
  build(p, m, parent, paintRef = this) {
    const S = this.stations(),
      K = 3,
      pos = [],
      nor = [],
      uv = [],
      col = [],
      idx = [[], [], []];
    const cGuard = new THREE.Color(m.guard.color),
      cInner = new THREE.Color(m.inner.color),
      white = new THREE.Color("#ffffff");
    const UP = V(0, 1, 0),
      DOWN = V(0, -1, 0),
      FWD = V(0, 0, 1),
      AFT = V(0, 0, -1);
    const vert = (P, N, u = 0, v = 0, c = white) => {
      pos.push(P.x, P.y, P.z);
      nor.push(N.x, N.y, N.z);
      uv.push(u, v);
      col.push(c.r, c.g, c.b);
      return pos.length / 3 - 1;
    };
    // Winding is derived from the supplied normals, so every face is guaranteed to face outward.
    const tri = (g, a, b, c) => {
      const ax = pos[b * 3] - pos[a * 3],
        ay = pos[b * 3 + 1] - pos[a * 3 + 1],
        az = pos[b * 3 + 2] - pos[a * 3 + 2],
        bx = pos[c * 3] - pos[a * 3],
        by = pos[c * 3 + 1] - pos[a * 3 + 1],
        bz = pos[c * 3 + 2] - pos[a * 3 + 2];
      const nx = ay * bz - az * by,
        ny = az * bx - ax * bz,
        nz = ax * by - ay * bx;
      if (nx * nx + ny * ny + nz * nz < 1e-20) return;
      const d =
        nx * (nor[a * 3] + nor[b * 3] + nor[c * 3]) +
        ny * (nor[a * 3 + 1] + nor[b * 3 + 1] + nor[c * 3 + 1]) +
        nz * (nor[a * 3 + 2] + nor[b * 3 + 2] + nor[c * 3 + 2]);
      if (d < 0) idx[g].push(a, c, b);
      else idx[g].push(a, b, c);
    };
    const quad = (g, a, b, c, d) => {
      tri(g, a, b, c);
      tri(g, b, d, c);
    };
    const vOf = (y) => (y - paintRef.yMin) / (paintRef.yMax - paintRef.yMin),
      uOf = (t, side) => paintX(t, side) / PAINT.W;
    // 1. Outer shell, keel to sheer, with duplicated rings wherever the section has a hard chine.
    for (const side of [-1, 1]) {
      const rows = S.map((st) =>
        this.levelsAt(st.t).map((lv, j, all) => {
          const P = this.point(st.t, lv.q, side),
            u = uOf(st.t, side),
            v = vOf(P.y),
            last = j === all.length - 1;
          if (lv.crease) return [vert(P, this.nrm(st.t, lv.q, side, -1), u, v), vert(P, this.nrm(st.t, lv.q, side, 1), u, v)];
          const id = vert(P, this.nrm(st.t, lv.q, side, last ? -1 : 0), u, v);
          return [id, id];
        }),
      );
      for (let i = 0; i < S.length - 1; i++)
        for (let j = 0; j < rows[i].length - 1; j++) quad(0, rows[i][j][1], rows[i][j + 1][0], rows[i + 1][j][1], rows[i + 1][j + 1][0]);
    }
    // 2. Transom.
    let tn = AFT;
    if (this.hasTransom) {
      const a = this.point(0, 0, 1),
        b = this.point(0, 1, 1);
      tn = V(0, b.z - a.z, -(b.y - a.y)).normalize();
      if (tn.z > 0) tn.negate();
      const w = this.transomHalf,
        uT = (x) => (PAINT.W - PAINT.transom + PAINT.pad + (0.5 - x / (2 * w)) * (PAINT.transom - 2 * PAINT.pad)) / PAINT.W;
      const ring = (side) =>
        this.levelsAt(0).map((lv) => {
          const P = this.point(0, lv.q, side);
          return vert(P, tn, uT(P.x), vOf(P.y));
        });
      const A = ring(-1),
        B = ring(1);
      for (let j = 0; j < A.length - 1; j++) quad(0, A[j], A[j + 1], B[j], B[j + 1]);
    }
    // 3. Gunwale guard, cap rail, inner bulwark and the deck edge for every station.
    const zT = (y) => this.atY(0, y, 1).z;
    const upper = S.map((st) =>
      [-1, 1].map((side) => {
        const t = st.t,
          top = this.point(t, 1, side),
          bo = this.bottomAt(t),
          sh = top.y,
          yc = sh + this.capH,
          n = this.nrm(t, 1, side, -1);
        let ox = n.x,
          oz = n.z;
        const l = Math.hypot(ox, oz);
        if (l > 1e-6) {
          ox /= l;
          oz /= l;
        } else {
          ox = side;
          oz = 0;
        }
        const low = this.point(t, clamp(1 - this.guardH / Math.max(1e-3, sh - bo), 0, 1), side),
          g = this.guard;
        const G0 = V(low.x + ox * g, low.y, low.z + oz * g),
          G1 = V(top.x + ox * g, yc, top.z + oz * g),
          dk = this.deckAt(t, st.upper),
          inner = [];
        for (let k = 0; k <= K; k++) {
          const y = k === 0 ? yc : lerp(sh, dk, k / K),
            P = this.atY(t, Math.min(y, sh), side);
          inner.push(
            V(side * Math.max(0, Math.abs(P.x) - this.th), y, this.hasTransom ? Math.max(P.z, zT(Math.min(y, sh)) + this.th) : P.z),
          );
        }
        const inN = inner.map((_, k) => {
          const a = inner[Math.max(0, k - 1)],
            b = inner[Math.min(K, k + 1)],
            dx = side * (b.x - a.x),
            dy = b.y - a.y,
            len = Math.hypot(dx, dy);
          return len > 1e-9 ? V((side * dy) / len, -dx / len, 0) : V(-side, 0, 0);
        });
        const out = V(ox, 0, oz),
          capTop = V(top.x, yc, top.z);
        return {
          low,
          G0,
          G1,
          inner,
          capTop,
          top,
          under: [vert(low, DOWN, 0, 0, cGuard), vert(G0, DOWN, 0, 0, cGuard)],
          outer: [vert(G0, out, 0, 0, cGuard), vert(G1, out, 0, 0, cGuard)],
          cap: [vert(G1, UP, 0, 0, cGuard), vert(inner[0], UP, 0, 0, cGuard)],
          wall: inner.map((P, k) => vert(P, inN[k], 0, 0, cInner)),
          deck: vert(inner[K], UP, inner[K].x * this.deckTile, inner[K].z * this.deckTile),
        };
      }),
    );
    for (let i = 0; i < S.length - 1; i++) {
      if (S[i].cut) continue;
      for (const s of [0, 1]) {
        const a = upper[i][s],
          b = upper[i + 1][s];
        for (const key of ["under", "outer", "cap"]) quad(1, a[key][0], a[key][1], b[key][0], b[key][1]);
        for (let k = 0; k < K; k++) quad(1, a.wall[k], a.wall[k + 1], b.wall[k], b.wall[k + 1]);
      }
      quad(2, upper[i][0].deck, upper[i][1].deck, upper[i + 1][0].deck, upper[i + 1][1].deck);
    }
    // 4. Close the ends of the gunwale and build the inner face of the transom.
    const endCap = (u, N) =>
      quad(
        1,
        vert(u[0].G0, N, 0, 0, cGuard),
        vert(u[1].G0, N, 0, 0, cGuard),
        vert(u[0].G1, N, 0, 0, cGuard),
        vert(u[1].G1, N, 0, 0, cGuard),
      );
    endCap(upper.at(-1), FWD);
    const u0 = upper[0];
    if (this.hasTransom) {
      quad(
        1,
        vert(u0[0].top, tn, 0, 0, cGuard),
        vert(u0[1].top, tn, 0, 0, cGuard),
        vert(u0[0].capTop, tn, 0, 0, cGuard),
        vert(u0[1].capTop, tn, 0, 0, cGuard),
      );
      for (const u of u0)
        quad(
          1,
          vert(u.low, tn, 0, 0, cGuard),
          vert(u.G0, tn, 0, 0, cGuard),
          vert(u.capTop, tn, 0, 0, cGuard),
          vert(u.G1, tn, 0, 0, cGuard),
        );
      quad(
        1,
        vert(u0[0].G1, UP, 0, 0, cGuard),
        vert(u0[1].G1, UP, 0, 0, cGuard),
        vert(u0[0].inner[0], UP, 0, 0, cGuard),
        vert(u0[1].inner[0], UP, 0, 0, cGuard),
      );
      for (let k = 0; k < K; k++)
        quad(
          1,
          vert(u0[0].inner[k], FWD, 0, 0, cInner),
          vert(u0[1].inner[k], FWD, 0, 0, cInner),
          vert(u0[0].inner[k + 1], FWD, 0, 0, cInner),
          vert(u0[1].inner[k + 1], FWD, 0, 0, cInner),
        );
    } else endCap(u0, AFT);
    // 5. The break bulkhead where the foredeck steps up.
    for (let i = 0; i < S.length - 1; i++)
      if (S[i].cut) {
        const a = upper[i],
          b = upper[i + 1];
        quad(
          1,
          vert(a[0].inner[K], AFT, 0, 0, cInner),
          vert(a[1].inner[K], AFT, 0, 0, cInner),
          vert(b[0].inner[K], AFT, 0, 0, cInner),
          vert(b[1].inner[K], AFT, 0, 0, cInner),
        );
      }
    const g = new THREE.BufferGeometry(),
      all = [];
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    idx.forEach((list, k) => {
      g.addGroup(all.length, list.length, k);
      for (const v of list) all.push(v);
    });
    g.setIndex(all);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const mesh = p.mesh(g, [m.matHull, m.matPaint, m.matDeck], [0, 0, 0], null, parent);
    mesh.name = "Sculpted hull, bulwark and deck";
    mesh.userData.hull = true;
    if (!this.mesh) this.mesh = mesh;
    return mesh;
  }
}
