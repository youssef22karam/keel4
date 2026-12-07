      for (const side of [-1, 1]) {
        const s = h.measure(oz),
          lockX = side * (s.width - h.th * 0.5),
          lockY = s.sheer + h.capH + 0.075;
        const lock = new THREE.Group();
        lock.position.set(lockX, s.sheer + h.capH + 0.01, oz);
        this.root.add(lock);
        p.cylinder(0.05, 0.05, 0.022, 0, 0, 0, m.bronze, lock, null, 10);
        for (const dz of [-0.042, 0.042]) p.rod([0, 0.015, dz], [0, 0.068, dz], 0.01, m.bronze, lock, 6);
        const pivot = this.liveGroup("Rowing oar", this.root, [lockX, lockY, oz]);
        pivot.rotation.y = -side * 0.28;
        pivot.rotation.z = side * 0.06;
        p.rod([-side * grip, 0, 0], [side * (outboard - bladeLength * 0.6), 0, 0], 0.021, m.wood, pivot, 8);
        p.rod([-side * grip, 0, 0], [-side * grip * 0.52, 0, 0], 0.024, m.innerWood, pivot, 8);
        const bl = this.liveGroup("Feathering oar blade", pivot, [side * (outboard - bladeLength), 0, 0]);
        blade(side, bl);
        const dip = Math.asin(clamp((s.sheer + 0.06) / (outboard - bladeLength * 0.5), 0.1, 0.55));
        this.animators.push({ kind: "oar", object: pivot, blade: bl, side, dip, phase: strokePhase });
      }
      this.equipment.add("Hand-carved feathering oars");
    }
    // One coil of mooring line, lying flat in the bow: the only loose item aboard.
    const cz = d.L * 0.3,
      ch = half(cz, sole + 0.05);
    if (ch > 0.3) this.ropeCoil(0, sole + 0.005, cz, Math.min(0.2, ch * 0.5));
    if (d.cost > 4200 && h.hasTransom && !d.sail) {
      this.outboard();
    }
    this.equipment.add(d.material);
    this.equipment.add("Steam-bent frames and timber thwarts");
    this.equipment.add("Handline and mooring rope");
    const b0 = benches.reduce((best, b) => (Math.abs(b.z - seats.eyeZ) < Math.abs(best.z - seats.eyeZ) ? b : best), benches[0]),
      eye = V(0, b0.ty + 0.8, b0.z);
    this.helm = {
      group: this.root,
      start: eye,
      minX: -d.B * 0.2,
      maxX: d.B * 0.2,
      minZ: -d.L * 0.3,
      maxZ: d.L * 0.22,
      unit: 1,
      open: true,
    };
    this.tourViews = [{ name: "Cockpit", group: this.root, eye: eye.clone() }];
  },
  safety() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      u = Math.max(0.9, this.su());
    if (d.cabinStyle !== "console")
      for (const s of [-1, 1]) {
        // The ring hangs on the wheelhouse side wall, hard against the plating.
        const z = this.bridgeZ - this.D * 0.24,
          wall = this.planHalf(this.cabinPlan(this.W, this.D, 0.12), -this.D * 0.24),
          g = new THREE.Group();
        g.position.set(s * (wall + 0.045 * this.unit + 0.065 * u), this.bridgeFloor + 0.62 * this.unit, z);
        g.rotation.y = (s * Math.PI) / 2;
        this.root.add(g);
        p.torus(0.255 * u, 0.065 * u, 0, 0, 0, m.orange, g, null, TAU, 6, 14);
        for (let k = 0; k < 4; k++) p.torus(0.255 * u, 0.068 * u, 0, 0, 0, m.rail, g, [0, 0, (k * Math.PI) / 2 - 0.13], 0.26, 4, 4);
      }
    if (d.tier >= 2 && this.tierTop) {
      const T = this.tierTop;
      let placed = false;
      for (const s of [-1, 1]) {
        const x = s * T.w * 0.36,
          z = T.back + 0.9 * u,
          y = T.y + 0.34 * u;
        if (T.z0 - T.back < 1.6 * u) break;
        p.mesh(new THREE.CapsuleGeometry(0.25 * u, 0.67 * u, 2, 10), m.rail, [x, y, z], [Math.PI / 2, 0, 0]);
        for (const e of [-1, 1]) p.box(0.58 * u, 0.06 * u, 0.12 * u, x, y - 0.27 * u, z + e * 0.22 * u, m.metal, this.root);
        placed = true;
      }
      if (placed) this.equipment.add("Canister life rafts on the boat deck");
    } else if (d.gear.has("raft") && d.cabinStyle !== "console") {
      const z = this.houseFront + 0.9 * u,
        w = 1.0 * u,
        l = 0.6 * u,
        dk = this.deckFit(0, z, w, l, 0.7 * u, 0.12);
      if (dk !== null && this.rectFree(0, z, w, l, 0.2)) {
        const y = dk + 0.3 * u;
        p.mesh(new THREE.CapsuleGeometry(0.2 * u, 0.5 * u, 2, 10), m.rail, [0, y, z], [0, 0, Math.PI / 2]);
        for (const e of [-1, 1]) p.box(0.1 * u, 0.08 * u, 0.44 * u, e * 0.2 * u, y - 0.2 * u, z, m.metal, this.root);
        this.reserve(0, z, w, l, "raft");
        this.equipment.add("Canister life raft on the foredeck");
      }
    }
  },
  deckHardware() {
    const d = this.dna,
      p = this.p,
      m = this.m,
      h = this.hull,
      r = d.stream("hardware"),
      u = clamp(d.L / 38, 0.5, 2.2),
      n = r.int(2, 4);
    // Cleats sit on the cap rail, always on two feet.
    for (const side of [-1, 1])
      for (let i = 0; i < n; i++) {
        const t = i % 2 === 0 ? r.range(0.66, 0.9) : r.range(0.05, 0.3),
          P = h.railPoint(t, side, h.th * 0.5),
          A = h.railPoint(t - 0.006, side, h.th * 0.5),
          B = h.railPoint(t + 0.006, side, h.th * 0.5),
          cw = r.range(0.16, 0.3) * u,
          g = new THREE.Group();
        // The cleat is pitched to follow the sheer line, so both feet rest on the rail.
        g.position.set(P.x, P.y, P.z);
        g.rotation.x = -Math.atan2(B.y - A.y, B.z - A.z);
        this.root.add(g);
        p.box(0.05 * u, 0.03 * u, cw, 0, 0.045 * u, 0, m.metal, g);
        for (const e of [-1, 1]) p.box(0.04 * u, 0.06 * u, 0.04 * u, 0, 0.02 * u, e * cw * 0.3, m.metal, g);
      }
    // Mooring bitts stand on the deck at the ends, only where they fit and the ground is free.
    if (d.tier >= 2)
      for (const t of [0.09, 0.9])
        for (const side of [-1, 1]) {
          const z = (t - 0.5) * d.L,
            w = 0.46 * u,
            l = 0.26 * u,
            room = this.sideRoom(z - l * 0.5, z + l * 0.5, h.mainDeckY, h.mainDeckY + 0.4 * u),
            x = side * (room - w * 0.5 - 0.1 * u),
            dk = x * side > 0.3 * u ? this.deckFit(x, z, w, l, 0.4 * u, 0.04) : null;
          if (dk === null || !this.rectFree(x, z, w, l, 0.2)) continue;
          p.box(w, 0.07 * u, l, x, dk + 0.04 * u, z, m.dark, this.root);
          for (const dx of [-0.13, 0.13]) {
            p.cylinder(0.05 * u, 0.06 * u, 0.25 * u, x + dx * u, dk + 0.2 * u, z, m.metal, this.root, null, 8);
            p.cylinder(0.075 * u, 0.075 * u, 0.04 * u, x + dx * u, dk + 0.33 * u, z, m.chrome, this.root, null, 8);
          }
          this.reserve(x, z, w, l, "bitt");
        }
    const stem = h.railPoint(0.995, 1, 1e3);
    p.round(0.16 * u, 0.05 * u, 0.22 * u, 0, stem.y + 0.02 * u, stem.z - 0.1 * u, m.metal, this.root, 0.015 * u);
    // The windlass sits on the foredeck, forward of the house and any other gear, where the deck is wide enough.
    if (d.cabinStyle !== "console") {
      const wl = 1.0 * u,
        ww = 1.3 * u;
      for (let k = 0; k < 8; k++) {
        const z = Math.max(d.L * 0.345, this.houseFront + wl * 0.5 + 0.6 * u) + k * 0.3 * u,
          dk = this.deckFit(0, z + 0.375 * u, ww, wl + 0.75 * u, 0.9 * u, 0.1 * u);
        if (z + wl * 0.5 > d.L * 0.45) break;
        if (dk === null || !this.rectFree(0, z, ww, wl + 1.2 * u, 0.1)) continue;
        this.windlass(0, dk, z, u);
        this.reserve(0, z + 0.4 * u, ww, wl + 1.2 * u, "windlass");
        break;
      }
    }
    this.equipment.add("Mooring cleats, bow fairlead and anchor gear");
  },
});
