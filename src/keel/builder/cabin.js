import * as THREE from "three";
import { TAU, V, clamp, lerp } from "../util.js";
import { VesselBuilder } from "../vessel-builder.js";

Object.assign(VesselBuilder.prototype, {
  // The wheelhouse silhouette itself is a gene: every seed gets a different cabin shape.
  cabinPlan(W, D, cut = 0.12) {
    const base = this.p.footprint(W, D, cut),
      s = this.dna.cabinShape;
    return base.map(([x, z]) => {
      const t = clamp(z / (D * 0.5), -1, 1);
      if (s === "tapered") return [x * lerp(1, 0.78, Math.max(0, t)), z];
      if (s === "raked") return [x * lerp(1, 0.74, Math.max(0, t)), z + (t > 0 ? D * 0.05 : 0)];
      if (s === "flared") return [x * (t < -0.1 ? 1.05 : 1), z];
      return [x, z];
    });
  },
  cabin(g) {
    const d = this.dna,
      p = this.p,
      m = this.m,
      W = this.W,
      D = this.D,
      H = this.H,
      u = H / 2.75,
      plan = this.cabinPlan(W, D, 0.12),
      sill = d.stream("sill").range(0.78, 1.0) * u,
      top = H - 0.16 * u,
      rake = d.cabinRake * u;
    this.unit = u;
    if (d.cabinStyle === "console") {
      this.openConsole(g);
      return;
    }
    // Flooring and carpet aisle:
    p.slab(plan, -0.045, 0.095, m.floor, g, 0.012);
    if (d.floorCover !== "bare") {
      if (d.floorCover === "runner") {
        p.slab(p.footprint(W * 0.3, D * 0.58, 0.015), 0.053, 0.009, m.trim, g, 0.007);
        p.slab(p.footprint(W * 0.29, D * 0.57, 0.015), 0.064, 0.009, m.rug, g, 0.009);
      } else {
        p.slab(p.footprint(W * 0.44, D * 0.34, 0.05), 0.052, 0.009, m.rug, g, 0.01);
      }
    }

    const edge = (a, b, y, h, thick, mat, parent = g) =>
      p.box(Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.016 * u, h, thick, (a[0] + b[0]) * 0.5, y, (a[1] + b[1]) * 0.5, mat, parent, [
        0,
        -Math.atan2(b[1] - a[1], b[0] - a[0]),
        0,
      ]);
    const upper = (a) => [a[0] * 0.985, top, a[1] + (a[1] > D * 0.15 ? rake : 0)],
      doorW = Math.min(0.88 * u, W * 0.32),
      doorH = 2.03 * u;

    // BUILD WALL BULKHEADS, SILLS, HEADERS & CRYSTAL-CLEAR PANORAMIC WINDOWS:
    for (let i = 0; i < plan.length; i++) {
      const a = plan[i],
        b = plan[(i + 1) % plan.length];
      const aft = a[1] === b[1] && a[1] < -D * 0.44,
        front = (a[1] + b[1]) * 0.5 > D * 0.38;
      const spans = aft
        ? [
            [a, [-doorW * 0.55, a[1]]],
            [[doorW * 0.55, a[1]], b],
          ]
        : [[a, b]];

      for (const [A, B] of spans) {
        const len = Math.hypot(B[0] - A[0], B[1] - A[1]),
          ang = -Math.atan2(B[1] - A[1], B[0] - A[0]);
        edge(A, B, sill * 0.5, sill, 0.09 * u, m.body);
        const midX = (A[0] + B[0]) * 0.5,
          midZ = (A[1] + B[1]) * 0.5;
        p.box(len + 0.01 * u, sill * 0.92, 0.026 * u, midX, sill * 0.46, midZ, m.wood, g, [0, ang, 0]);
        p.box(len + 0.02 * u, 0.038 * u, 0.12 * u, midX, sill, midZ, m.trim, g, [0, ang, 0]);

        if (aft) {
          const hh = H - sill;
          edge(A, B, sill + hh * 0.5, hh, 0.09 * u, m.body);
          p.box(len + 0.01 * u, hh * 0.95, 0.026 * u, midX, sill + hh * 0.5, midZ, m.wood, g, [0, ang, 0]);
          continue;
        }

        const headerH = H - top;
        edge(A, B, H - headerH * 0.5, headerH, 0.09 * u, m.body);
        p.box(len + 0.01 * u, headerH * 0.92, 0.026 * u, midX, H - headerH * 0.5, midZ, m.ivory, g, [0, ang, 0]);

        // Continuous horizontal glazing seals for the entire span:
        p.rod([A[0], sill, A[1]], [B[0], sill, B[1]], 0.016 * u, m.dark, g, 6);
        p.rod(upper(A), upper(B), 0.018 * u, m.dark, g, 6);

        const panes = front ? d.windowCount : Math.max(1, Math.round(len / (1.45 * u)));
        for (let k = 0; k < panes; k++) {
          const at = (t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t)];
          const aa = at(k / panes),
            bb = at((k + 1) / panes);
          const a0 = [aa[0], sill, aa[1]],
            b0 = [bb[0], sill, bb[1]];
          const a1 = upper(aa),
            b1 = upper(bb);

          const glass = p.quad(a0, b0, b1, a1, m.glass, g);
          glass.castShadow = false;
          glass.renderOrder = 2;

          if (k > 0) p.rod(a0, a1, d.mullionWidth * u, d.grade === "workboat" ? m.dark : m.wood, g, 6);

          // Rotary Clear-View Screen on skipper's primary forward window:
          if (front && k === Math.floor(panes / 2) && d.tier >= 2) {
            const cx = (a0[0] + b0[0]) * 0.5,
              cy = sill + (top - sill) * 0.52,
              cz = (a0[2] + a1[2]) * 0.5;
            p.torus(0.2 * u, 0.01 * u, cx, cy, cz, m.trim, g, null, TAU, 6, 14);
            p.cylinder(0.038 * u, 0.038 * u, 0.026 * u, cx, cy, cz, m.dark, g, [Math.PI / 2, 0, 0], 10);
          }

          // Parked pantograph wipers (static in root, 0 extra draw calls):
          if (front && k !== Math.floor(panes / 2)) {
            const cx = (a0[0] + b0[0]) * 0.5,
              cy = sill + 0.05 * u,
              cz = (a0[2] + b0[2]) * 0.5 + 0.045 * u;
            const wiper = new THREE.Group();
            wiper.position.set(cx, cy, cz);
            wiper.rotation.set(Math.atan2(rake, top - sill), 0, 1.48);
            g.add(wiper);
            const wlen = Math.min(Math.hypot(b0[0] - a0[0], b0[2] - a0[2]) * 0.68, (top - sill) * 0.75);
            if (wlen >= 0.15) {
              p.rod([0, 0, 0.014 * u], [0, wlen, 0.014 * u], 0.008 * u, m.dark, wiper, 5);
              p.rod([0, wlen * 0.22, 0.026 * u], [0, wlen * 1.02, 0.026 * u], 0.012 * u, m.rubber, wiper, 5);
            }
          }
        }
      }
      const startP = V(a[0], 0.06, a[1]),
        endP = V(...upper(a));
      p.rod(
        startP,
        endP,
        d.grade === "workboat" ? 0.03 * u : d.grade === "luxury" ? 0.04 * u : 0.036 * u,
        d.grade === "workboat" ? m.body : m.wood,
        g,
        6,
      );
    }

    // AFT DOORWAY & LIVE AUTOMATIC DOOR:
    const back = -D * 0.5;
    for (const s of [-1, 1]) p.box(0.08 * u, doorH, 0.13 * u, s * doorW * 0.55, doorH * 0.5, back, m.wood, g);
    p.box(doorW * 1.15, 0.04 * u, 0.22 * u, 0, 0.07 * u, back, m.trim, g);
    const door = this.liveGroup("Aft bridge door", g, [-doorW * 0.5, 0, back - 0.015 * u], "door");
    this.door = door;
    this.doors.push({ object: door, x: 0, z: back, open: 0, width: doorW, unit: u });
    const dTrim = { material: m.matWood, color: m.trim.color },
      dBronze = { material: m.matWood, color: m.bronze.color };
    p.box(doorW, 0.98 * u, 0.065 * u, doorW * 0.5, 0.58 * u, 0, m.wood, door);
    for (const s of [-1, 1]) p.box(0.055 * u, doorH, 0.065 * u, doorW * (s + 1) * 0.5, doorH * 0.5, 0, m.wood, door);
    p.box(doorW, 0.06 * u, 0.07 * u, doorW * 0.5, doorH - 0.025 * u, 0, m.wood, door);
    p.box(doorW * 0.87, 0.055 * u, 0.075 * u, doorW * 0.5, 1.1 * u, 0, dTrim, door);
    p.box(doorW * 0.86, 0.82 * u, 0.018 * u, doorW * 0.5, 1.56 * u, 0, m.glass, door);
    for (const zz of [-0.06, 0.06]) p.rod([doorW * 0.83, 0.84 * u, zz * u], [doorW * 0.83, 1.04 * u, zz * u], 0.014 * u, dBronze, door, 6);

    // REMOVABLE BRIDGE ROOF & ACOUSTIC HEADLINER (consolidated onto matPaint + matGlow + optional matDisplay):
    this.roof = this.liveGroup("Removable bridge roof", g);
    this.roofs.push(this.roof);
    const rWood = { material: m.matPaint, color: m.wood.color },
      rTrim = { material: m.matPaint, color: m.trim.color };
    const roofPlan = plan.map((a) => [a[0] * 1.065, a[1] * 1.065 + (a[1] > D * 0.15 ? rake : 0)]);
    p.slab(roofPlan, H - 0.04 * u, 0.16 * u, m.body, this.roof, 0.035 * u);
    this.roofMount = { width: W * 0.72, z: -D * 0.3, y: H + 0.12 * u, u };
    this.roof.userData.mountSurface = "wheelhouse roof";
    p.slab(
      plan.map((a) => [a[0] * 1.01, a[1] * 1.01 + (a[1] > D * 0.15 ? rake : 0)]),
      H - 0.1 * u,
      0.048 * u,
      m.ivory,
      this.roof,
      0.018 * u,
    );
    const beams = Math.max(3, Math.floor(D / (d.ceilingStyle === "ribs" ? 0.52 * u : 0.7 * u)));
    for (let k = 0; k < beams; k++) {
      const zz = lerp(-D * 0.38, D * 0.38, k / (beams - 1));
      if (d.ceilingStyle === "battens") p.box(W * 0.84, 0.04 * u, 0.04 * u, 0, H - 0.115 * u, zz, rWood, this.roof);
      else if (d.ceilingStyle === "ribs") p.box(W * 0.8, 0.018 * u, 0.022 * u, 0, H - 0.108 * u, zz, rTrim, this.roof);
      else p.box(W * 0.82, 0.014 * u, (D * 0.3) / beams, 0, H - 0.106 * u, zz, m.ivory, this.roof);
    }
    // Recessed LED light strips & overhead grab rails (sub-0.15m round downlights dropped):
    for (const s of [-1, 1]) {
      p.box(0.022 * u, 0.016 * u, D * 0.74, s * W * 0.36, H - 0.13 * u, 0, m.led, this.roof);
      p.rod([s * W * 0.24, H - 0.24 * u, -D * 0.24], [s * W * 0.24, H - 0.24 * u, D * 0.2], 0.015 * u, rTrim, this.roof, 6);
    }
    const lights = [
      [-W * 0.22, H - 0.32 * u, D * 0.1],
      [W * 0.22, H - 0.32 * u, -D * 0.24],
    ];
    for (const pos of lights) {
      const l = new THREE.PointLight("#ffe6bf", 5.5 * d.scale * d.scale, Math.max(W, D) * d.scale * 1.4, 2);
      l.position.set(...pos);
      g.add(l);
      this.lights.push({ object: l, base: l.intensity });
    }
    const visorD = d.visorDepth * u,
      visorZ = D * 0.5 + rake + visorD * 0.38;
    p.round(W * 0.92, 0.07 * u, visorD, 0, H + 0.04 * u, visorZ, m.body, this.roof, 0.03 * u, [-0.1, 0, 0]);
    p.box(W * 0.92, 0.03 * u, 0.02 * u, 0, H + 0.005 * u, visorZ + visorD * 0.49, m.accent, this.roof);

    // LOW-PROFILE COMMAND CONSOLE & ULTRA-CLEAR FORWARD VIEW OVER BOW:
    const consoleZ = D * 0.26,
      consoleW0 = W * this.fitR.range(0.82, 0.86),
      // The console never touches the tapered or raked wheelhouse walls.
      consoleW = Math.min(consoleW0, 2 * (this.planHalfSpan(plan, D * 0.26 - 0.4 * u, D * 0.26 + 0.44 * u) - 0.1 * u)),
      helmX = d.helmSide * W * 0.2;
    const consoleY = (d.bridgeArchetype === "sportfish" ? 0.86 : d.bridgeArchetype === "command" ? 0.93 : 0.9) * u;
    const consolePlan =
      d.consoleStyle === "straight"
        ? [
            [-consoleW * 0.5, -0.34 * u],
            [-consoleW * 0.5, 0.36 * u],
            [consoleW * 0.5, 0.36 * u],
            [consoleW * 0.5, -0.34 * u],
          ]
        : d.consoleStyle === "stepped"
          ? [
              [-consoleW * 0.5, -0.36 * u],
              [-consoleW * 0.5, 0.22 * u],
              [-consoleW * 0.2, 0.42 * u],
              [consoleW * 0.2, 0.42 * u],
              [consoleW * 0.5, 0.22 * u],
              [consoleW * 0.5, -0.36 * u],
            ]
          : [
              [-consoleW * 0.5, -0.36 * u],
              [-consoleW * 0.5, 0.08 * u],
              [-consoleW * 0.44, 0.4 * u],
              [consoleW * 0.44, 0.4 * u],
              [consoleW * 0.5, 0.08 * u],
              [consoleW * 0.5, -0.36 * u],
            ];
    const console = new THREE.Group();
    console.position.set(0, 0, consoleZ);
    g.add(console);
    console.name = "Low-profile command helm console";
    p.slab(
      consolePlan.map((a) => [a[0] * 0.94, a[1] * 0.88]),
      0.08 * u,
      0.12 * u,
      m.rubber,
      console,
      0.03 * u,
    );
    p.slab(consolePlan, 0.18 * u, consoleY - 0.18 * u, m.console, console, 0.045 * u);
    p.slab(
      consolePlan.map((a) => [a[0] * 1.012, a[1] * 1.05]),
      consoleY - 0.04 * u,
      0.055 * u,
      m.wood,
      console,
      0.02 * u,
    );
    p.slab(
      consolePlan.map((a) => [a[0] * 0.99, a[1] * 1.015]),
      consoleY + 0.015 * u,
      0.026 * u,
      m.top,
      console,
      0.015 * u,
    );
    p.box(consoleW * 0.92, 0.022 * u, 0.03 * u, 0, consoleY - 0.01 * u, -0.41 * u, m.trim, console);

    // WIDE-ASPECT GLASS COCKPIT MFDs (shared display atlas, static merged + hitBoxes):
    const kinds =
      d.screenCount === 2
        ? ["chart", "radar"]
        : d.screenCount === 4
          ? ["chart", "radar", "sounder", "chart"]
          : ["chart", "radar", "sounder"];
    const screenW = Math.min(0.74 * u, ((consoleW - 0.16 * u) / kinds.length) * 0.92),
      screenH = screenW * 0.6;
    const screenY = consoleY + 0.05 * u + screenH * 0.46,
      spacing = consoleW / (kinds.length + 0.25);
    kinds.forEach((kind, i) => {
      this.monitor(kind, (i - (kinds.length - 1) / 2) * spacing, screenY, consoleZ + 0.04 * u, screenW, screenH, u, g);
    });

    // STEERING HELM & DUAL THROTTLES:
    this.steeringWheel(helmX, consoleY + 0.1 * u, consoleZ - 0.56 * u, u, g);
    p.rod([helmX, 0.65 * u, consoleZ - 0.28 * u], [helmX, consoleY + 0.09 * u, consoleZ - 0.54 * u], 0.05 * u, m.dark, g, 6);

    const tgPos = [-d.helmSide * consoleW * 0.38, consoleY + 0.06 * u, consoleZ - 0.24 * u];
    const tg = new THREE.Group();
    tg.position.set(...tgPos);
    g.add(tg);
    this.throttleGroup = tg;
    p.round(0.26 * u, 0.048 * u, 0.26 * u, 0, 0, 0, m.chrome, tg, 0.03 * u);
    p.round(0.23 * u, 0.035 * u, 0.23 * u, 0, 0.03 * u, 0, m.dark, tg, 0.022 * u);
    for (const s of [-1, 1]) {
      p.rod([s * 0.065 * u, 0.06 * u, 0.03 * u], [s * 0.065 * u, 0.26 * u, -0.055 * u], 0.014 * u, m.chrome, tg, 6);
      p.box(0.07 * u, 0.05 * u, 0.095 * u, s * 0.065 * u, 0.27 * u, -0.06 * u, m.dark, tg);
    }
    this.addHitBox(g, [tgPos[0], tgPos[1] + 0.14 * u, tgPos[2]], [0.32 * u, 0.34 * u, 0.32 * u], "throttle");

    // SWITCHBOARD & MAGNETIC BINNACLE COMPASS:
    this.switchPanel(
      d.helmSide * Math.min(W * 0.06, 0.26 * u),
      consoleY + 0.045 * u,
      consoleZ - 0.23 * u,
      u,
      g,
      Math.min(0.86 * u, W * 0.26),
    );
    this.compass(helmX - d.helmSide * 0.38 * u, consoleY + 0.05 * u, consoleZ - 0.23 * u, u, g);

    // OVERHEAD REPEATER DISPLAY POD (plain Group inside this.roof):
    if (d.overheadPod) {
      const overhead = new THREE.Group();
      overhead.name = "Overhead instruments";
      overhead.position.set(0, H - 0.28 * u, D * 0.3);
      overhead.rotation.set(0.12, Math.PI, 0);
      this.roof.add(overhead);
      p.round(W * 0.62, 0.22 * u, 0.1 * u, 0, 0, 0, m.console, overhead, 0.025 * u);
      p.mesh(new THREE.PlaneGeometry(W * 0.58, 0.165 * u), m.display("overhead"), [0, 0, 0.054 * u], null, overhead);
    }

    // CAPTAIN'S AND MATE'S SUSPENSION HELM SEATS:
    const seatZ = Math.max(-D * 0.5 + 0.58 * u, consoleZ - 1.78 * u);
    this.helmSeat(helmX, seatZ, u, g);
    if (d.seatCount > 1 && W > 4.2 * u) this.helmSeat(-d.helmSide * W * 0.24, seatZ - 0.12 * u, u, g);

    // INTERIOR FIT-OUT IS SELECTED BY BUDGET GRADE:
    if (d.grade === "workboat") this.workboatInterior(g, { W, D, H, u, doorW, consoleZ });
    else if (D > 3.6 * u && W > 3.1 * u) this.fineJoinery(g, { W, D, H, u, seatZ, doorW });
    else {
      this.wallClock(-W * 0.24, H * 0.65, -D * 0.5 + 0.075 * u, 0.13 * u, g, "clock");
      this.extinguisher(W * 0.32, 0.4 * u, -D * 0.38, u, g);
    }
    if (d.gearRack) this.gearStowage(g, { W, D, H, u, doorW });
    this.vhf(d.helmSide * W * 0.38, H - 0.38 * u, consoleZ - 0.08 * u, u, g);
    // Only furniture that is fixed to the vessel: no loose objects on the floor or hovering over consoles.
    const extra = (d.motif + d.ornament) % 5;
    if (extra === 4 && d.grade !== "workboat") this.deskLamp(d.helmSide * W * 0.16, consoleY + 0.03 * u, consoleZ - 0.2 * u, u, g);

    // CALIBRATED HELM CAMERA EYE POSITION:
    const minZ = -D * 0.5 + 0.3 * u,
      maxZ = consoleZ - 0.65 * u,
      minX = -W * 0.5 + 0.26 * u,
      maxX = W * 0.5 - 0.26 * u;
    const helmEye = V(helmX, 1.65 * u, clamp(consoleZ - 1.12 * u, minZ + 0.1 * u, maxZ - 0.05 * u));
    this.helm = { group: g, start: helmEye, minX, maxX, minZ, maxZ, unit: u };
    const archLabel = {
      command: "Command bridge",
      panoramic: "Panoramic pilothouse",
      workboat: "Workboat wheelhouse",
      sportfish: "Sportfisher helm",
    }[d.bridgeArchetype];
    const winLabel =
      { alaskan: "forward-raked Alaskan windscreen", sport: "swept sport windscreen", panoramic: "upright panoramic glazing" }[
        d.windowStyle
      ] || "panoramic glazing";
    this.equipment.add(archLabel + " / " + d.windowCount + "-pane " + winLabel);
    this.equipment.add("Low-profile glass cockpit with clear sightlines over the bow");
    this.equipment.add("Helm to " + (d.helmSide < 0 ? "port" : "starboard") + ", " + d.screenCount + " multifunction displays");
  },
});
