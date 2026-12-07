import * as THREE from "three";
import { TAU } from "../util.js";
import { VesselBuilder } from "../vessel-builder.js";

Object.assign(VesselBuilder.prototype, {
  chartTable(x, z, w, depth, u, g) {
    const p = this.p,
      m = this.m;
    p.box(w, 0.75 * u, depth, x, 0.48 * u, z, m.wood, g);
    p.box(w + 0.05 * u, 0.052 * u, depth + 0.05 * u, x, 0.89 * u, z, m.wood, g);
    p.box(w * 0.95, 0.042 * u, 0.024 * u, x, 0.92 * u, z + depth * 0.5, m.trim, g);
    for (let k = 0; k < 3; k++) {
      const y = 0.26 * u + k * 0.2 * u;
      p.box(w * 0.9, 0.17 * u, 0.024 * u, x, y, z + depth * 0.5 + 0.012 * u, m.wood, g);
    }
    p.mesh(
      new THREE.PlaneGeometry(w * 0.64, depth * 0.7),
      m.chartPaper(),
      [x - 0.05 * u, 0.925 * u, z + 0.02 * u],
      [-Math.PI / 2, 0, -0.03],
      g,
    );
  },
  bookshelf(x, y, z, w, u, g) {
    const p = this.p,
      m = this.m,
      r = this.fitR,
      d = this.dna,
      cap = d.grade === "luxury" ? 24 : 9;
    p.box(w + 0.05 * u, 0.038 * u, 0.23 * u, x, y, z, m.wood, g);
    for (const s of [-1, 1]) p.box(0.024 * u, 0.3 * u, 0.23 * u, x + s * w * 0.51, y + 0.13 * u, z, m.wood, g);
    p.rod([x - w * 0.5, y + 0.12 * u, z + 0.11 * u], [x + w * 0.5, y + 0.12 * u, z + 0.11 * u], 0.008 * u, m.trim, g, 6);
    let bx = x - w * 0.46,
      index = 0;
    while (bx < x + w * 0.44) {
      const bw = r.range(0.036, 0.064) * u,
        bh = r.range(0.18, 0.26) * u,
        mat = m.bookMats[index % 5];
      if (Math.max(bw, bh, 0.17 * u) >= 0.15) p.box(bw, bh, 0.17 * u, bx + bw * 0.5, y + 0.024 * u + bh * 0.5, z + 0.004 * u, mat, g);
      bx += bw + 0.006 * u;
      index++;
      if (index > cap) break;
    }
  },
  wallClock(x, y, z, R, g, kind) {
    const p = this.p,
      m = this.m;
    if (R * 2 < 0.15) return;
    p.cylinder(R * 1.06, R * 1.06, R * 0.2, x, y, z, m.trim, g, [Math.PI / 2, 0, 0], 12);
    p.mesh(new THREE.CircleGeometry(R * 0.88, 12), m.dial(kind), [x, y, z + R * 0.12], null, g);
  },
  // Small loose props under 0.15 m dropped per interior budget:
  mug() {},
  binoculars() {},
  plant() {},
  vhf(x, y, z, u, g) {
    const p = this.p,
      m = this.m;
    if (0.2 * u < 0.15) return;
    p.box(0.2 * u, 0.095 * u, 0.095 * u, x, y, z, m.dark, g);
  },
  deskLamp(x, y, z, u, g) {
    const p = this.p,
      m = this.m;
    if (0.36 * u < 0.15) return;
    p.cylinder(0.08 * u, 0.095 * u, 0.022 * u, x, y + 0.012 * u, z, m.trim, g, null, 10);
    p.rod([x, y + 0.022 * u, z], [x, y + 0.26 * u, z], 0.011 * u, m.trim, g, 6);
    p.rod([x, y + 0.26 * u, z], [x - 0.11 * u, y + 0.36 * u, z + 0.05 * u], 0.011 * u, m.trim, g, 6);
    p.cylinder(0.046 * u, 0.095 * u, 0.075 * u, x - 0.11 * u, y + 0.35 * u, z + 0.05 * u, m.trim, g, [0, 0, -0.3], 10);
  },
  extinguisher(x, y, z, u, g) {
    const p = this.p,
      m = this.m;
    if (0.3 * u < 0.15) return;
    p.cylinder(0.064 * u, 0.06 * u, 0.3 * u, x, y, z, m.red, g, null, 10);
    p.sphere(0.064 * u, 0.045 * u, 0.064 * u, x, y + 0.15 * u, z, m.red, g);
    p.cylinder(0.016 * u, 0.017 * u, 0.045 * u, x, y + 0.19 * u, z, m.chrome, g, null, 8);
  },
});
