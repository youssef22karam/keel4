import * as THREE from "three";
import { TAU, V } from "../util.js";
import { VesselBuilder } from "../vessel-builder.js";

Object.assign(VesselBuilder.prototype, {
  monitor(kind, x, y, z, w, h, u, g) {
    const p = this.p,
      m = this.m;
    const screen = new THREE.Group();
    screen.name = kind + " display";
    screen.position.set(x, y, z);
    screen.rotation.order = "YXZ";
    screen.rotation.set(-0.38, Math.PI, 0);
    g.add(screen);
    p.round(w + 0.07 * u, h + 0.09 * u, 0.055 * u, 0, 0, 0, m.rubber, screen, 0.02 * u);
    p.mesh(new THREE.PlaneGeometry(w, h), m.display(kind), [0, 0, 0.034 * u], null, screen);
    // Pedestal stanchion into the console top (tiny < 0.15 m buttons & knobs omitted):
    p.round(0.085 * u, 0.1 * u, 0.06 * u, x, y - h * 0.46 - 0.05 * u, z - 0.015 * u, m.dark, g, 0.016 * u);
    const action = kind === "radar" ? "radar" : kind === "chart" ? "chart" : null;
    if (action) this.addHitBox(g, [x, y, z], [w + 0.08 * u, h + 0.1 * u, 0.24 * u], action);
  },
  steeringWheel(x, y, z, u, g) {
    const p = this.p,
      m = this.m,
      w = this.liveGroup("Helm steering wheel", g, [x, y, z], "wheel");
    w.rotation.x = -0.18;
    this.wheel = w;
    const R = 0.24 * u,
      classic = this.dna.steeringStyle === "classic";
    const baseMat = classic ? m.matWood : m.matDark;
    const wheelSlot = (color) => ({ material: baseMat, color });
    const wRim = wheelSlot(classic ? m.wood.color : m.rubber.color);
    const wChrome = wheelSlot(m.chrome.color);
    const wTrim = wheelSlot(m.trim.color);
    const wDark = wheelSlot(m.dark.color);
    p.torus(R, 0.024 * u, 0, 0, 0, wRim, w, null, TAU, 8, 16);
    const spokes = classic ? 6 : 3;
    for (let i = 0; i < spokes; i++) {
      const a = (i * TAU) / spokes,
        tip = [Math.sin(a) * R, Math.cos(a) * R, 0];
      p.rod([0, 0, 0.022 * u], tip, 0.012 * u, wChrome, w, 6);
      if (classic) {
        const profile = [
          new THREE.Vector2(0.01 * u, 0),
          new THREE.Vector2(0.018 * u, 0.012 * u),
          new THREE.Vector2(0.016 * u, 0.052 * u),
          new THREE.Vector2(0.01 * u, 0.068 * u),
        ];
        const handle = p.mesh(new THREE.LatheGeometry(profile, 8), wRim, [Math.sin(a) * R, Math.cos(a) * R, 0], null, w);
        handle.quaternion.setFromUnitVectors(V(0, 1, 0), V(Math.sin(a), Math.cos(a), 0));
      }
    }
    p.cylinder(0.055 * u, 0.065 * u, 0.06 * u, 0, 0, 0.012 * u, wTrim, w, [Math.PI / 2, 0, 0], 12);
    p.cylinder(0.038 * u, 0.038 * u, 0.008 * u, 0, 0, 0.048 * u, wDark, w, [Math.PI / 2, 0, 0], 10);
  },
  switchPanel(x, y, z, u, g, width) {
    const p = this.p,
      m = this.m;
    if (Math.max(width, 0.21 * u) < 0.15) return;
    const panel = new THREE.Group();
    panel.position.set(x, y, z);
    panel.rotation.x = -Math.PI / 2;
    g.add(panel);
    p.round(width, 0.21 * u, 0.022 * u, 0, 0, 0, m.dark, panel, 0.016 * u);
  },
  compass(x, y, z, u, g) {
    const p = this.p,
      m = this.m;
    if (0.18 * u < 0.15) return;
    p.cylinder(0.078 * u, 0.09 * u, 0.045 * u, x, y + 0.022 * u, z, m.trim, g, null, 12);
    p.mesh(new THREE.CircleGeometry(0.068 * u, 12), m.dial("barometer"), [x, y + 0.048 * u, z], [-Math.PI / 2, 0, 0], g);
    p.sphere(0.07 * u, 0.03 * u, 0.07 * u, x, y + 0.055 * u, z, m.glass, g);
  },
  helmSeat(x, z, u, g) {
    const p = this.p,
      m = this.m;
    if (this.dna.grade === "workboat") {
      const stool = new THREE.Group();
      stool.position.set(x, 0, z);
      g.add(stool);
      stool.name = "Helm stool";
      p.cylinder(0.21 * u, 0.24 * u, 0.035 * u, 0, 0.07 * u, 0, m.dark, stool, null, 12);
      p.cylinder(0.058 * u, 0.075 * u, 0.46 * u, 0, 0.31 * u, 0, m.metal, stool, null, 10);
      p.cylinder(0.09 * u, 0.09 * u, 0.1 * u, 0, 0.13 * u, 0, m.dark, stool, null, 10);
      p.round(0.5 * u, 0.12 * u, 0.46 * u, 0, 0.58 * u, 0, m.dark, stool, 0.035 * u);
      p.round(0.46 * u, 0.14 * u, 0.42 * u, 0, 0.66 * u, 0, m.leather, stool, 0.055 * u);
      p.round(0.46 * u, 0.42 * u, 0.12 * u, 0, 0.94 * u, -0.2 * u, m.dark, stool, 0.05 * u, [-0.08, 0, 0]);
      p.round(0.4 * u, 0.36 * u, 0.1 * u, 0, 0.95 * u, -0.15 * u, m.leather, stool, 0.045 * u, [-0.08, 0, 0]);
      this.colliders.push({ x, z, w: 0.6 * u, d: 0.62 * u });
      return;
    }
    const seat = new THREE.Group();
    seat.position.set(x, 0, z);
    g.add(seat);
    seat.name = "Captain suspension chair";
    p.cylinder(0.22 * u, 0.27 * u, 0.042 * u, 0, 0.08 * u, 0, m.dark, seat, null, 12);
    p.cylinder(0.075 * u, 0.1 * u, 0.38 * u, 0, 0.28 * u, 0, m.chrome, seat, null, 10);
    p.torus(0.2 * u, 0.015 * u, 0, 0.26 * u, 0, m.chrome, seat, [Math.PI / 2, 0, 0], TAU, 6, 14);
    p.round(0.58 * u, 0.1 * u, 0.54 * u, 0, 0.58 * u, 0, m.dark, seat, 0.04 * u);
    p.round(0.54 * u, 0.13 * u, 0.5 * u, 0, 0.66 * u, 0.014 * u, m.leather, seat, 0.06 * u);
    p.round(0.56 * u, 0.56 * u, 0.15 * u, 0, 0.96 * u, -0.22 * u, m.dark, seat, 0.065 * u, [-0.1, 0, 0]);
    p.round(0.46 * u, 0.5 * u, 0.12 * u, 0, 0.98 * u, -0.16 * u, m.leather, seat, 0.055 * u, [-0.1, 0, 0]);
    p.round(0.34 * u, 0.14 * u, 0.13 * u, 0, 1.32 * u, -0.25 * u, m.leather, seat, 0.05 * u);
    for (const s of [-1, 1]) {
      p.rod([s * 0.24 * u, 0.58 * u, -0.06 * u], [s * 0.3 * u, 0.86 * u, -0.03 * u], 0.017 * u, m.chrome, seat, 6);
      p.round(0.08 * u, 0.06 * u, 0.34 * u, s * 0.3 * u, 0.88 * u, 0.03 * u, m.leather, seat, 0.028 * u);
    }
    this.colliders.push({ x, z, w: 0.68 * u, d: 0.72 * u });
  },
});
