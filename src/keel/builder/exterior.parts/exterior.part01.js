import * as THREE from "three";
import { TAU, V, clamp, lerp } from "../util.js";
import { VesselBuilder, batchStatics } from "../vessel-builder.js";
import { HullSculptor } from "../hull-sculptor.js";
import { paintDeck, paintHull } from "../paint.js";
import { collectFitPoints, visibleBounds } from "../fit.js";
Object.assign(VesselBuilder.prototype, {
  su() {
    const L = this.dna.L;
    return L <= 140 ? clamp(L / 38, 0.6, 2.4) : 2.4 * Math.pow(L / 140, 0.7);
  },
  // Finds a home for the house on the main deck. It narrows or slides the house until it fits and never gives up.
  solveArrangement() {
    const d = this.dna,
      h = this.hull;
    this.H = d.bridgeH;
    this.W = d.bridgeW;
    this.D = d.bridgeL;
    this.bridgeZ = 0;
    this.houseFront = this.houseBack = 0;
    this.houseW = 0;
    this.houseL = 0;
    if (d.tier === 0) return;
    const len = d.houseL,
      walk = d.cabinStyle === "console" ? 0 : d.sideDeck;
    const halfMin = (zc) => {
      let w = Infinity;
      for (let k = 0; k <= 6; k++) {
        const z = zc - len * 0.5 + (len * k) / 6;
        if (Math.abs(z) > d.L * 0.47) return 0;
        w = Math.min(w, h.measure(z).half);
      }
      return w;
    };
    let best = null;
    const want = d.houseWide || d.bridgeW;
    for (let k = 0; k <= 24 && !best; k++) {
      const z = lerp(d.houseZ, d.houseZ * 0.15, k / 24),
        avail = 2 * (halfMin(z) - walk);
      if (avail >= want * 0.62) best = { z, w: Math.min(want, avail) };
    }
    if (!best) best = { z: 0, w: Math.max(d.B * 0.25, Math.min(want, 2 * halfMin(0) - walk)) };
    const n = d.tiers;
    this.houseW = best.w;
    this.houseL = len;
    this.houseZ = best.z;
    this.houseFront = best.z + len * 0.5;
    this.houseBack = best.z - len * 0.5;
    this.W = n ? Math.min(d.bridgeW, best.w * (1 - 0.07 * (n - 1)) * 0.94) : best.w;
    this.D = n ? Math.min(d.bridgeL, len * 0.82) : d.bridgeL;
    this.bridgeZ = n ? this.houseFront - (n - 1) * d.tierStep * 0.5 - this.D * 0.56 : best.z;
    this.layoutFits = true;
    this.reserve(0, best.z, best.w + 0.1, len + 0.1, "house");
  },
  // The main deck is a single flat floor. Only forward of the house may it step up to a raised foredeck.
  planDecks() {
    const d = this.dna,
      h = this.hull;
    if (d.tier === 0 || !d.wantFocsle || d.multi) return;
    const u = this.H / 2.75,
      tHouse = (this.houseFront + 0.15 * u) / d.L + 0.5,
      t = d.forward ? tHouse : Math.max(tHouse + 0.06, d.focsleT);
    if (t > 0.5 && t < 0.86) h.setFocsle(t, d.tier === 1 ? (d.cabinStyle === "console" ? 0.4 : 0.36 * u) : Infinity);
  },
  build() {
    const d = this.dna,
      h = this.hull,
      m = this.m;
    this.rects = [];
    this.solveArrangement();
    this.planDecks();
    // The bow is trimmed against the real helm eye *before* the hull is lofted, so the sea is always visible ahead.
    this.clearSightline();
    m.matHull.map = paintHull(m, d, h);
    m.matDeck.map = paintDeck(m, d);
    h.build(this.p, m, this.root);
    this.foams = [this.foamRing(h, this.root)];
    if (d.tier === 0) this.skiff();
    else {
      if (d.multi) this.multihull();
      this.superstructure();
      this.propulsion();
      this.outfit();
      this.safety();
      this.deckHardware();
    }
    this.parts = [
      { name: "Hull form", detail: `${d.L.toFixed(1)} m / ${d.hullLabel.toLowerCase()}` },
      { name: "Deck", detail: h.focsle ? "one flat working deck, raised foredeck" : "one continuous flat deck" },
      { name: "Livery", detail: d.livery.scheme + " scheme, painted in one pass" },
      { name: "Type", detail: d.type },
      ...(d.tier > 0 ? [{ name: "Bridge fit-out", detail: d.finish + " / revision " + d.revision }] : []),
    ];
    this.bowAudit = { detachedBulbs: 0 };
    const moving = [];
    this.root.traverse((o) => {
      if (o.isGroup && o.userData.live) moving.push(o);
    });
    if (!this.noBatch) {
      for (const group of moving.reverse()) batchStatics(group);
      batchStatics(this.root);
    }
    this.root.scale.setScalar(d.scale);
    this.root.userData = {
      engine: "KEEL 3.0",
      cost: d.cost,
      seed: d.seed,
      dna: d.id,
      name: d.name,
      finish: d.finish,
      revision: d.revision,
      conceptOnly: true,
    };
    this.root.updateMatrixWorld(true);
    this.bounds = visibleBounds(this.root);
    this.fitPoints = collectFitPoints(this.root, this.bounds);
    this.drawDisplays(0);
    return this;
  },
  // A soft band of foam where the hull meets the sea: one small alpha-faded strip, shown only when afloat.
  foamRing(h, parent) {
    const N = 36,
      pos = [],
      col = [],
      idx = [],
      k = 1 / this.dna.scale,
      y = 0.035 * k,
      w = 0.34 * k,
      q = (t) => clamp(-h.bottomAt(t) / Math.max(1e-6, h.sheerAt(t) - h.bottomAt(t)), 0, 1);
    for (const side of [-1, 1])
      for (let i = 0; i <= N; i++) {
        const t = i / N,
          P = h.atY(t, 0, side),
          n = h.nrm(t, q(t), side);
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
        const ww = w * (1 + 1.3 * Math.pow(t, 4) + 0.9 * Math.pow(1 - t, 6));
        pos.push(P.x - ox * w * 0.2, y, P.z - oz * w * 0.2, P.x + ox * ww, y, P.z + oz * ww);
        col.push(1, 1, 1, 0.72, 1, 1, 1, 0);
      }
    for (let s = 0; s < 2; s++)
      for (let i = 0; i < N; i++) {
        const a = s * (N + 1) * 2 + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    if (h.hasTransom) {
      const A = h.atY(0, 0, -1),
        B = h.atY(0, 0, 1),
        b = pos.length / 3,
        len = w * 4.5;
      pos.push(A.x, y, A.z + w * 0.2, B.x, y, B.z + w * 0.2, A.x * 1.25 - w, y, A.z - len, B.x * 1.25 + w, y, B.z - len);
      col.push(1, 1, 1, 0.6, 1, 1, 1, 0.6, 1, 1, 1, 0, 1, 1, 1, 0);
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    geo.setIndex(idx);
    if (!this.foamMat) {
      this.foamMat = new THREE.MeshBasicMaterial({
        name: "Waterline foam",
        color: "#ffffff",
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.m.all.push(this.foamMat);
    }
    const mesh = new THREE.Mesh(geo, this.foamMat);
    mesh.name = "Waterline foam";
    mesh.userData.live = true;
    mesh.renderOrder = 1;
    parent.add(mesh);
    return mesh;
  },
  railing(pts, hgt, parent = this.root, r = 0.022 * this.su(), mat = this.m.rail) {
    const p = this.p,
      P = pts.map((a) => (Array.isArray(a) ? V(...a) : a)),
      step = 1.6 * Math.max(1, this.su());
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      p.rod(a, V(a.x, a.y + hgt, a.z), r, mat, parent, 5);
      if (i === P.length - 1) break;
      const b = P[i + 1],
        n = Math.max(1, Math.round(a.distanceTo(b) / step));
      for (const f of [1, 0.5]) p.rod(V(a.x, a.y + hgt * f, a.z), V(b.x, b.y + hgt * f, b.z), r * 0.8, mat, parent, 5);
      for (let k = 1; k < n; k++) {
        const c = a.clone().lerp(b, k / n);
        p.rod(c, V(c.x, c.y + hgt, c.z), r * 0.8, mat, parent, 5);
      }
    }
  },
  superstructure() {
    const d = this.dna,
      h = this.hull,
      n = d.tiers;
    let y = h.mainDeckY;
    for (let i = 0; i < n; i++) {
      const w = this.houseW * (1 - 0.07 * i),
        front = this.houseFront - i * d.tierStep * 0.5,
        len = Math.max(this.D * 1.14, this.houseL * (1 - 0.22 * i));
      this.houseTier(front - len * 0.5, y, w, len, d.tierH, i, i === n - 1);
      y += d.tierH;
    }
    // The wheelhouse stands directly on the deck beneath it: no plinth, no floating sole.
    this.bridgeFloor = y;
    const cabin = new THREE.Group();
    cabin.name = "Finely fitted walk-in wheelhouse";
    cabin.position.set(0, y, this.bridgeZ);
    this.root.add(cabin);
    this.bridge = cabin;
    this.cabin(cabin);
    if (d.cabinStyle !== "console") {
      if (d.arch.hardtop) this.hardtop();
      if (d.arch.fly) this.flybridge();
    }
    this.mast();
    this.equipment.add(d.hullLabel.charAt(0) + d.hullLabel.slice(1).toLowerCase());
    this.equipment.add(
      d.cabinStyle === "console"
        ? "Open center-console helm"
        : d.cabinStyle === "pilothouse"
          ? "Compact " + d.finish + " pilothouse"
          : "Full walk-in " + d.finish + " wheelhouse",
    );
    this.equipment.add("Live radar, chartplotter and echo sounder");
    if (n) this.equipment.add(n + "-tier deckhouse beneath the bridge");
  },
  houseTier(zc, y, w, len, ht, i, top) {
    const d = this.dna,
      p = this.p,
      m = this.m,
      su = this.su(),
      g = new THREE.Group();
    g.position.set(0, y, zc);
    this.root.add(g);
    p.slab(p.footprint(w, len, 0.05), 0, ht - 0.04 * su, m.body, g, 0.02 * su);
    p.slab(p.footprint(w + 0.2 * su, len + 0.2 * su, 0.05), ht - 0.06 * su, 0.06 * su, m.deck, g, 0);
    if (d.houseBand) p.slab(p.footprint(w + 0.07 * su, len + 0.07 * su, 0.05), 0.04 * su, 0.1 * su, m.accent, g, 0);
    const wy = ht * 0.62,
      wh = Math.min(0.7 * su, ht * 0.3),
      nS = Math.max(2, Math.floor((len * 0.8) / (1.7 * su))),
      nF = Math.max(2, Math.floor((w * 0.8) / (1.5 * su))),
      ww = Math.min(0.9 * su, ((len * 0.8) / nS) * 0.62),
      off = 0.045 * su;
    for (const s of [-1, 1]) {
      if (d.windowShape === "strip") p.box(0.03 * su, wh * 0.8, len * 0.74, s * (w * 0.5 + off), wy, 0, m.pane, g);
      else
        for (let k = 0; k < nS; k++) {
          const z = lerp(-len * 0.36, len * 0.36, k / (nS - 1));
          if (d.windowShape === "round")
            p.cylinder(wh * 0.42, wh * 0.42, 0.03 * su, s * (w * 0.5 + off), wy, z, m.pane, g, [0, 0, Math.PI / 2], 12);
          else p.box(0.03 * su, wh, ww, s * (w * 0.5 + off), wy, z, m.pane, g);
        }
    }
    if (!(i === 0 && this.hull.focsle && d.forward))
      for (let k = 0; k < nF; k++)
        p.box(
          Math.min(0.8 * su, ((w * 0.7) / nF) * 0.66),
          wh,
          0.03 * su,
          lerp(-w * 0.34, w * 0.34, k / (nF - 1)),
          wy,
          len * 0.5 + off,
          m.pane,
          g,
        );
    // Aft door and a ladder to the deck above.
    const dh = Math.min(1.9 * su, ht * 0.82);
    p.box(0.75 * su, dh, 0.04 * su, -w * 0.22, dh * 0.5 + 0.03, -len * 0.5 - off, m.dark, g);
    p.cylinder(0.13 * su, 0.13 * su, 0.02 * su, -w * 0.22, dh * 0.72, -len * 0.5 - off - 0.02 * su, m.pane, g, [Math.PI / 2, 0, 0], 10);
    const lx = w * 0.26,
      lz = -len * 0.5 - 0.09 * su,
      rungs = Math.min(10, Math.floor(ht / (0.32 * su)));
    for (const e of [-1, 1]) p.rod([lx + e * 0.2 * su, 0.02, lz], [lx + e * 0.2 * su, ht + 0.9 * su, lz], 0.02 * su, m.rail, g, 5);
    for (let k = 1; k <= rungs; k++)
      p.rod([lx - 0.2 * su, (k * ht) / rungs, lz], [lx + 0.2 * su, (k * ht) / rungs, lz], 0.014 * su, m.rail, g, 4);
    const hw = w * 0.5 + 0.06 * su,
      hl = len * 0.5 + 0.06 * su,
      rh = Math.max(0.95, su * 0.9),
      zb = top ? len * 0.5 - this.D * 1.1 : hl;
    if (top && w - this.W < 2.2 * su) {
      if (zb > -hl + 0.6 * su)
        this.railing(
          [
            [-hw, ht, zb],
            [-hw, ht, -hl],
            [hw, ht, -hl],
            [hw, ht, zb],
          ],
          rh,
          g,
        );
    } else
      this.railing(
        [
          [-hw, ht, hl],
          [-hw, ht, -hl],
          [hw, ht, -hl],
          [hw, ht, hl],
          [-hw, ht, hl],
        ],
        rh,
        g,
      );
    if (top) {
      this.tierTop = { y: y + ht, back: zc - len * 0.5, z0: zc + zb, w };
      // A proper funnel on the boat deck whenever there is room for one.
      const room = zb + hl,
        fr = d.stream("funnel");
      if (d.funnel !== "none" && room > 2.2 * su) {
        const fz = zc + lerp(-hl, zb, 0.55),
          fy = y + ht,
          R = Math.min(0.75 * su * (d.tier >= 3 ? 1.5 : 1), w * 0.2),
          fh = R * fr.range(2.6, 3.8),
          stack = (x, rr) => {
            if (d.funnel === "block") {
              p.round(rr * 1.7, fh, rr * 2.4, x, fy + fh * 0.5, fz, m.body, this.root, rr * 0.3, [-0.1, 0, 0]);
              p.box(rr * 1.74, fh * 0.2, rr * 2.44, x, fy + fh * 0.66, fz - fh * 0.02, m.accent, this.root, [-0.1, 0, 0]);
              p.box(rr * 1.72, fh * 0.1, rr * 2.42, x, fy + fh * 0.97, fz - fh * 0.05, m.rubber, this.root, [-0.1, 0, 0]);
            } else {
              p.cylinder(rr * 0.82, rr, fh, x, fy + fh * 0.5, fz, m.body, this.root, [-0.1, 0, 0], 12);
              p.cylinder(rr * 0.88, rr * 0.92, fh * 0.2, x, fy + fh * 0.68, fz - fh * 0.02, m.accent, this.root, [-0.1, 0, 0], 12);
              p.cylinder(rr * 0.84, rr * 0.84, fh * 0.1, x, fy + fh * 0.97, fz - fh * 0.05, m.rubber, this.root, [-0.1, 0, 0], 12);
            }
          };
        if (d.funnel === "twin") for (const s of [-1, 1]) stack(s * w * 0.3, R * 0.6);
        else stack(0, R);
        this.hasFunnel = true;
        this.equipment.add(d.funnel === "twin" ? "Twin raked funnels" : "Raked funnel with house colours");
      }
    }
  },
  hardtop() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      u = this.unit,
      W = this.W,
      D = this.D,
      H = this.H,
      room = this.bridgeZ - D * 0.5 - (-d.L * 0.5 + d.L * 0.07),
      ext = Math.min(D * d.stream("hardtop").range(0.6, 1.2), room - 0.5);
    if (ext < 0.5) return;
    // The after posts must stand on the deck inside the bulwarks.
    const zp = this.bridgeZ - D * 0.5 - ext * 0.92,
      px = Math.min(W * 0.46, this.sideRoom(zp - 0.1, zp + 0.1, this.hull.mainDeckY + 0.05, this.hull.mainDeckY + H) - 0.12);
    if (px < 0.4) return;
    p.slab(
      p.footprint(Math.min(W * 1.02, px * 2.25), ext, 0.04).map((a) => [a[0], a[1] - D * 0.5 - ext * 0.5]),
      H - 0.02 * u,
      0.09 * u,
      m.body,
      this.roof,
      0.02 * u,
    );
    for (const s of [-1, 1]) p.rod([s * px, 0, -D * 0.5 - ext * 0.92], [s * px, H, -D * 0.5 - ext * 0.92], 0.03 * u, m.body, this.bridge, 6);
    this.equipment.add("Open-backed hardtop over the cockpit");
  },
  flybridge() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      u = this.unit,
      W = this.W,
      D = this.D,
      g = this.roof,
      y = this.roofMount.y,
      fw = W * 0.78,
      fl = D * 0.62,
      z0 = -D * 0.02,
      rail = m.rail;
    // Coaming and helm pedestal: every block stands on the roof deck.
    for (const s of [-1, 1]) p.box(0.05 * u, 0.42 * u, fl, s * fw * 0.5, y + 0.21 * u, z0, m.body, g);
    p.box(fw, 0.5 * u, 0.05 * u, 0, y + 0.25 * u, z0 + fl * 0.5, m.body, g);
    p.box(fw * 0.7, 0.5 * u, 0.3 * u, 0, y + 0.25 * u, z0 + fl * 0.5 - 0.2 * u, m.console, g);
    p.box(fw * 0.9, 0.3 * u, 0.02 * u, 0, y + 0.66 * u, z0 + fl * 0.5 + 0.03 * u, m.pane, g, [-0.35, 0, 0]);
    // A real helm chair: pedestal, slide, seat pan and backrest, bolted to the deck.
    const sz = z0 - fl * 0.12,
      sw = Math.min(fw * 0.42, 0.62 * u);
    p.cylinder(0.2 * u, 0.24 * u, 0.04 * u, 0, y + 0.02 * u, sz, m.dark, g, null, 12);
    p.cylinder(0.07 * u, 0.09 * u, 0.36 * u, 0, y + 0.22 * u, sz, m.chrome, g, null, 10);
    p.round(sw, 0.1 * u, 0.5 * u, 0, y + 0.44 * u, sz, m.dark, g, 0.04 * u);
    p.round(sw * 0.92, 0.12 * u, 0.46 * u, 0, y + 0.51 * u, sz, m.leather, g, 0.05 * u);
    p.round(sw, 0.5 * u, 0.12 * u, 0, y + 0.8 * u, sz - 0.23 * u, m.dark, g, 0.05 * u, [-0.1, 0, 0]);
    p.round(sw * 0.86, 0.44 * u, 0.1 * u, 0, y + 0.82 * u, sz - 0.19 * u, m.leather, g, 0.045 * u, [-0.1, 0, 0]);
    this.railing(
      [
        [-fw * 0.5, y, z0 - fl * 0.5],
        [fw * 0.5, y, z0 - fl * 0.5],
      ],
      0.75 * u,
      g,
      0.016 * u,
    );
    for (const e of [-1, 1])
      p.rod(
        [W * 0.3 + e * 0.17 * u, 0, -D * 0.5 - 0.3 * u],
        [W * 0.3 + e * 0.17 * u, y + 0.2 * u, -D * 0.5 - 0.03 * u],
        0.018 * u,
        rail,
        this.bridge,
        5,
      );
    for (let k = 1; k < 7; k++)
      p.rod(
        [W * 0.3 - 0.17 * u, (y * k) / 7, -D * 0.5 - 0.3 * u + (0.27 * u * k) / 7],
        [W * 0.3 + 0.17 * u, (y * k) / 7, -D * 0.5 - 0.3 * u + (0.27 * u * k) / 7],
        0.012 * u,
        rail,
        this.bridge,
        4,
      );
    let top = y + 1.95 * u;
    if (d.progress > 0.5) {
      const th = 1.9 * u,
        tw = fw * 0.5,
        py = y + 0.42 * u + th;
      for (const sx of [-1, 1])
        for (const sz2 of [-1, 1])
          p.rod([sx * fw * 0.5, y + 0.42 * u, z0 + sz2 * fl * 0.42], [sx * tw * 0.5, py, z0 + sz2 * fl * 0.2], 0.024 * u, rail, g, 5);
      p.box(tw * 1.15, 0.045 * u, fl * 0.5, 0, py, z0, m.body, g);
      this.railing(
        [
          [-tw * 0.55, py, z0 + fl * 0.24],
          [-tw * 0.55, py, z0 - fl * 0.24],
          [tw * 0.55, py, z0 - fl * 0.24],
          [tw * 0.55, py, z0 + fl * 0.24],
        ],
        0.7 * u,
        g,
        0.014 * u,
      );
      for (const sx of [-1, 1])
        for (const sz2 of [-1, 1])
          p.rod([sx * tw * 0.5, py, z0 + sz2 * fl * 0.22], [sx * tw * 0.5, py + 1.75 * u, z0 + sz2 * fl * 0.22], 0.016 * u, rail, g, 5);
      p.box(tw * 1.25, 0.035 * u, fl * 0.58, 0, py + 1.75 * u, z0, m.awning, g);
      top = py + 1.78 * u;
      this.equipment.add("Flybridge helm and tuna tower");
    } else {
      for (const sx of [-1, 1])
        for (const sz2 of [-1, 1])
          p.rod([sx * fw * 0.48, y + 0.42 * u, z0 + sz2 * fl * 0.44], [sx * fw * 0.48, y + 1.9 * u, z0 + sz2 * fl * 0.44], 0.018 * u, rail, g, 5);
      p.box(fw * 1.08, 0.035 * u, fl * 1.05, 0, y + 1.92 * u, z0, m.awning, g);
      this.equipment.add("Flybridge helm under a canvas bimini");
    }
    this.roofMount = { ...this.roofMount, y: top };
  },
  propulsion() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      h = this.hull;
    if (d.power === "outboard" && h.hasTransom) {
      this.outboard();
      return;
    }
    const R = Math.min(d.B * 0.085, d.D * 0.34),
      n = d.screws,
      tp = 0.07,
      zp = (tp - 0.5) * d.L,
      hubY = h.bottomAt(tp) - R * 1.15;
    const rudder = (x, z) => {
      const shape = new THREE.Shape([
        new THREE.Vector2(0, 0),
        new THREE.Vector2(R * 0.6, -R * 0.1),
        new THREE.Vector2(R * 0.74, -R * 1.5),
        new THREE.Vector2(-R * 0.35, -R * 1.5),
        new THREE.Vector2(-R * 0.3, -R * 0.3),
      ]);
      const mesh = p.mesh(
        new THREE.ExtrudeGeometry(shape, {
          depth: R * 0.06,
          bevelEnabled: true,
          bevelSize: R * 0.025,
          bevelThickness: R * 0.025,
          bevelSegments: 1,
          steps: 1,
        }),
        m.bottom,
        [x, hubY + R * 0.75, z],
        [0, Math.PI / 2, 0],
      );
      mesh.name = "Faired rudder";
      p.rod([x, hubY + R * 0.9, z + R * 0.03], [x, h.bottomAt(0.03) + 0.02, z + R * 0.03], R * 0.045, m.metal);
    };
    if (n === 1) {
      // A proper keel and skeg whenever the run rises enough to need one.
      if (h.bottomAt(0.1) + d.D > d.D * 0.16) {
        const base = Math.min(-d.D, hubY - R * 1.05),
          pts = [];
        for (let i = 0; i <= 10; i++) {
          const t = lerp(0.1, 0.56, i / 10);
          pts.push(new THREE.Vector2((t - 0.5) * d.L, h.bottomAt(t) + 0.03));
        }
        pts.push(new THREE.Vector2(0.04 * d.L, base), new THREE.Vector2(-0.37 * d.L, base));
        const th = Math.max(0.05, d.B * 0.03),
          geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: th, bevelEnabled: false, steps: 1 });
        geo.rotateY(-Math.PI / 2);
        geo.translate(th * 0.5, 0, 0);
        p.mesh(geo, m.bottom).name = "Keel and skeg";
      }
      p.rod([0, hubY, zp], [0, hubY, zp + R * 2.4], R * 0.08, m.chrome);
      const prop = new THREE.Group();
      prop.position.set(0, hubY, zp);
      this.root.add(prop);
      this.propeller(prop, R, 1);
      rudder(0, zp - R * 0.55);
      this.equipment.add("Single bronze screw behind a full keel");
    } else {
      for (const side of [-1, 1]) {
        const x = side * h.B * 0.19;
        p.rod([x, h.bottomAt(0.16) + 0.05, (0.16 - 0.5) * d.L], [x, hubY, zp], R * 0.075, m.chrome);
        p.rod([x, h.bottomAt(tp) + 0.05, zp + R * 0.4], [x, hubY, zp + 0.06], R * 0.075, m.dark);
        const prop = new THREE.Group();
        prop.position.set(x, hubY, zp);
        this.root.add(prop);
        this.propeller(prop, R, side);
        rudder(x, zp - R * 0.55);
      }
      this.equipment.add("Twin bronze screws and faired rudders");
    }
  },
  outboard() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      h = this.hull,
      u = clamp(d.L / 13, 0.6, 1.4),
      n = d.tier === 0 ? 1 : d.cost > 80000 ? 2 : 1,
      top = h.point(0, 1, 1),
      y = top.y + h.capH,
      z = top.z - 0.36 * u;
    const cowl = d.stream("outboard").pick([m.dark, m.rubber, m.ivory, m.steel]);
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : (i - 0.5) * Math.min(h.transomHalf * 1.1, 1.15 * u);
      p.round(0.49 * u, 0.68 * u, 0.68 * u, x, y + 0.1 * u, z, cowl, this.root, 0.12 * u);
      p.round(0.5 * u, 0.09 * u, 0.54 * u, x, y + 0.23 * u, z - 0.03 * u, m.accent, this.root, 0.03 * u);
      p.round(0.11 * u, 0.95 * u, 0.18 * u, x, y - 0.61 * u, z + 0.04 * u, m.dark, this.root, 0.03 * u);
      p.cylinder(0.08 * u, 0.1 * u, 0.33 * u, x, y - 1.07 * u, z, m.dark, this.root, [Math.PI / 2, 0, 0], 10);
      const g = new THREE.Group();
      g.position.set(x, y - 1.07 * u, z - 0.19 * u);
      this.root.add(g);
      this.propeller(g, 0.17 * u);
      p.round(0.28 * u, 0.2 * u, 0.43 * u, x, y - 0.1 * u, z + 0.4 * u, m.metal, this.root, 0.025 * u);
    }
    this.equipment.add(n === 2 ? "Twin commercial outboards" : "Single outboard engine");
  },
  multihull() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      h = this.hull;
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * d.B * 0.395, 0, -d.L * 0.015);
      this.root.add(g);
      const ama = new HullSculptor(d, {
        L: d.L * 0.85,
        B: d.B * 0.19,
        D: d.D * 0.76,
        F: d.F * 0.66,
        bowRise: d.F * 0.3,
        sternRise: 0,
        sternWidth: 0.65,
        sheerType: "flat",
        focsle: 0,
        deckDrop: 0.05,
        sectionCount: 30,
        yMin: h.yMin,
        yMax: h.yMax,
      });
      ama.build(p, m, g, h);
      this.hulls.push(ama);
      this.foams.push(this.foamRing(ama, g));
    }
    const y = h.mainDeckY - Math.max(0.25, d.L * 0.002),
      plan = [
        [-d.B * 0.43, -d.L * 0.22],
        [-d.B * 0.18, -d.L * 0.3],
        [d.B * 0.18, -d.L * 0.3],
        [d.B * 0.43, -d.L * 0.22],
        [d.B * 0.43, d.L * 0.18],
        [d.B * 0.18, d.L * 0.29],
        [-d.B * 0.18, d.L * 0.29],
        [-d.B * 0.43, d.L * 0.18],
      ];
    p.slab(plan, y - d.F * 0.14, d.F * 0.14, m.dark);
    this.equipment.add("Three wave-piercing hulls under one wing deck");
  },
  // Open boats: thwarts, bent frames, oars and sometimes a working sail.
  skiff() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      h = this.hull,
      r = d.stream("skiff"),
      sole = h.mainDeckY,
      T = (z, y = sole + 0.2) => h.stationAt(z, y),
      half = (z, y) => h.innerHalf(T(z, y), y),
      fit = (z, y, l) => 2 * Math.max(0, Math.min(half(z, y), half(z - l * 0.5, y), half(z + l * 0.5, y), half(z, y - 0.03)) - 0.004);
    const nf = r.int(6, 10);
    for (let i = 0; i < nf; i++) {
      const t = lerp(0.12, 0.88, i / (nf - 1)),
        s = h.section(t);
      for (const side of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 4; k++) {
          const y = lerp(s.sheer, Math.max(s.deck, s.bottom + h.th * 2), k / 4);
          const P = h.atY(t, y, 1);
          pts.push([side * Math.max(0, Math.abs(P.x) - h.th - 0.008), y, P.z]);
        }
        p.pipe(pts, 0.011, m.innerWood, this.root, false, 6, 4);
      }
    }
    // Thwarts at seat height above the sole, each one fitted to the hull at its own station.
    const seats = this.skiffSeats(),
      benches = [];
    for (const z of seats.zs) {
      const ty = this.seatTop(z),
        w = fit(z, ty, d.L * 0.06);
      if (w < 0.2) continue;
      p.box(w, 0.035, d.L * 0.06, 0, ty, z, m.wood);
      p.box(0.045, Math.max(0.02, ty - sole), 0.05, 0, (ty + sole) * 0.5, z, m.innerWood);
      benches.push({ z, ty });
    }
    if (!benches.length) {
      const z = seats.eyeZ,
        ty = this.seatTop(z);
      p.box(Math.max(0.2, fit(z, ty, d.L * 0.06)), 0.035, d.L * 0.06, 0, ty, z, m.wood);
      benches.push({ z, ty });
    }
    {
      const z = -d.L * 0.415,
        ty = this.seatTop(z),
        w = fit(z, ty, d.L * 0.085);
      if (w > 0.2) p.box(w, 0.03, d.L * 0.085, 0, ty, z, m.wood);
    }
    {
      const z = d.L * 0.39,
        ty = this.seatTop(z) - 0.02,
        w = fit(z, ty, d.L * 0.07);
      if (w > 0.15) p.box(w, 0.03, d.L * 0.07, 0, ty, z, m.wood);
    }
    const oz = d.L * 0.06,
      grip = clamp(d.B * 0.34, 0.35, 0.6),
      outboard = clamp(d.L * 0.38, 1.18, 2.08),
      bladeLength = clamp(outboard * 0.26, 0.3, 0.48),
      bladeWidth = clamp(d.B * 0.15, 0.15, 0.28);
    const blade = (side, parent) => {
      p.slab(
        [
          [0, -bladeWidth * 0.22],
          [side * bladeLength * 0.22, -bladeWidth * 0.4],
          [side * bladeLength * 0.75, -bladeWidth * 0.48],
          [side * bladeLength, -bladeWidth * 0.2],
          [side * bladeLength, bladeWidth * 0.2],
          [side * bladeLength * 0.75, bladeWidth * 0.48],
          [side * bladeLength * 0.22, bladeWidth * 0.4],
          [0, bladeWidth * 0.22],
        ],
        -0.011,
        0.022,
        m.wood,
        parent,
        0.004,
      );
    };
    const oarY = Math.max(...benches.map((b) => b.ty)) + 0.026;
    if (d.sail) {
      // Lug or sprit rig; the oars are shipped along the thwarts.
      const S = d.sail,
        mz = (S.mastT - 0.5) * d.L,
        top = sole + S.h,
        canvas = new THREE.Group();
      canvas.name = "Working sail";
      this.root.add(canvas);
      p.cylinder(0.028, 0.05, S.h, 0, sole + S.h * 0.5, mz, m.wood, this.root, null, 8);
      {
        const py = this.seatTop(mz);
        p.box(Math.max(0.2, fit(mz, py, 0.12)), 0.04, 0.12, 0, py, mz, m.wood);
      }
      const lug = S.kind === "lug",
        tack = V(0, sole + S.h * 0.2, mz + (lug ? d.L * 0.07 : 0)),
        clew = V(0, sole + S.h * 0.24, mz - d.L * 0.5),
        head = lug ? V(0, top * 0.98, mz + d.L * 0.06) : V(0, sole + S.h * 0.82, mz),
        peak = V(0, sole + S.h * (lug ? 1.06 : 1.08), mz - d.L * (lug ? 0.3 : 0.38));
      const N = 6,
        pos = [],
        ids = [],
        belly = d.B * 0.18;
      for (let i = 0; i <= N; i++)
        for (let j = 0; j <= N; j++) {
          const a = i / N,
            b = j / N,
            lo = tack.clone().lerp(clew, a),
            hi = head.clone().lerp(peak, a),
            q = lo.lerp(hi, b);
          q.x = belly * Math.sin(Math.PI * a) * Math.sin(Math.PI * b * 0.9 + 0.15);
          pos.push(q.x, q.y, q.z);
        }
      for (let i = 0; i < N; i++)
        for (let j = 0; j < N; j++) {
          const a = i * (N + 1) + j,
            b = a + N + 1;
          ids.push(a, b, a + 1, a + 1, b, b + 1);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(ids);
      geo.computeVertexNormals();
      p.mesh(geo, m.sail, [0, 0, 0], null, canvas);
      if (lug) p.rod(head, peak, 0.022, m.wood);
      else p.rod(V(0, sole + S.h * 0.22, mz), peak, 0.02, m.wood);
      p.rod(clew, V(0, h.measure(-d.L * 0.44).sheer, -d.L * 0.44), 0.005, m.rope, this.root, 4);
      p.rod(V(0, top, mz), V(0, h.sheerAt(1) + 0.02, d.L * 0.49), 0.004, m.rope, this.root, 4);
      for (const side of [-1, 1])
        p.rod(
          [side * half(0, oarY) * 0.5, oarY, -d.L * 0.3],
          [side * half(0, oarY) * 0.5, oarY, -d.L * 0.3 + outboard + grip],
          0.021,
          m.wood,
          this.root,
          6,
        );
      this.equipment.add((lug ? "Dipping lug" : "Spritsail") + " rig on an unstayed mast");
    } else {
      const strokePhase = r.range(0, 1);
