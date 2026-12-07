import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { TAU, V, clamp, lerp } from "./util.js";
import { Materials, Parts, applyVertexColor } from "./materials.js";
import { HullSculptor } from "./hull-sculptor.js";
import { collectFitPoints, visibleBounds } from "./fit.js";

function normalizeForMerge(g, needsColor) {
  let out = g.clone();
  if (out.index) {
    const n = out.toNonIndexed();
    out.dispose();
    out = n;
  }
  for (const k of Object.keys(out.attributes)) if (!["position", "normal", "uv", "color"].includes(k)) out.deleteAttribute(k);
  if (!out.attributes.uv) out.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  if (!out.attributes.normal) out.computeVertexNormals();
  if (needsColor && !out.attributes.color) applyVertexColor(out, "#ffffff");
  if (!needsColor && out.attributes.color) out.deleteAttribute("color");
  return out;
}

export function batchStatics(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(),
    buckets = new Map(),
    remove = [],
    old = new Set();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.userData.live) return;
    for (let q = o.parent; q && q !== root; q = q.parent) if (q.userData.live) return;
    const g = normalizeForMerge(o.geometry, Boolean(o.material.vertexColors));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const key = o.material.uuid + ":" + o.castShadow + ":" + o.receiveShadow;
    if (!buckets.has(key)) buckets.set(key, { material: o.material, cast: o.castShadow, receive: o.receiveShadow, geos: [] });
    buckets.get(key).geos.push(g);
    remove.push(o);
    old.add(o.geometry);
  });
  remove.forEach((o) => o.removeFromParent());
  old.forEach((g) => g.dispose());
  for (const b of buckets.values()) {
    const geo = mergeGeometries(b.geos, false);
    b.geos.forEach((g) => g.dispose());
    if (!geo) throw new Error("A static assembly could not be merged.");
    const mesh = new THREE.Mesh(geo, b.material);
    mesh.name = b.material.name;
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    root.add(mesh);
  }
}

export function disposeVessel(v) {
  if (!v) return;
  const geos = new Set(),
    mats = new Set(v.m?.all || []),
    tex = new Set(v.m?.textures || []);
  v.root.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
    if (o.isInstancedMesh) o.dispose();
  });
  for (const m of mats) {
    for (const value of Object.values(m)) if (value?.isTexture) tex.add(value);
    m.dispose();
  }
  geos.forEach((g) => g.dispose());
  tex.forEach((t) => t.dispose());
  v.root.removeFromParent();
}

export class VesselBuilder {
  constructor(d) {
    this.dna = d;
    this.root = new THREE.Group();
    this.root.name = `KEEL / ${d.name}`;
    this.m = new Materials(d);
    this.p = new Parts(this.root);
    this.hull = new HullSculptor(d, d.multi ? { B: d.B * 0.48 } : {});
    this.hulls = [this.hull];
    this.r = d.stream("outfitting");
    this.fitR = d.stream("fine-fitout:" + d.revision);
    this.animators = [];
    this.hitTargets = [];
    this.hitBoxes = [];
    this.roofs = [];
    this.lights = [];
    this.colliders = [];
    this.railAudit = [];
    this.occupied = [];
    this.equipment = new Set();
    this.parts = [];
    this.radarRange = 6;
    this.steering = 0;
    this.throttle = 0.42;
    this.layoutFits = true;
    this.doors = [];
    this.unit = 1;
  }
  addHitBox(parent, center, size, action) {
    if (!action) return;
    const min = V(center[0] - size[0] * 0.5, center[1] - size[1] * 0.5, center[2] - size[2] * 0.5);
    const max = V(center[0] + size[0] * 0.5, center[1] + size[1] * 0.5, center[2] + size[2] * 0.5);
    this.hitBoxes.push({ parent, box: new THREE.Box3(min, max), action });
  }
  liveGroup(name, parent = this.root, pos = [0, 0, 0], action = null) {
    const g = new THREE.Group();
    g.name = name;
    g.userData.live = true;
    g.position.set(...pos);
    if (action) {
      g.userData.action = action;
      this.hitTargets.push(g);
    }
    parent.add(g);
    return g;
  }
  attach(g, t, q, side, offset = 0.015) {
    const h = this.hull,
      n = h.normal(t, q, side);
    g.position.copy(h.point(t, q, side).addScaledVector(n, offset));
    g.quaternion.setFromUnitVectors(V(0, 0, 1), n);
    return g;
  }
  stairs(x, z, y, height, width) {
    const p = this.p,
      m = this.m,
      n = Math.ceil(height / 0.24),
      run = 2.1;
    for (let i = 0; i < n; i++)
      p.box(width, 0.07, run / n + 0.035, x, y + ((i + 1) * height) / n, z - run / 2 + (i * run) / n, m.metal, this.root);
    for (const s of [-1, 1]) {
      p.rod([x + s * width * 0.46, y + 0.1, z - run / 2], [x + s * width * 0.46, y + height, z + run / 2], 0.034, m.dark);
      p.rod([x + s * width * 0.46, y + 0.93, z - run / 2], [x + s * width * 0.46, y + height + 0.9, z + run / 2], 0.024, m.rail);
      for (let k = 0; k <= 3; k++)
        p.rod(
          [x + s * width * 0.46, y + (height * k) / 3, z - run / 2 + (run * k) / 3],
          [x + s * width * 0.46, y + (height * k) / 3 + 0.9, z - run / 2 + (run * k) / 3],
          0.02,
          m.rail,
        );
    }
  }
  mast() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      u = clamp(d.L / 38, 0.7, 2.6),
      g = this.roofs[0],
      y = (this.roofMount?.y ?? this.H + 0.12 * u) + 0.04 * u,
      h = clamp(d.L * 0.12, 2.2, 10) * d.mastK,
      z = -this.D * 0.16;
    // Use matPaint color-tagged variants on the removable roof so roof geometry merges into <= 3 draw calls.
    const rDark = { material: m.matPaint, color: m.dark.color };
    const rMetal = { material: m.matPaint, color: m.metal.color };
    const rRubber = { material: m.matPaint, color: m.rubber.color };
    p.cylinder(0.055 * u, 0.13 * u, h, 0, y + h * 0.5, z, m.body, g, null, 10);
    p.cylinder(0.17 * u, 0.22 * u, 0.1 * u, 0, y, z, rDark, g, null, 10);
    for (const s of [-1, 1]) {
      p.rod([s * this.W * 0.22, y + 0.1, z], [0, y + h * 0.58, z], 0.034 * u, m.body, g, 6);
      p.rod([0, y + h * 0.85, z], [s * this.W * 0.32, y + 0.1, -this.D * 0.3], 0.008 * u, rMetal, g, 6);
      p.rod([s * 1.05 * u, y + h * 0.59, z], [s * 1.05 * u, y + h * 0.59 + 1.2 * u, z], 0.012 * u, rDark, g, 6);
    }
    p.round(2.5 * u, 0.09 * u, 0.15 * u, 0, y + h * 0.59, z, m.body, g, 0.03 * u);
    if (d.radarStyle === "array") {
      const radar = this.liveGroup("Rotating navigation scanner", g, [0, y + h * 0.45, z + 1.2 * u]);
      p.round(0.38 * u, 0.22 * u, 0.32 * u, 0, 0.1 * u, 0, m.body, radar, 0.05 * u);
      p.round(1.9 * u, 0.13 * u, 0.19 * u, 0, 0.3 * u, 0, m.rail, radar, 0.045 * u);
      p.box(1.65 * u, 0.028 * u, 0.012 * u, 0, 0.3 * u, 0.099 * u, rDark, radar);
      this.animators.push({ kind: "radar", object: radar, speed: 0.45 });
    } else {
      const rx = 0,
        ry = y + h * 0.45,
        rz = z + 1.2 * u;
      p.round(0.38 * u, 0.22 * u, 0.32 * u, rx, ry + 0.1 * u, rz, m.body, g, 0.05 * u);
      p.cylinder(0.43 * u, 0.43 * u, 0.12 * u, rx, ry + 0.24 * u, rz, rDark, g, null, 12);
      p.sphere(0.46 * u, 0.3 * u, 0.46 * u, rx, ry + 0.33 * u, rz, m.rail, g);
    }
    p.round(0.22 * u, 0.06 * u, 1.2 * u, 0, y + h * 0.45 - 0.04 * u, z + 0.6 * u, m.body, g, 0.016 * u);
    p.rod([0, y + h * 0.2, z], [0, y + h * 0.45, z + 1.2 * u], 0.035 * u, m.body, g, 6);
    // Pennant on masthead (merged with roof paint for 0 extra draw calls)
    p.box(0.02 * u, 0.43 * u, 0.68 * u, 0.02 * u, y + h * 0.85, z - 0.34 * u, m.accent, g);
    p.cylinder(0.09 * u, 0.13 * u, 0.15 * u, 0, y + h + 0.05 * u, z, rDark, g, null, 10);
    p.cylinder(0.075 * u, 0.075 * u, 0.07 * u, 0, y + h + 0.15 * u, z, m.led, g, null, 8);
    // Navigation sidelights mounted on the mast yardarm:
    for (const side of [-1, 1]) {
      const yardX = side * 1.18 * u,
        yardY = y + h * 0.59;
      p.round(0.08 * u, 0.11 * u, 0.07 * u, yardX, yardY + 0.06 * u, z, rDark, g, 0.01 * u);
      p.cylinder(
        0.034 * u,
        0.034 * u,
        0.06 * u,
        yardX,
        yardY + 0.06 * u,
        z + 0.01 * u,
        side === 1 ? m.green : m.port,
        g,
        [Math.PI / 2, 0, 0],
        8,
      );
    }
    if (d.tier >= 2 && !this.hasFunnel)
      for (const side of [-1, 1]) {
        const sx = side * this.W * 0.3,
          sz = -this.D * 0.3,
          eh = 1.8 * u;
        p.cylinder(0.16 * u, 0.22 * u, eh, sx, y + eh * 0.5, sz, m.body, g, null, 10);
        p.cylinder(0.18 * u, 0.18 * u, 0.16 * u, sx, y + eh * 0.76, sz, m.accent, g, null, 10);
        p.cylinder(0.175 * u, 0.175 * u, 0.16 * u, sx, y + eh - 0.05 * u, sz, rRubber, g, null, 10);
        p.torus(0.17 * u, 0.012 * u, sx, y + eh + 0.03 * u, sz, rMetal, g, [Math.PI / 2, 0, 0], TAU, 6, 12);
      }
    if (d.tier >= 3)
      for (const side of [-1, 1]) {
        p.cylinder(0.5 * u, 0.5 * u, 0.13 * u, side * this.W * 0.31, this.H + 0.22, -this.D * 0.25, rDark, g, null, 12);
        p.sphere(0.5 * u, 0.52 * u, 0.5 * u, side * this.W * 0.31, this.H + 0.38, -this.D * 0.25, m.rail, g);
      }
  }
  propeller(g, R, hand = 1) {
    const p = this.p,
      m = this.m;
    p.cylinder(R * 0.16, R * 0.22, R * 0.55, 0, 0, 0, m.bronze, g, [Math.PI / 2, 0, 0], 10);
    p.sphere(R * 0.16, R * 0.16, R * 0.23, 0, 0, -R * 0.32, m.bronze, g);
    for (let k = 0; k < this.dna.propellerBlades; k++) {
      const pos = [],
        uv = [],
        ids = [],
        nr = 6,
        nc = 4;
      for (let i = 0; i <= nr; i++) {
        const t = i / nr,
          rr = lerp(R * 0.16, R, t),
          chord = R * (0.5 * Math.sin(Math.PI * lerp(0.1, 0.99, t)) + 0.035),
          sweep = R * 0.24 * t * t;
        for (let j = 0; j <= nc; j++) {
          const c = (j / nc - 0.5) * chord;
          pos.push(c * Math.cos(0.4) + sweep, rr, c * Math.sin(0.4) * hand + Math.sin((j / nc) * Math.PI) * R * 0.025);
          uv.push(j / nc, t);
        }
      }
      for (let i = 0; i < nr; i++)
        for (let j = 0; j < nc; j++) {
          const a = i * (nc + 1) + j,
            b = a + nc + 1;
          ids.push(a, b, a + 1, a + 1, b, b + 1);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(ids);
      geo.computeVertexNormals();
      const blade = p.mesh(geo, m.blade, [0, 0, 0], null, g);
      blade.rotation.z = (k * TAU) / this.dna.propellerBlades;
    }
  }
  crane(x, y, z, u, yaw = Math.PI - 0.4) {
    const p = this.p,
      m = this.m,
      g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    this.root.add(g);
    p.cylinder(0.39 * u, 0.47 * u, 0.16 * u, 0, 0.08 * u, 0, m.dark, g, null, 10);
    p.cylinder(0.34 * u, 0.34 * u, 0.08 * u, 0, 0.2 * u, 0, m.metal, g, null, 10);
    p.round(0.5 * u, 1.15 * u, 0.55 * u, 0, 0.78 * u, 0, m.accent, g, 0.06 * u);
    const a = [0, 1.32 * u, 0],
      b = [0, 2.9 * u, 0.95 * u],
      c = [0, 3.3 * u, 2.75 * u];
    p.rod(a, b, 0.14 * u, m.accent, g, 6);
    p.rod(b, c, 0.105 * u, m.accent, g, 6);
    for (const q of [a, b]) {
      p.cylinder(0.19 * u, 0.19 * u, 0.5 * u, ...q, m.dark, g, [0, 0, Math.PI / 2], 10);
      p.cylinder(0.09 * u, 0.09 * u, 0.515 * u, ...q, m.metal, g, [0, 0, Math.PI / 2], 8);
    }
    p.rod([0.15 * u, 1.4 * u, 0.02 * u], [0.15 * u, 2.5 * u, 0.75 * u], 0.07 * u, m.dark, g, 6);
    p.rod([0.15 * u, 2 * u, 0.4 * u], [0.15 * u, 2.72 * u, 0.86 * u], 0.034 * u, m.chrome, g, 6);
    p.pipe(
      [
        [0.2 * u, 0.3 * u, 0],
        [0.2 * u, 1.6 * u, 0.1 * u],
        [0.19 * u, 2.95 * u, 0.96 * u],
        [0.16 * u, 3.35 * u, 2.7 * u],
      ],
      0.018 * u,
      m.rubber,
      g,
      false,
      10,
      4,
    );
    const hook = new THREE.Group();
    hook.position.set(...c);
    g.add(hook);
    p.rod([0, 0, 0], [0, -1.25 * u, 0], 0.011 * u, m.rope, hook, 6);
    p.torus(0.095 * u, 0.024 * u, 0, -1.32 * u, 0, m.dark, hook, [0, 0, 0.55], Math.PI * 1.67, 6, 12);
    this.r.range(0, 6); // preserve outfitting PRNG stream
  }
  windlass(x, y, z, u) {
    const p = this.p,
      m = this.m;
    p.round(1.02 * u, 0.11 * u, 0.67 * u, x, y + 0.07, z, m.dark, this.root, 0.04 * u);
    for (const s of [-1, 1]) {
      p.round(0.1 * u, 0.39 * u, 0.4 * u, x + s * 0.38 * u, y + 0.25 * u, z, m.body, this.root, 0.025 * u);
      p.cylinder(0.17 * u, 0.17 * u, 0.28 * u, x + s * 0.25 * u, y + 0.4 * u, z, m.metal, this.root, [0, 0, Math.PI / 2], 10);
      p.cylinder(0.21 * u, 0.21 * u, 0.05 * u, x + s * 0.39 * u, y + 0.4 * u, z, m.dark, this.root, [0, 0, Math.PI / 2], 10);
    }
    p.round(0.33 * u, 0.25 * u, 0.36 * u, x, y + 0.41 * u, z, m.accent, this.root, 0.05 * u);
    for (let k = 0; k < 9; k++) {
      const zz = z + 0.3 * u + k * 0.1 * u,
        yy = this.hull.deckHeight(zz) + 0.04;
      p.torus(0.033 * u, 0.01 * u, x, yy, zz, m.metal, this.root, k % 2 ? [0, Math.PI / 2, 0] : [Math.PI / 2, 0, 0], TAU, 4, 8);
    }
    // Bower anchors stowed against the topsides. Every fitting is sampled from the hull surface itself, so they follow the
    // flare of the bow and can never sink into the plating.
    const T = 0.855,
      off = 0.05 * u;
    for (const s of [-1, 1]) {
      const P = (q, dt = 0) => this.hull.point(T + dt, q, s).addScaledVector(this.hull.normal(T + dt, q, s), off),
        a = P(0.84),
        b = P(0.74),
        c = P(0.62);
      p.pipe([a, b, c], 0.03 * u, m.metal, this.root, false, 8, 5);
      const ring = p.torus(0.1 * u, 0.026 * u, a.x, a.y, a.z, m.dark, this.root, null, TAU, 5, 10);
      ring.quaternion.setFromUnitVectors(V(0, 0, 1), this.hull.normal(T, 0.84, s));
      for (const e of [-1, 1]) p.rod(c, P(0.66, e * 0.012), 0.034 * u, m.dark, this.root, 6);
    }
  }
  ropeCoil(x, y, z, r, parent = this.root) {
    const pts = [];
    for (let i = 0; i < 28; i++) {
      const a = i * 1.35,
        rr = r * lerp(0.35, 1, i / 27);
      pts.push([x + Math.cos(a) * rr, y + 0.018, z + Math.sin(a) * rr]);
    }
    this.p.pipe(pts, 0.012 * clamp(r / 0.25, 0.5, 2), this.m.rope, parent, false, 28, 4);
  }
  crates(x, y, z, u) {
    const p = this.p,
      m = this.m;
    for (let ix = 0; ix < 2; ix++)
      for (let level = 0; level < 3; level++) {
        const xx = x + ix * 0.72 * u,
          yy = y + level * 0.34 * u;
        p.box(0.62 * u, 0.045 * u, 0.48 * u, xx, yy + 0.035 * u, z, m.bookMats[0]);
        for (const s of [-1, 1])
          for (let k = 0; k < 2; k++) {
            p.box(0.62 * u, 0.055 * u, 0.026 * u, xx, yy + 0.12 * u + k * 0.14 * u, z + s * 0.23 * u, m.bookMats[0]);
            p.box(0.025 * u, 0.055 * u, 0.48 * u, xx + s * 0.3 * u, yy + 0.12 * u + k * 0.14 * u, z, m.bookMats[0]);
          }
        for (const a of [-1, 1])
          for (const b of [-1, 1]) p.box(0.035 * u, 0.3 * u, 0.035 * u, xx + a * 0.29 * u, yy + 0.18 * u, z + b * 0.22 * u, m.bookMats[0]);
      }
  }
  trinket(x, y, z, u, g, r, kind = null, interior = false) {
    const p = this.p,
      m = this.m,
      mats = [m.ceramic, m.metal, m.bronze, m.orange, m.accent, m.dark, m.red, m.rubber],
      mat = r.pick(mats),
      k = kind ?? r.int(0, 4);
    if (k <= 1) {
      const h = r.range(0.07, 0.3) * u,
        n = r.int(4, 8),
        base = r.range(0.025, 0.085) * u,
        freq = r.range(0.5, 2.2),
        amp = r.range(-0.45, 0.55),
        neck = r.range(0.25, 1);
      const segs = Math.min(12, r.pick([6, 8, 12, 28])),
        hasCap = r.next() > 0.45,
        capH = hasCap ? r.range(0.01, 0.03) * u : 0,
        capMat = hasCap ? r.pick(mats) : null,
        hasHandle = r.next() > 0.7;
      if (interior && Math.max(h, base * 2) < 0.15) return;
      const pts = [new THREE.Vector2(0, 0)];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        let w = base * (1 + Math.sin(t * Math.PI * freq) * amp);
        if (t > 0.7) w *= lerp(1, neck, (t - 0.7) / 0.3);
        pts.push(new THREE.Vector2(Math.max(0.004 * u, w), t * h));
      }
      pts.push(new THREE.Vector2(0, h));
      p.mesh(new THREE.LatheGeometry(pts, segs), mat, [x, y, z], null, g);
      if (hasCap && (!interior || capH >= 0.15)) {
        const top = pts[pts.length - 2].x;
        p.cylinder(top * 1.08, top * 1.08, capH, x, y + h, z, capMat, g, null, 10);
      }
      if (hasHandle && !interior) p.torus(base * 0.6, 0.004 * u, x + base * 1.1, y + h * 0.55, z, mat, g, [0, 0, Math.PI / 2], TAU, 5, 10);
    } else if (k === 2) {
      const w = r.range(0.1, 0.42) * u,
        h = r.range(0.05, 0.26) * u,
        dd = r.range(0.08, 0.32) * u,
        yaw = r.range(-0.7, 0.7),
        rad = Math.min(w, h, dd) * r.range(0.05, 0.35);
      const hasTop = r.next() > 0.4,
        topFrac = hasTop ? r.range(0.3, 0.6) : 0,
        hasBand = r.next() > 0.6,
        bandMat = hasBand ? r.pick(mats) : null;
      if (interior && Math.max(w, h, dd) < 0.15) return;
      p.round(w, h, dd, x, y + h / 2, z, mat, g, rad, [0, yaw, 0]);
      if (hasTop && !interior) p.round(w * topFrac, 0.018 * u, 0.028 * u, x, y + h + 0.01 * u, z, m.dark, g, 0.007 * u, [0, yaw, 0]);
      if (hasBand && !interior) p.round(w * 1.01, h * 0.12, dd * 1.01, x, y + h * 0.72, z, bandMat, g, 0.004 * u, [0, yaw, 0]);
    } else if (k === 3) {
      let yy = y;
      const c = r.int(2, 5);
      for (let i = 0; i < c; i++) {
        const w = r.range(0.11, 0.26) * u,
          h = r.range(0.018, 0.06) * u,
          dScale = r.range(0.6, 1.3),
          ox = r.range(-0.01, 0.01) * u,
          bm = r.pick(m.bookMats),
          rotY = r.range(-0.45, 0.45);
        if (!interior || Math.max(w, h, w * dScale) >= 0.15)
          p.round(w, h, w * dScale, x + ox, yy + h / 2, z, bm, g, 0.004 * u, [0, rotY, 0]);
        yy += h;
      }
    } else {
      const w = r.range(0.16, 0.3) * u,
        h = r.range(0.22, 0.38) * u,
        dd = r.range(0.08, 0.16) * u,
        cm = r.pick([m.red, m.orange, m.accent, m.dark]);
      if (interior && Math.max(w, h, dd) < 0.15) return;
      p.round(w, h, dd, x, y + h / 2, z, cm, g, 0.02 * u);
      p.rod([x - w * 0.3, y + h + 0.03 * u, z], [x + w * 0.1, y + h + 0.03 * u, z], 0.012 * u, m.dark, g, 6);
      if (!interior) p.cylinder(0.018 * u, 0.022 * u, 0.06 * u, x + w * 0.32, y + h + 0.02 * u, z, m.dark, g, [0, 0, -0.4], 8);
    }
  }
  openConsole(g) {
    const d = this.dna,
      p = this.p,
      m = this.m,
      W = this.W,
      D = this.D,
      H = this.H,
      u = H / 2.2,
      h = this.hull,
      z = this.bridgeZ;
    const dw = Math.min(W, h.measure(z).half * 1.15),
      dd = D;
    const cwid = dw * 0.78,
      cdep = 0.55 * u,
      cz = dd * 0.22;
    p.round(cwid, 0.78 * u, cdep, 0, 0.39 * u, cz, m.console, g, 0.05 * u);
    p.round(cwid * 1.02, 0.05 * u, cdep + 0.07 * u, 0, 0.8 * u, cz, m.top, g, 0.02 * u);
    p.round(cwid * 0.88, 0.028 * u, 0.02 * u, 0, 0.835 * u, cz - cdep * 0.52, m.trim, g, 0.008 * u);
    const scr = d.screenCount >= 2 ? 2 : 1,
      sw = Math.min(0.58 * u, ((cwid - 0.1 * u) / scr) * 0.8);
    for (let i = 0; i < scr; i++)
      this.monitor(
        i === 0 ? "radar" : "chart",
        (i - (scr - 1) / 2) * (sw + 0.09 * u),
        0.84 * u + sw * 0.3,
        cz + 0.02 * u,
        sw,
        sw * 0.66,
        u,
        g,
      );
    const hx = d.helmSide * cwid * 0.3;
    if (d.steeringStyle !== "sport") {
      this.steeringWheel(hx, 0.98 * u, cz - cdep * 0.5 - 0.3 * u, u, g);
      p.rod([hx, 0.64 * u, cz - cdep * 0.42], [hx, 0.98 * u, cz - cdep * 0.5 - 0.28 * u], 0.045 * u, m.dark, g, 6);
    }
    const thPos = [-d.helmSide * cwid * 0.36, 0.82 * u, cz - 0.16 * u],
      th = new THREE.Group();
    th.position.set(...thPos);
    g.add(th);
    p.round(0.13 * u, 0.03 * u, 0.17 * u, 0, 0, 0, m.chrome, th, 0.015 * u);
    p.rod([0, 0.02 * u, 0.04 * u], [0, 0.25 * u, -0.08 * u], 0.013 * u, m.chrome, th, 6);
    p.round(0.052 * u, 0.042 * u, 0.095 * u, 0, 0.26 * u, -0.085 * u, m.rubber, th, 0.02 * u);
    this.addHitBox(g, [thPos[0], thPos[1] + 0.14 * u, thPos[2]], [0.24 * u, 0.32 * u, 0.28 * u], "throttle");
    this.compass(hx - d.helmSide * 0.3 * u, 0.83 * u, cz - 0.1 * u, u, g);
    const lz = cz - 1.2 * u;
    p.round(cwid * 0.72, 0.52 * u, 0.42 * u, 0, 0.3 * u, lz, m.dark, g, 0.05 * u);
    p.round(cwid * 0.68, 0.1 * u, 0.38 * u, 0, 0.57 * u, lz, m.leather, g, 0.045 * u);
    p.round(cwid * 0.68, 0.42 * u, 0.1 * u, 0, 0.88 * u, lz - 0.15 * u, m.leather, g, 0.04 * u, [-0.12, 0, 0]);
    this.colliders.push({ x: 0, z: cz, w: cwid + 0.2 * u, d: cdep + 0.5 * u }, { x: 0, z: lz, w: cwid * 0.8, d: 0.6 * u });
    const ttop = this.liveGroup("T-top frame and canvas", g);
    this.roofs.push(ttop);
    this.roof = ttop;
    const tMetal = { material: m.matPaint, color: m.metal.color },
      tDark = { material: m.matPaint, color: m.dark.color };
    const tw = cwid * 1.3,
      td = dd * 1.45,
      ty = H * 0.95;
    for (const sz of [-1, 1]) {
      const pz = cz + sz * td * 0.42,
        wz = this.bridgeZ + pz,
        room = this.sideRoom(wz - 0.1, wz + 0.1, h.mainDeckY + 0.03, h.mainDeckY + 0.5) - 0.1;
      for (const sx of [-1, 1]) {
        const px = Math.min(tw * 0.42, room);
        if (px < 0.25) continue;
        p.rod([sx * px, 0.035 * u, pz], [sx * Math.min(tw * 0.4, px), ty, pz], 0.024 * u, tMetal, ttop, 6);
      }
    }
    const fp = [
      [-tw * 0.5, ty, cz - td * 0.5],
      [tw * 0.5, ty, cz - td * 0.5],
      [tw * 0.5, ty, cz + td * 0.5],
      [-tw * 0.5, ty, cz + td * 0.5],
    ];
    p.frame(fp, 0.024 * u, tMetal, ttop, true);
    p.slab(
      fp.map((a) => [a[0] * 0.96, a[2] * 0.96]),
      ty + 0.015 * u,
      0.028 * u,
      tDark,
      ttop,
      0.02 * u,
    );
    this.roofMount = { width: tw * 0.7, z: cz - td * 0.24, y: ty + 0.043 * u, u };
    ttop.userData.mountSurface = "T-top canopy";
    for (let k = 0; k < 4; k++) {
      const rx = lerp(-tw * 0.32, tw * 0.32, k / 3);
      p.cylinder(0.032 * u, 0.036 * u, 0.28 * u, rx, ty + 0.14 * u, cz + td * 0.44, tDark, ttop, [-0.2, 0, 0], 8);
    }
    p.cylinder(0.05 * u, 0.07 * u, 0.5 * u, 0, ty + 0.25 * u, cz, m.body, ttop, null, 10);
    const bowSec = this.hull.section(0.985),
      bowY = bowSec.sheer + this.hull.capH + 0.012 * u;
    p.round(0.09 * u, 0.028 * u, 0.11 * u, 0, bowY, bowSec.z, m.chrome, this.root, 0.014 * u);
    p.cylinder(0.02 * u, 0.02 * u, 0.028 * u, -0.022 * u, bowY + 0.016 * u, bowSec.z, m.port, this.root, [Math.PI / 2, 0, 0], 8);
    p.cylinder(0.02 * u, 0.02 * u, 0.028 * u, 0.022 * u, bowY + 0.016 * u, bowSec.z, m.green, this.root, [Math.PI / 2, 0, 0], 8);
    const be = new THREE.Group();
    this.root.add(be);
    this.attach(be, 0.965, 0.5, 1, 0.012);
    p.torus(0.055 * u, 0.015 * u, 0, 0, 0, m.metal, be, null, TAU, 6, 12);
    this.helm = {
      group: g,
      start: V(hx * 0.35, 1.62 * u, lz - 0.78 * u),
      minX: -dw * 0.68,
      maxX: dw * 0.68,
      minZ: lz - 1.4 * u,
      maxZ: dd * 0.92,
      unit: u,
    };
    this.equipment.add("Open center-console helm with T-top");
  }
}
