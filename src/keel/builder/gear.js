import * as THREE from "three";
import { TAU, V, clamp, lerp } from "../util.js";
import { VesselBuilder } from "../vessel-builder.js";
import "../layout.js";

/**
 * Working deck gear.
 *
 * Every item is fitted through the layout engine (layout.js): it must fit between the bulwarks along its whole length and
 * height, stand on one continuous deck level and sit on ground nobody else has claimed. Anything that cannot be placed
 * properly is simply left out, so the arrangement can never poke through the hull or hover above the deck.
 * There are deliberately no nets, tenders, lifeboats, buoys, floats or deck chairs: only gear that is bolted down.
 */
Object.assign(VesselBuilder.prototype, {
  outfit() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      h = this.hull,
      su = this.su(),
      G = d.gear,
      r = d.stream("outfit");
    const stern = -d.L * 0.5 + h.th + d.L * 0.03;
    let bowEnd = h.focsle ? (h.focsle - 0.5) * d.L - 0.3 * su : d.L * 0.33;
    const add = (text) => this.equipment.add(text);
    // A helideck is planned first, well clear of the house, and the working zone is trimmed to stop short of it.
    let heli = null;
    if (G.has("helideck")) {
      const R = Math.max(h.measure(d.L * 0.36).half * 1.2, d.B * 0.2),
        zc = Math.max(d.L * 0.36, this.houseFront + R + 0.8 * su);
      if (zc + R < d.L * 0.5 + R * 0.35 && zc - R > this.houseFront + 0.4 * su && this.helideckRoom(zc, R) > 0.5 * su) {
        heli = { R, zc };
        bowEnd = Math.min(bowEnd, zc - R - 0.6 * su);
      }
    }
    const aft = { z0: stern, z1: this.houseBack - 0.35 * su },
      fore = { z0: this.houseFront + 0.35 * su, z1: bowEnd };
    aft.len = Math.max(0, aft.z1 - aft.z0);
    fore.len = Math.max(0, fore.z1 - fore.z0);
    const aftWork = aft.len >= fore.len,
      Z = aftWork ? aft : fore,
      dir = aftWork ? -1 : 1,
      near0 = aftWork ? Z.z1 : Z.z0,
      far = aftWork ? Z.z0 : Z.z1;
    let near = near0;
    const f = (k) => lerp(near, far, k),
      used = [],
      lo = () => Math.min(near, far) - 0.05,
      hi = () => Math.max(near, far) + 0.05;
    // Claim a z-slice of the working deck: inside the zone, unclaimed, and wide enough between the bulwarks.
    const claim = (a, b, ht = 0.6 * su, minW = 0) => {
      if (a > b) [a, b] = [b, a];
      if (a < lo() || b > hi()) return false;
      if (used.some((q) => a < q[1] && b > q[0])) return false;
      if (this.maxWidth(a, b, ht, 0.06) < Math.max(minW, 0.5 * su)) return false;
      used.push([a, b]);
      this.reserve(0, (a + b) * 0.5, 1000, b - a, "gear");
      this.occupied.push([a, b]);
      return true;
    };
    const rig = this.liveGroup("Fishing rig");
    this.rigGroup = rig;
    this.work = Z;
    const len = () => Math.abs(far - near);
    if (heli) {
      this.helideck(heli.zc, heli.R);
      add("Bow helideck");
    }
    if (Z.len > 1.2 * su) {
      if (G.has("shelter") && len() > 5 * su) {
        const a = f(0),
          b = f(0.52);
        if (claim(a, b, 2.2 * su, 2 * su)) {
          this.shelter(a, b);
          near = f(0.56);
          add("Enclosed shelter deck over the processing line");
        }
      }
      if (["mast", "crow", "lamps", "trollpoles"].some((k) => G.has(k))) {
        const z = f(0.1),
          ht =
            (d.tier === 1 ? clamp(d.L * 0.42, 3, 7.5) : d.tier === 2 ? clamp(d.L * 0.34, 7, 15) : clamp(d.L * 0.2, 12, 28)) *
            lerp(0.85, 1.2, r.next());
        if (claim(z - 0.3 * su, z + 0.3 * su, ht * 0.2, 0.9 * su)) {
          this.gearMast(z, ht);
          add("Working mast with stays and deck lights");
        }
      }
      const M = this.mainMast;
      if (M && G.has("crow")) {
        p.cylinder(0.46 * su, 0.38 * su, 0.7 * su, 0, M.dk + M.ht * 0.7, M.z, m.body, this.root, null, 10);
        p.torus(0.47 * su, 0.03 * su, 0, M.dk + M.ht * 0.7 + 0.36 * su, M.z, m.accent, this.root, [Math.PI / 2, 0, 0], TAU, 5, 12);
        add("Crow's nest lookout");
      }
      if (M && G.has("trollpoles")) {
        const Lp = d.L * r.range(0.5, 0.66),
          t = clamp(M.z / d.L + 0.5, 0, 1);
        for (const s of [-1, 1]) {
          const a = h.railPoint(t, s, h.th * 0.5),
            b = a.clone().add(V(s * 0.5 * 0.92, 0.87, -0.5 * 0.38).multiplyScalar(Lp));
          p.rod(a, b, 0.028 * su, m.body, rig, 6);
          p.rod(V(0, M.top - 0.2 * su, M.z), a.clone().lerp(b, 0.6), 0.006 * su, m.steel, rig, 4);
        }
        add("Trolling poles on stays");
      }
      if (G.has("winch")) {
        const z = f(0.2);
        if (claim(z - 0.6 * su, z + 0.6 * su, 1.0 * su, 2.3 * su)) {
          const dk = this.deckLevel(z - 0.6 * su, z + 0.6 * su) ?? h.mainDeckY;
          for (const s of [-1, 1]) {
            p.cylinder(0.36 * su, 0.36 * su, 0.8 * su, s * 0.62 * su, dk + 0.46 * su, z, m.dark, this.root, [0, 0, Math.PI / 2], 10);
            for (const e of [-1, 1])
              p.cylinder(0.46 * su, 0.46 * su, 0.07 * su, s * 0.62 * su + e * 0.4 * su, dk + 0.46 * su, z, m.accent, this.root, [0, 0, Math.PI / 2], 10);
          }
          p.round(0.5 * su, 0.7 * su, 0.85 * su, 0, dk + 0.35 * su, z, m.accent, this.root, 0.06 * su);
          add("Split trawl winches");
        }
      }
      if (G.has("gantry")) {
        const ht = clamp(d.L * 0.13, 2.6, 13);
        for (const k of aftWork ? [0.96, 0.9, 0.82, 0.72] : [0.55, 0.45, 0.35]) {
          const z = f(k),
            lean = aftWork ? -0.25 * su : 0;
          if (!claim(Math.min(z, z + lean) - 0.4 * su, z + ht * 0.38 + 0.3 * su, ht * 0.62, 1.6 * su)) continue;
          this.gantry(z, ht, lean);
          add("Stern gantry and towing blocks");
          break;
        }
      }
      for (const [key, k, sx] of [["crane", 0.48, 1], ["crane2", 0.78, -1]]) {
        if (!G.has(key)) continue;
        const z = f(k),
          u = Math.max(0.5, su * (sx > 0 ? 0.9 : 0.8));
        if (!claim(z - 0.9 * u, z + 0.9 * u, 1.6 * u, 1.5 * u)) continue;
        const dk = this.deckLevel(z - 0.6 * u, z + 0.6 * u) ?? h.mainDeckY,
          room = this.sideRoom(z - 0.6 * u, z + 0.6 * u, dk + 0.03, dk + 1.6 * u),
          x = Math.min(room * 0.55, room - 0.7 * u);
        if (x < 0.5 * u) {
          used.pop();
          continue;
        }
        this.crane(sx * x, dk, z, u, Math.atan2(sx * 0.39, dir * 0.92));
        add("Knuckle-boom deck crane");
      }
      if (G.has("potstack")) {
        const a = f(0.2),
          b = f(0.9);
        if (Math.abs(b - a) > 2.2 && this.potStack(a, b, d.tier >= 2)) {
          used.push([Math.min(a, b), Math.max(a, b)]);
          add("Deck load of steel crab pots");
        }
      }
      if (G.has("pots") || G.has("traps")) {
        const a = f(0.55),
          b = f(0.98);
        if (Math.abs(b - a) > 1.2 && this.potStack(a, b, false)) {
          used.push([Math.min(a, b), Math.max(a, b)]);
          add(G.has("traps") ? "Stacked lobster traps" : "Stacked crab pots");
        }
      }
      if (G.has("tanks")) {
        const z = f(0.9),
          a = z - 0.95 * su,
          b = z + 0.95 * su,
          R = Math.min(0.8 * su, (this.maxWidth(a, b, 1.0 * su, 0.08) / 2) / 2.05);
        if (R > 0.35 * su && claim(a, b, 1.0 * su)) {
          const dk = this.deckLevel(a, b) ?? h.mainDeckY;
          for (const s of [-1, 1]) {
            p.cylinder(R, R, 0.95 * su, s * R * 1.03, dk + 0.48 * su, z, m.body, this.root, null, 12);
            p.torus(R, 0.04 * su, s * R * 1.03, dk + 0.95 * su, z, m.accent, this.root, [Math.PI / 2, 0, 0], TAU, 5, 12);
          }
          add("Live-bait tanks");
        }
      }
      if (G.has("hatch") || d.tier >= 2) {
        const z = f(0.42),
          l = Math.min(d.L * 0.07, len() * 0.2);
        if (claim(z - l * 0.5 - 0.1, z + l * 0.5 + 0.1, 0.3 * su, 0.9 * su)) {
          const dk = this.deckLevel(z - l * 0.5, z + l * 0.5) ?? h.mainDeckY,
            w = this.maxWidth(z - l * 0.5, z + l * 0.5, 0.3 * su, 0.1) * 0.7;
          p.box(w, 0.15 * su, l, 0, dk + 0.075 * su, z, m.dark, this.root);
          p.box(w * 0.94, 0.1 * su, l * 0.94, 0, dk + 0.2 * su, z, m.body, this.root);
          for (const s of [-1, 1]) p.box(0.1 * su, 0.05 * su, l * 0.3, s * w * 0.3, dk + 0.275 * su, z, m.metal, this.root);
          add("Fish-hold hatch");
        }
      }
      if (G.has("hauler")) {
        const z = f(0.12),
          u = Math.max(0.75, su);
        if (claim(z - 0.3 * u, z + 0.7 * u, 2.0 * u, 1.4 * u)) {
          this.hauler(z, 1);
          add("Hydraulic pot hauler and davit");
        }
      }
      if (M && G.has("lamps")) {
        const z1 = f(0.95),
          room = this.maxWidth(Math.min(M.z, z1), Math.max(M.z, z1), 0.3 * su, 0.1) / 2,
          x = room - 0.3 * su,
          dk = h.deckHeight(z1),
          y = M.dk + M.ht * 0.6,
          n = Math.min(14, Math.max(4, Math.round(Math.abs(z1 - M.z) / (1.25 * su))));
        if (x > 0.9 * su && claim(z1 - 0.3 * su, z1 + 0.3 * su, 0.3 * su)) {
          p.cylinder(0.04 * su, 0.055 * su, y - dk, 0, (y + dk) * 0.5, z1, m.body, this.root, null, 6);
          for (const z of [M.z, z1]) p.box(x * 2, 0.05 * su, 0.05 * su, 0, y, z, m.body, this.root);
          for (const s of [-1, 1]) {
            p.rod([s * x, y, M.z], [s * x, y, z1], 0.008 * su, m.dark, this.root, 4);
            for (let k = 0; k < n; k++) {
              const z = lerp(M.z, z1, (k + 0.5) / n);
              p.cylinder(0.15 * su, 0.05 * su, 0.1 * su, s * x, y - 0.07 * su, z, m.steel, this.root, null, 8);
              p.sphere(0.11 * su, 0.14 * su, 0.11 * su, s * x, y - 0.2 * su, z, m.led, this.root);
            }
          }
          add("Twin strings of squid attraction lamps");
        }
      }
      if (G.has("jiggers")) {
        const n = Math.min(8, Math.max(2, Math.round(len() / (2.2 * su))));
        let placed = 0;
        for (let k = 0; k < n; k++) {
          const z = f((k + 0.5) / n),
            a = z - 0.2 * su,
            b = z + 0.2 * su,
            dk = this.deckLevel(a, b);
          if (dk === null || z < lo() || z > hi() || used.some((q) => z > q[0] && z < q[1])) continue;
          const room = this.sideRoom(a, b, dk + 0.03, dk + 0.7 * su);
          if (room < 0.9 * su) continue;
          for (const s of [-1, 1]) {
            const x = s * (room - 0.27 * su);
            p.box(0.5 * su, 0.55 * su, 0.34 * su, x, dk + 0.275 * su, z, m.accent, this.root);
            p.cylinder(0.16 * su, 0.16 * su, 0.3 * su, x, dk + 0.71 * su, z, m.steel, this.root, [Math.PI / 2, 0, 0], 8);
            p.rod([x, dk + 0.71 * su, z - 0.17 * su], [x, dk + 0.71 * su, z + 0.17 * su], 0.02 * su, m.steel, rig, 6);
            this.reserve(x, z, 0.5 * su, 0.34 * su, "jigger");
          }
          placed++;
        }
        if (placed) add("Automatic jigging machines along both rails");
      }
      if (G.has("totes")) {
        const rows = r.int(1, 3),
          t = Math.max(0.75, su);
        for (let k = 0; k < 8; k++) {
          const z = f(0.55 + 0.05 * k),
            placed = this.totes(z, rows, t, used);
          if (placed) {
            add("Insulated fish totes");
            break;
          }
        }
      }
    }
    // Rails, pulpits and rods: everything here is fixed to the gunwale.
    if (G.has("pulpit")) {
      const tip = h.railPoint(1, 1, 1e3),
        lp = d.L * 0.16,
        w = 0.42 * su;
      p.box(w, 0.05 * su, lp + 0.8 * su, 0, tip.y + 0.03 * su, tip.z + lp * 0.5 - 0.4 * su, m.wood, this.root);
      for (const s of [-1, 1]) p.rod([s * w * 0.4, tip.y, tip.z + lp * 0.9], h.point(1, 0.45, 1), 0.014 * su, m.steel, this.root, 4);
      this.railing(
        [
          [-w * 0.5, tip.y + 0.05 * su, tip.z + lp * 0.55],
          [-w * 0.5, tip.y + 0.05 * su, tip.z + lp],
          [w * 0.5, tip.y + 0.05 * su, tip.z + lp],
          [w * 0.5, tip.y + 0.05 * su, tip.z + lp * 0.55],
        ],
        0.85,
        this.root,
        0.016 * su,
      );
      add("Harpoon pulpit over the stem");
    }
    if (G.has("rods") || G.has("outriggers")) this.sportRig(rig, G.has("outriggers"));
    if (!rig.children.length) {
      rig.removeFromParent();
      this.rigGroup = null;
    }
  },
  gearMast(z, ht) {
    const p = this.p,
      m = this.m,
      su = this.su(),
      h = this.hull,
      dk = h.deckHeight(z),
      s = h.measure(z),
      r = 0.075 * su * clamp(ht / (8 * su), 0.7, 1.5);
    p.cylinder(r * 0.55, r, ht, 0, dk + ht * 0.5, z, m.body, this.root, null, 8);
    p.cylinder(r * 1.6, r * 1.8, 0.14 * su, 0, dk + 0.07 * su, z, m.dark, this.root, null, 8);
    p.box(ht * 0.2, 0.045 * su, 0.07 * su, 0, dk + ht * 0.8, z, m.body, this.root);
    p.cylinder(0.05 * su, 0.05 * su, 0.09 * su, 0, dk + ht + 0.045 * su, z, m.led, this.root, null, 8);
    for (const sd of [-1, 1]) {
      // Each stay is made fast to the cap rail at its own station, so it ends exactly on the gunwale.
      const rail = (dz) => h.railPoint(clamp((z + dz) / h.L + 0.5, 0.02, 0.98), sd, h.th * 0.5);
      p.rod([sd * ht * 0.1, dk + ht * 0.8, z], rail(-ht * 0.08), 0.007 * su, m.steel, this.root, 4);
      p.rod([0, dk + ht * 0.97, z], rail(ht * 0.1), 0.007 * su, m.steel, this.root, 4);
    }
    this.mainMast = { z, ht, dk, top: dk + ht, r };
  },
  boom(dz, len, elev, yaw = 0, parent = this.root, mat = this.m.accent) {
    const M = this.mainMast,
      su = this.su(),
      a = V(0, M.dk + Math.min(M.ht * 0.16, 1.2 * su), M.z),
      c = Math.cos(elev),
      b = a.clone().addScaledVector(V(Math.sin(yaw) * c, Math.sin(elev), dz * Math.cos(yaw) * c), len);
    this.p.rod(a, b, 0.05 * su * clamp(len / (6 * su), 0.6, 1.5), mat, parent, 6);
    this.p.rod(V(0, M.top - 0.1 * M.ht, M.z), b, 0.008 * su, this.m.steel, parent, 4);
    return b;
  },
  shelter(z0, z1) {
    const p = this.p,
      m = this.m,
      su = this.su(),
      h = this.hull,
      d = this.dna,
      a = Math.min(z0, z1),
      b = Math.max(z0, z1),
      dk = h.mainDeckY,
      pts = [],
      n = 8;
    for (let i = 0; i <= n; i++) {
      const z = lerp(a, b, i / n);
      pts.push([-(h.measure(z).half + h.th * 0.4), z]);
    }
    for (let i = n; i >= 0; i--) {
      const z = lerp(a, b, i / n);
      pts.push([h.measure(z).half + h.th * 0.4, z]);
    }
    const top = Math.max(dk + 2.3 * Math.max(1, su * 0.8), h.measure((a + b) * 0.5).sheer + 1.3 * su);
    p.slab(pts, dk, top - dk, m.body, this.root, 0);
    p.slab(pts, top, 0.06 * su, m.deck, this.root, 0);
    const mid = (a + b) * 0.5,
      x = h.measure(mid).half + h.th * 0.4;
    for (const s of [-1, 1])
      for (const k of [0.25, 0.75]) {
        const z = lerp(a, b, k),
          xx = h.measure(z).half + h.th * 0.4 + 0.01;
        p.box(0.03 * su, 0.7 * su, 1.3 * su, s * xx, top - 0.75 * su, z, m.pane, this.root);
      }
    this.railing(
      [
        [-x, top + 0.06 * su, a],
        [-x, top + 0.06 * su, b],
      ],
      Math.max(0.95, su * 0.9),
    );
    this.railing(
      [
        [x, top + 0.06 * su, a],
        [x, top + 0.06 * su, b],
      ],
      Math.max(0.95, su * 0.9),
    );
    this.occupied.push([a, b]);
  },

  helideckRoom(zc, R) {
    const dk = this.deckLevel(zc - R * 0.5, zc + R * 0.5);
    return dk === null ? 0 : this.sideRoom(zc - R * 0.5, zc + R * 0.5, dk + 0.03, dk + 1) - 0.3 * this.su();
  },
  // A flat-topped landing platform on four legs, forward of the house and clear of the working deck.
  helideck(zc, R) {
    const p = this.p,
      m = this.m,
      h = this.hull,
      su = this.su(),
      s = h.measure(zc),
      y = Math.max(s.deck + 3.2 * su, s.sheer + 1.6 * su),
      pts = [],
      room = this.helideckRoom(zc, R),
      dk = this.deckLevel(zc - R * 0.5, zc + R * 0.5);
    for (let i = 0; i < 8; i++) pts.push([Math.cos((i * TAU) / 8 + TAU / 16) * R, Math.sin((i * TAU) / 8 + TAU / 16) * R + zc]);
    p.slab(pts, y, 0.14 * su, { material: m.matPaint, color: "#3d5448" }, this.root, 0.03 * su);
    p.torus(R * 0.62, 0.05 * su, 0, y + 0.2 * su, zc, m.rail, this.root, [Math.PI / 2, 0, 0], TAU, 4, 20);
    p.label("H", R * 0.6, R * 0.6, 0, y + 0.19 * su, zc, m.label("H", "#e1e3cc", null, 1, 500), this.root, [-Math.PI / 2, 0, 0]);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        p.rod([sx * room, dk, zc + sz * R * 0.4], [sx * Math.min(R * 0.5, room * 1.4), y, zc + sz * R * 0.5], 0.09 * su, m.body, this.root, 6);
    this.reserve(0, zc, R * 2, R * 2, "helideck");
  },
  gantry(z, ht, lean = 0) {
    const p = this.p,
      m = this.m,
      su = this.su(),
      h = this.hull,
      dk = h.deckHeight(z),
      r = 0.11 * su * clamp(ht / (6 * su), 0.7, 1.6),
      top = dk + ht,
      zt = z + lean,
      brace = z + ht * 0.38,
      // The legs stand as far apart as the hull allows over the whole span of the legs and their braces.
      room = this.sideRoom(Math.min(z, zt) - r * 2, brace + r * 2, dk + 0.03, dk + ht * 0.62),
      x = Math.max(0.5 * su, room - 2.4 * r - 0.1);
    for (const s of [-1, 1]) {
      p.rod([s * x, dk, z], [s * x * 0.94, top, zt], r, m.accent, this.root, 6);
      p.rod([s * x, dk, brace], [s * x * 0.95, dk + ht * 0.62, z + lean * 0.62], r * 0.6, m.accent, this.root, 6);
      p.box(r * 4, 0.1 * su, r * 4, s * x, dk + 0.05 * su, z, m.dark, this.root);
      p.torus(0.2 * su, 0.06 * su, s * x * 0.45, top - r * 1.1 - 0.26 * su, zt, m.dark, this.root, [0, Math.PI / 2, 0], TAU, 5, 10);
    }
    p.box(x * 1.88 + r * 2, r * 2.2, r * 2.4, 0, top, zt, m.accent, this.root);
    p.cylinder(0.05 * su, 0.05 * su, 0.1 * su, 0, top + r * 1.1 + 0.05 * su, zt, m.led, this.root, null, 6);
    return { x, top, zt };
  },
  // Pots and traps are stacked row by row; every row is fitted to the width of the deck at its own station and height.
  potStack(z0, z1, big) {
    const p = this.p,
      m = this.m,
      r = this.dna.stream("pots:" + big),
      pw = big ? 2.1 : 0.95,
      ph = big ? 0.9 : 0.42,
      pd = big ? 2.1 : 0.62,
      a = Math.min(z0, z1),
      b = Math.max(z0, z1),
      nz = Math.min(big ? 7 : 6, Math.floor((b - a) / pd)),
      cols = [r.pick(["#3b3f3c", "#5a4636", "#2f4a43", "#a88a2a", "#3a4d66", "#7a3b30"]), "#4b4b45", "#6a5a44"].map((c) => ({
        material: m.matPaint,
        color: c,
      }));
    let count = 0,
      rowsPlaced = 0;
    for (let k = 0; k < nz; k++) {
      const z = a + ((k + 0.5) * (b - a)) / nz,
        tall = r.int(big ? 2 : 1, big ? 5 : 4),
        dk = this.deckLevel(z - pd * 0.5, z + pd * 0.5);
      if (dk === null || !this.rectFree(0, z, 0.5, pd, 0.05)) continue;
      const wd = this.maxWidth(z - pd * 0.5, z + pd * 0.5, ph * tall + 0.05, 0.08),
        nx = Math.min(big ? 4 : 5, Math.floor(wd / pw));
      if (nx < 1) continue;
      for (let i = 0; i < nx; i++) {
        const x = (i - (nx - 1) / 2) * pw,
          lv = Math.max(1, tall - r.int(0, 1));
        for (let j = 0; j < lv && count < 110; j++, count++)
          p.box(pw * 0.93, ph * 0.9, pd * 0.93, x, dk + ph * (j + 0.5), z, cols[(i + j + k) % 3], this.root);
      }
      rowsPlaced++;
    }
    if (!rowsPlaced) return false;
    this.occupied.push([a, b]);
    this.reserve(0, (a + b) * 0.5, 1000, b - a, "pots");
    return true;
  },
  // Insulated fish totes stacked along the port side; each tote is individually fitted.
  totes(z, rows, su, used) {
    const p = this.p,
      m = this.m,
      r = this.dna.stream("totes"),
      tw = 0.95 * su,
      tl = 0.85 * su,
      Z = this.work;
    let placed = 0;
    for (let row = 0; row < rows; row++) {
      const zz = z + row * 0.9 * su,
        a = zz - tl * 0.5,
        b = zz + tl * 0.5;
      if (a < Math.min(Z.z0, Z.z1) - 0.05 || b > Math.max(Z.z0, Z.z1) + 0.05) continue;
      if (used.some((q) => a < q[1] && b > q[0])) continue;
      const lv = r.int(1, 2),
        dk = this.deckLevel(a, b);
      if (dk === null) continue;
      const room = this.sideRoom(a, b, dk + 0.03, dk + 0.64 * su * lv) - 0.08;
      if (room < tw * 0.5 + 0.1) continue;
      const cols = Math.min(2, Math.floor((room * 2) / (tw + 0.03)));
      for (let i = 0; i < cols; i++) {
        const xx = -(room - tw * 0.5 - i * (tw + 0.03));
        if (!this.rectFree(xx, zz, tw, tl, 0.02)) continue;
        const c = r.pick(m.tubs);
        for (let j = 0; j < lv; j++) {
          p.round(0.92 * su, 0.6 * su, 0.82 * su, xx, dk + 0.3 * su + j * 0.64 * su, zz, c, this.root, 0.05 * su);
          p.box(0.95 * su, 0.05 * su, 0.85 * su, xx, dk + 0.61 * su + j * 0.64 * su, zz, m.ivory, this.root);
        }
        this.reserve(xx, zz, tw, tl, "tote");
        placed++;
      }
      used.push([a, b]);
    }
    return placed > 0;
  },
  hauler(z, s) {
    const p = this.p,
      m = this.m,
      su = Math.max(0.75, this.su()),
      h = this.hull,
      dk = h.deckHeight(z),
      room = this.sideRoom(z - 0.3 * su, z + 0.7 * su, dk + 0.03, dk + 1.8 * su),
      x = s * Math.max(0, room - 0.3 * su);
    p.cylinder(0.05 * su, 0.065 * su, 1.8 * su, x, dk + 0.9 * su, z, m.steel, this.root, null, 8);
    p.rod([x, dk + 1.8 * su, z], [x + s * 0.8 * su, dk + 2.1 * su, z], 0.04 * su, m.steel, this.root, 6);
    p.torus(0.12 * su, 0.035 * su, x + s * 0.8 * su, dk + 1.92 * su, z, m.dark, this.root, [0, Math.PI / 2, 0], TAU, 5, 10);
    p.cylinder(0.22 * su, 0.22 * su, 0.1 * su, x - s * 0.05 * su, dk + 1.05 * su, z + 0.4 * su, m.accent, this.root, [0, 0, Math.PI / 2], 10);
    p.rod([x, dk + 1.05 * su, z + 0.05 * su], [x, dk + 1.05 * su, z + 0.4 * su], 0.03 * su, m.steel, this.root, 6);
  },
  // Rod holders along the gunwale and, for sport boats, a pair of outrigger poles. No lines trail into the water.
  sportRig(rig, outriggers) {
    const d = this.dna,
      p = this.p,
      m = this.m,
      h = this.hull,
      G = d.outrigger,
      dark = m.dark,
      metal = m.steel,
      n = clamp(G.rods, 2, 5);
    for (const side of [-1, 1])
      for (let i = 0; i < n; i++) {
        const t = lerp(0.08, 0.3, i / Math.max(1, n - 1)),
          a = h.railPoint(t, side, h.th * 0.5),
          len = lerp(1.9, 2.6, (i % 3) / 2),
          tip = a.clone().add(V(side * len * 0.4, len * 0.84, -len * 0.34));
        p.cylinder(0.03, 0.034, 0.22, a.x, a.y + 0.06, a.z, metal, this.root, [-0.3, 0, side * 0.22], 6);
        p.rod(a, a.clone().lerp(tip, 0.14), 0.02, m.rubber, rig, 5);
        p.rod(a.clone().lerp(tip, 0.14), tip, 0.01, dark, rig, 5);
      }
    if (outriggers && d.cabinStyle !== "open") {
      const z = this.bridgeZ - this.D * 0.2,
        y = this.bridgeFloor + this.H * 0.92,
        reach = Math.min(d.B, 7.5) * 0.85 * G.reach,
        lift = Math.min(d.L, 24) * 0.26 * G.lift;
      for (const side of [-1, 1]) {
        const a = V(side * this.W * (d.cabinStyle === "console" ? 0.34 : 0.5), y, z),
          b = a.clone().add(V(side * reach, lift, -lift * 0.55));
        p.box(0.14, 0.14, 0.2, a.x, a.y, a.z, metal, this.root);
        p.rod(a, b, G.style === "truss" ? 0.03 : 0.022, G.style === "carbon" ? dark : metal, rig, 6);
        if (G.style === "truss") p.rod(a.clone().add(V(0, -0.35, 0)), a.clone().lerp(b, 0.6), 0.014, metal, rig, 5);
      }
      this.equipment.add("Paired outriggers and gunwale rod holders");
    } else this.equipment.add("Gunwale rod holders");
  },
});
