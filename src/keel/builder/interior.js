import * as THREE from "three";
import { TAU } from "../util.js";
import { VesselBuilder } from "../vessel-builder.js";

Object.assign(VesselBuilder.prototype, {
  // A CHEAP COASTAL BOAT'S INTERIOR: painted steel shelf, open lockers, vinyl bench,
  // logbook, a clock and a fire bottle. Honest, simple, and worth its budget.
  workboatInterior(g, o) {
    const { W, D, H, u, doorW } = o,
      p = this.p,
      m = this.m,
      d = this.dna,
      back = -D * 0.5 + 0.07 * u,
      S = d.helmSide;
    const bw = Math.min(W * 0.34, 1.3 * u, W * 0.5 - doorW * 0.6 - 0.12 * u),
      bx = -S * (doorW * 0.6 + bw * 0.5);
    if (bw < 0.45 * u) {
      this.wallClock(-S * W * 0.2, H * 0.66, back + 0.04 * u, 0.115 * u, g, "clock");
      return;
    }
    p.round(bw, 0.034 * u, 0.27 * u, bx, 1.24 * u, back + 0.16 * u, m.metal, g, 0.009 * u);
    for (const s of [-1, 1])
      p.rod([bx + s * bw * 0.44, 1.09 * u, back + 0.26 * u], [bx + s * bw * 0.44, 1.24 * u, back + 0.09 * u], 0.013 * u, m.metal, g, 6);
    if (0.25 * u >= 0.15) p.box(0.25 * u, 0.058 * u, 0.18 * u, bx - bw * 0.22, 1.285 * u, back + 0.15 * u, m.bookMats[1], g, [0, 0.14, 0]);
    if (0.17 * u >= 0.15) p.box(0.17 * u, 0.115 * u, 0.12 * u, bx + bw * 0.02, 1.31 * u, back + 0.15 * u, m.dark, g);
    p.round(bw, 0.4 * u, 0.33 * u, bx, 0.29 * u, back + 0.2 * u, m.metal, g, 0.013 * u);
    p.box(bw * 0.94, 0.014 * u, 0.28 * u, bx, 0.48 * u, back + 0.2 * u, m.dark, g);
    const rope = [];
    for (let i = 0; i < 24; i++) {
      const a = i * 1.3,
        rr = 0.115 * u * (0.45 + (0.55 * i) / 23);
      rope.push([bx + Math.cos(a) * rr, 0.52 * u + Math.abs(Math.sin(a * 0.5)) * 0.012 * u, back + 0.2 * u + Math.sin(a) * rr]);
    }
    p.pipe(rope, 0.011 * u, m.rope, g, false, 24, 4);
    this.colliders.push({ x: bx, z: back + 0.2 * u, w: bw + 0.1 * u, d: 0.45 * u });
    const lx = bx,
      len = bw;
    p.round(len, 0.36 * u, 0.46 * u, lx, 0.24 * u, back + 0.25 * u, m.metal, g, 0.016 * u);
    p.round(len - 0.04 * u, 0.11 * u, 0.42 * u, lx, 0.47 * u, back + 0.25 * u, m.leather, g, 0.045 * u);
    p.round(len - 0.04 * u, 0.44 * u, 0.11 * u, lx, 0.76 * u, back + 0.07 * u, m.leather, g, 0.04 * u, [-0.06, 0, 0]);
    for (const s of [-1, 1])
      p.rod([lx + s * len * 0.42, 0.47 * u, back + 0.06 * u], [lx + s * len * 0.42, 0.96 * u, back + 0.05 * u], 0.015 * u, m.metal, g, 6);
    this.colliders.push({ x: lx, z: back + 0.24 * u, w: len + 0.1 * u, d: 0.55 * u });
    this.wallClock(-S * W * 0.2, H * 0.66, back + 0.04 * u, 0.115 * u, g, "clock");
    this.extinguisher(S * doorW * 0.6, 0.4 * u, back + 0.09 * u, 0.78 * u, g);
    const ox = S * doorW * 0.3;
    p.box(0.3 * u, 0.5 * u, 0.075 * u, ox, 1.36 * u, back + 0.09 * u, m.orange, g);
    p.box(0.21 * u, 0.13 * u, 0.09 * u, ox, 1.66 * u, back + 0.09 * u, m.orange, g);
  },
  // Working gear stowed against the wheelhouse bulkhead: coiled lines, bucket, deck brush.
  gearStowage(g, o) {
    const { W, D, u } = o,
      p = this.p,
      m = this.m,
      S = this.dna.helmSide,
      back = -D * 0.5 + 0.07 * u;
    const x = -S * (W * 0.3);
    p.rod([x, 1.34 * u, back + 0.03 * u], [x, 1.5 * u, back + 0.03 * u], 0.015 * u, m.metal, g, 6);
    const coil = [];
    for (let i = 0; i < 24; i++) {
      const a = i * 1.3,
        rr = 0.13 * u * (0.4 + (0.6 * i) / 23);
      coil.push([x + Math.cos(a) * rr, 1.1 * u + Math.sin(a) * rr, back + 0.075 * u]);
    }
    p.pipe(coil, 0.011 * u, m.rope, g, false, 24, 4);
    p.cylinder(0.1 * u, 0.115 * u, 0.2 * u, x - 0.34 * u, 0.1 * u, back + 0.22 * u, m.accent, g, null, 10);
    p.torus(0.1 * u, 0.01 * u, x - 0.34 * u, 0.2 * u, back + 0.22 * u, m.dark, g, [Math.PI / 2, 0, 0], TAU, 5, 12);
    p.rod([x - 0.34 * u, 0.06 * u, back + 0.22 * u], [x - 0.3 * u, 0.66 * u, back + 0.3 * u], 0.014 * u, m.wood, g, 6);
    p.box(0.17 * u, 0.028 * u, 0.11 * u, x - 0.3 * u, 0.68 * u, back + 0.31 * u, m.dark, g);
  },
  fineJoinery(g, o) {
    const { W, D, H, u, doorW } = o,
      p = this.p,
      m = this.m,
      d = this.dna,
      r = this.fitR,
      back = -D * 0.5 + 0.09 * u,
      sideRun = W * 0.365 - doorW * 0.66;
    if (sideRun < 0.65 * u) return;
    const S = d.helmSide;
    const length = Math.min(sideRun - 0.1 * u, 2.15 * u) * r.range(0.91, 1),
      cx = S * (doorW * 0.65 + length * 0.5),
      depth = 0.55 * u;

    if (d.hasSettee) {
      p.round(length, 0.38 * u, depth, cx, 0.28 * u, back + depth * 0.5, m.wood, g, 0.04 * u);
      p.round(length + 0.012 * u, 0.06 * u, depth + 0.01 * u, cx, 0.48 * u, back + depth * 0.5, m.trim, g, 0.022 * u);
      const n = Math.max(2, Math.round(length / (0.6 * u)));
      for (let i = 0; i < n; i++) {
        const xx = cx + ((i - (n - 1) * 0.5) * length) / n,
          sw = length / n - 0.016 * u;
        p.round(sw, 0.12 * u, 0.5 * u, xx, 0.57 * u, back + 0.3 * u, m.leather, g, 0.055 * u);
        p.round(sw, 0.46 * u, 0.11 * u, xx, 0.88 * u, back + 0.1 * u, m.leather, g, 0.05 * u, [-0.07, 0, 0]);
      }
      const frameW = Math.min(length * 0.82, 1.45 * u),
        frameH = frameW * 0.62,
        fy = Math.min(H - 0.52 * u, 1.88 * u);
      p.box(frameW + 0.09 * u, frameH + 0.09 * u, 0.04 * u, cx, fy, back - 0.015 * u, m.trim, g);
      p.box(frameW + 0.05 * u, frameH + 0.05 * u, 0.048 * u, cx, fy, back + 0.001 * u, m.wood, g);
      p.mesh(
        new THREE.PlaneGeometry(frameW, frameH),
        d.grade === "luxury" ? m.artwork(r) : m.chartPaper(),
        [cx, fy, back + 0.028 * u],
        null,
        g,
      );
      this.colliders.push({ x: cx, z: back + 0.28 * u, w: length + 0.1 * u, d: 0.65 * u });
    } else {
      p.box(length, 1.62 * u, 0.44 * u, cx, 0.81 * u, back + 0.24 * u, m.wood, g);
      for (let k = 0; k < 3; k++) p.box(length * 0.92, 0.03 * u, 0.028 * u, cx, 0.42 * u + k * 0.52 * u, back + 0.47 * u, m.trim, g);
      this.colliders.push({ x: cx, z: back + 0.26 * u, w: length + 0.1 * u, d: 0.55 * u });
    }

    const dw = Math.min(sideRun - 0.1 * u, 1.6 * u),
      dx = -S * (doorW * 0.65 + dw * 0.5),
      dz = back + 0.28 * u;
    if (d.hasChartTable) {
      this.chartTable(dx, dz, dw, 0.55 * u, u, g);
      this.bookshelf(dx, 1.44 * u, back + 0.09 * u, Math.min(dw, 1.2 * u), u, g);
      this.deskLamp(dx + dw * 0.35, 0.92 * u, dz - 0.15 * u, u, g);
      this.colliders.push({ x: dx, z: dz, w: dw + 0.08 * u, d: 0.66 * u });
    }
    this.wallClock(dx - 0.2 * u, Math.min(H - 0.34 * u, 2.15 * u), back + 0.04 * u, 0.12 * u, g, "clock");
    this.wallClock(dx + 0.19 * u, Math.min(H - 0.34 * u, 2.15 * u), back + 0.04 * u, 0.11 * u, g, "barometer");
    this.extinguisher(-S * doorW * 0.62, 0.4 * u, back + 0.1 * u, 0.82 * u, g);
  },
});
