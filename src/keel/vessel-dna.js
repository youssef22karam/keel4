import { Random, clamp, hash, lerp } from "./util.js";
import { ARCHETYPES, PALETTES, PORTS, REG, TIERS, jit, makeName, makePalette, shade } from "./palettes.js"; // Hull-form genes. Every range is continuous, so no two seeds share a set of lines.
function hullForm(r, tier, key, d) {
  const R = (a, b) => r.range(a, b),
    F = d.F,
    su = clamp(d.L / 38, 0.6, 2.4);
  const f = {
    maxBeamAt: R(0.36, 0.5),
    sternWidth: R(0.74, 0.92),
    sternPow: R(1.7, 2.6),
    sternFull: R(0.62, 0.85),
    bowPow: R(1.9, 2.7),
    bowFull: R(0.74, 1),
    sheerType: r.pick(["sweep", "sweep", "flat", "stepped", "reverse"]),
    sheerLow: R(0.2, 0.38),
    sheerPow: R(1.5, 2.4),
    bowRise: F * R(0.35, 0.8),
    sternRise: F * R(0.02, 0.2),
    step: R(0.58, 0.72),
    stem: r.pick(["raked", "raked", "plumb", "clipper", "spoon"]),
    bowRake: R(0.5, 1.3),
    sternRake: R(-0.2, 0.55),
    sectionType: "round",
    bilge: R(0.8, 1.3),
    bilgeBow: R(0.5, 0.72),
    flare: R(0.02, 0.1),
    bowFlare: R(0.06, 0.22),
    chineQ: R(0.3, 0.42),
    chineQBow: R(0.52, 0.68),
    chineX: R(0.84, 0.93),
    chineXBow: R(0.5, 0.66),
    bottomPow: R(0.82, 1),
    sidePow: R(0.95, 1.3),
    keelAft: R(0.1, 0.42),
    keelAftPow: R(3, 6),
    keelFore: R(0.45, 0.88),
    keelForePow: R(5, 9),
    deckDrop: 0,
    focsle: 0,
    focsleDrop: 0,
    sectionCount: tier === 0 ? 30 : 44,
    deckTile: 1 / (0.8 * su),
  };
  const set = (o) => Object.assign(f, o),
    pick = (...a) => r.pick(a);
  switch (key) {
    case "skiff":
      set({
        sternWidth: R(0.6, 0.82),
        sheerType: "sweep",
        stem: pick("raked", "spoon", "plumb"),
        bowRise: F * R(0.4, 0.8),
        sternRise: F * R(0.1, 0.3),
      });
      break;
    case "dory":
      set({
        sectionType: "chine",
        chineQ: R(0.06, 0.1),
        chineQBow: R(0.08, 0.14),
        chineX: R(0.52, 0.66),
        chineXBow: R(0.3, 0.45),
        bottomPow: 1,
        sidePow: 1,
        sternWidth: R(0.2, 0.36),
        sheerType: "sweep",
        bowRise: F * R(0.7, 1.1),
        sternRise: F * R(0.4, 0.7),
        stem: "raked",
        bowRake: R(1.2, 2),
        sternRake: R(0.8, 1.4),
        keelAft: R(0.02, 0.1),
        keelFore: R(0.1, 0.3),
        maxBeamAt: R(0.44, 0.52),
      });
      break;
    case "faering":
      set({
        sternWidth: 0,
        sheerType: "sweep",
        bowRise: F * R(0.7, 1.2),
        sternRise: F * R(0.6, 1),
        sheerLow: R(0.42, 0.5),
        stem: pick("clipper", "spoon"),
        bowRake: R(1, 1.8),
        sternRake: R(1, 1.8),
        maxBeamAt: R(0.46, 0.54),
        bowFull: R(0.85, 1),
        sternFull: R(0.8, 0.95),
        keelAft: R(0.3, 0.6),
        keelAftPow: R(5, 8),
      });
      break;
    case "panga":
      set({
        sectionType: "chine",
        chineQ: R(0.3, 0.4),
        chineX: R(0.8, 0.9),
        sheerType: "flat",
        bowRise: F * R(0.8, 1.3),
        stem: "raked",
        bowRake: R(1.2, 2),
        sternWidth: R(0.82, 0.92),
        keelAft: R(0.02, 0.1),
      });
      break;
    case "coble":
      set({
        sternWidth: R(0.5, 0.7),
        sternRake: R(0.8, 1.4),
        keelFore: R(0.15, 0.4),
        stem: pick("plumb", "spoon"),
        bowRise: F * R(0.6, 1),
        sheerType: "sweep",
      });
      break;
    case "punt":
      set({
        sectionType: "chine",
        chineQ: R(0.1, 0.18),
        chineQBow: R(0.2, 0.3),
        chineX: R(0.8, 0.9),
        chineXBow: R(0.6, 0.75),
        bowFull: R(0.5, 0.62),
        bowPow: R(2.4, 3.2),
        sheerType: "flat",
        bowRise: F * R(0.15, 0.35),
        sternWidth: R(0.86, 0.95),
        stem: "raked",
        bowRake: R(1.4, 2.2),
        keelFore: R(0.7, 0.95),
        keelAft: R(0.05, 0.2),
      });
      break;
    case "planing":
      set({
        sectionType: "chine",
        sheerType: pick("flat", "reverse", "sweep", "stepped"),
        stem: "raked",
        bowRake: R(0.9, 1.6),
        sternWidth: R(0.86, 0.96),
        sternRake: R(-0.25, 0.2),
        keelAft: R(0.03, 0.12),
        keelFore: R(0.55, 0.9),
        maxBeamAt: R(0.34, 0.44),
      });
      break;
    case "sportfish":
      set({
        sectionType: "chine",
        sheerType: "sweep",
        bowRise: F * R(0.7, 1.05),
        sidePow: R(1.3, 1.7),
        stem: "raked",
        bowRake: R(1.2, 1.8),
        sternWidth: R(0.88, 0.95),
        keelAft: R(0.03, 0.12),
        sheerLow: R(0.15, 0.25),
        sternRise: 0,
      });
      break;
    case "downeast":
      set({
        bilge: R(0.9, 1.25),
        sheerType: pick("sweep", "sweep", "stepped"),
        bowRise: F * R(0.6, 0.95),
        sternWidth: R(0.8, 0.92),
        stem: pick("raked", "spoon", "plumb"),
        keelAft: R(0.3, 0.5),
        bowFlare: R(0.14, 0.26),
      });
      break;
    case "classic":
      set({
        sternWidth: r.next() < 0.45 ? 0 : R(0.5, 0.75),
        sheerType: pick("sweep", "sweep", "stepped"),
        bowRise: F * R(0.6, 1),
        sternRise: F * R(0.15, 0.4),
        stem: pick("spoon", "clipper", "plumb", "raked"),
        sternRake: R(0.4, 1),
        keelAft: R(0.3, 0.55),
      });
      break;
    case "workboat":
      set({
        sectionType: pick("round", "round", "chine"),
        sheerType: pick("sweep", "flat", "stepped"),
        stem: pick("plumb", "raked", "spoon"),
        sternWidth: R(0.8, 0.94),
      });
      break;
    default:
      set({
        bilge: R(1.2, 2) * (tier >= 3 ? 1.25 : 1),
        bilgeBow: R(0.55, 0.8),
        bowFull: R(0.7, 0.95),
        stem: pick("raked", "raked", "plumb", "clipper", "axe"),
        bowRake: R(0.6, 1.5),
        sheerType: pick("sweep", "stepped", "stepped", "flat", "reverse"),
        sternWidth: R(0.78, 0.94),
        keelAft: R(0.2, 0.5),
        maxBeamAt: R(0.4, 0.52),
        flare: R(0, 0.05),
        bowFlare: R(0.1, 0.25),
      });
  }
  // FLOORS SIT HIGH. The working deck is only a short bulwark below the sheer, so the crew can see over the side and, above
  // all, over the bow. (The sightline solver in exterior.js then trims the bow rise against the real eye height.)
  if (tier === 0)
    f.deckDrop = F - clamp(F * R(0.3, 0.42), 0.14, 0.5); // the sole of an open boat rides well above the waterline
  else if (tier === 1) f.deckDrop = clamp(F * R(0.14, 0.26), 0.14, 0.46);
  else f.deckDrop = Math.min(R(0.7, 1.0), F * 0.3);
  f.focsleDrop = tier <= 1 ? R(0.08, 0.16) : R(0.3, 1);
  return f;
}
export class VesselDNA {
  constructor(cost, seed, options = {}) {
    this.cost = cost;
    this.seed = seed >>> 0;
    this.attempt = options.attempt || 0;
    this.key = `${cost}:${this.seed}:keel-v3` + (this.attempt ? ":retry" + this.attempt : "");
    this.hash = hash(this.key);
    this.id = this.hash.toString(16).toUpperCase().padStart(8, "0");
    const r = this.stream("architecture");
    this.tier = cost < 1e4 ? 0 : cost < 5e5 ? 1 : cost < 1.5e7 ? 2 : cost < 2.5e8 ? 3 : 4;
    this.info = TIERS[this.tier];
    const tier = this.tier;
    this.progress = clamp(Math.log(cost / this.info.min) / Math.log(this.info.max / this.info.min), 0, 1);
    const p = clamp(this.progress + r.range(-0.095, 0.095), 0, 1);
    const ar = this.stream("archetype"),
      list = ARCHETYPES[tier];
    this.variant = ar.int(0, list.length - 1);
    this.arch = list[this.variant];
    this.type = this.arch.type;
    this.multi = Boolean(this.arch.multi);
    this.L = lerp(...this.info.length, p);
    if (tier === 4 && cost > 1e9) this.L += 230 * Math.log10(cost / 1e9);
    this.B = this.L * r.range(...this.info.beam) * (this.arch.slim || 1);
    this.D = this.L * r.range(...this.info.draft);
    this.F = this.L * r.range(...this.info.freeboard);
    this.form = hullForm(this.stream("hull-form"), tier, this.arch.hull || "ship", this);
    this.motif = this.hash % 23;
    this.ornament = (this.hash >>> 5) % 11;
    this.layoutBit = (this.hash >>> 11) % 7; // House and bridge proportions follow the budget; where they sit follows the archetype.
    const su = this.L <= 140 ? clamp(this.L / 38, 0.6, 2.4) : 2.4 * Math.pow(this.L / 140, 0.7);
    this.cabinStyle = tier === 0 ? "open" : this.arch.house || "walkin";
    this.bridgeW =
      tier === 1
        ? Math.max(1.7, this.B * r.range(0.56, 0.7))
        : tier === 2
          ? this.B * r.range(0.56, 0.68)
          : tier === 3
            ? clamp(this.B * 0.6, 7, 17)
            : clamp(this.B * 0.42, 12, 24);
    this.bridgeL =
      tier === 1
        ? clamp(this.L * r.range(0.22, 0.3), 2.5, 5.6)
        : tier === 2
          ? clamp(this.L * 0.17, 4, 8)
          : tier === 3
            ? clamp(this.L * 0.11, 7.5, 13)
            : clamp(this.L * 0.1, 10, 17);
    this.bridgeH = [1.5, 2.35, 2.8, 3.1, 3.4][tier] * r.range(0.97, 1.03);
    this.levels = 0;
    this.scale = 32 / this.L;
    if (this.cabinStyle === "pilothouse") {
      this.bridgeW *= 0.74;
      this.bridgeL *= 0.8;
      this.bridgeH *= 0.88;
    }
    this.tiers = tier <= 1 ? 0 : tier === 2 ? (this.L > 32 && r.next() > 0.7 ? 2 : 1) : tier === 3 ? r.int(2, 4) : r.int(4, 6);
    this.tierH =
      tier === 2
        ? r.range(2.25, 2.6)
        : tier === 3
          ? r.range(2.6, 3) * clamp(this.L / 90, 1, 1.4)
          : r.range(3.1, 3.6) * clamp(this.L / 170, 1, 2.3);
    this.tierStep = r.range(0.5, 1.6) * su;
    // Big ships carry a deckhouse sized to the hull; only the wheelhouse on top stays human-scaled.
    this.houseWide =
      tier <= 2
        ? this.bridgeW
        : tier === 3
          ? Math.max(this.bridgeW, this.B * r.range(0.55, 0.8))
          : this.B * (this.multi ? 0.38 : r.range(0.6, 0.85));
    this.houseL = tier <= 1 ? this.bridgeL : Math.max(this.bridgeL * 1.2, this.L * (tier === 2 ? r.range(0.2, 0.32) : r.range(0.22, 0.36)));
    this.houseZ = ((this.arch.pos ?? 0.5) + r.range(-0.035, 0.035) - 0.5) * this.L;
    this.sideDeck = tier === 1 ? r.range(0.22, 0.5) : r.next() < 0.2 ? 0.06 * su : tier === 2 ? r.range(0.5, 1.1) : r.range(1, 2.4);
    this.forward = (this.arch.pos ?? 0.5) > 0.45;
    this.bridgeZ = this.houseZ;
    this.wantFocsle = tier > 0 && (Boolean(this.arch.focsle) || r.next() < 0.35);
    this.focsleT = r.range(0.68, 0.8);
    this.mastK = r.range(0.75, 1.4);
    this.funnel = r.pick(["round", "block", "twin", "none"]);
    this.windowShape = r.pick(["square", "square", "round", "strip"]);
    this.houseBand = r.next() > 0.45; // Identity: an invented name, an invented livery.
    const identity = this.stream("identity");
    this.name = makeName(identity);
    this.palette = makePalette(identity);
    if (cost === 5000000 && this.seed === 42819 && !this.attempt) {
      this.name = "Arctic Fox";
      this.palette = { ...PALETTES[10] };
    }
    const pal = this.palette;
    if (tier === 0) {
      const wood = jit(identity.pick(["#a9794a", "#8f6238", "#b98d5c", "#7d5234", "#c29a66"]), identity, 0.02, 0.1, 0.06);
      this.varnished = identity.next() < 0.45;
      if (this.varnished) {
        pal.hull = wood;
        pal.bottom = identity.next() < 0.5 ? shade(wood, -0.1) : pal.bottom;
      }
      this.guardColor = identity.pick([shade(wood, -0.14), pal.accent, pal.trim, "#e9e4d2"]);
      this.innerColor = identity.next() < 0.7 ? shade(wood, 0.06) : identity.pick([pal.body, "#aeb8a8", "#c9c2a8"]);
      this.deckKind = "teak";
      pal.deck = shade(wood, 0.1, -0.05);
    } else {
      this.varnished = false;
      this.guardColor = identity.pick([pal.trim, pal.trim, pal.accent, "#e8e5d8", "#7a5a3a", pal.body]);
      this.innerColor = identity.pick([pal.body, pal.body, "#d6d0bb", shade(pal.deck, 0.12), pal.hull]);
      this.deckKind =
        tier === 1
          ? identity.pick(["teak", "nonslip", "nonslip"])
          : tier === 2
            ? identity.pick(["steel", "steel", "nonslip", "teak"])
            : identity.pick(["steel", "nonslip"]);
      if (this.deckKind === "teak") pal.deck = jit("#c3a279", identity, 0.02, 0.08, 0.05);
    }
    const lr = this.stream("livery"),
      F = this.F,
      clean = Boolean(this.arch.clean);
    this.livery = {
      scheme:
        tier === 0
          ? lr.pick(["solid", "solid", "band", "split"])
          : lr.pick(["solid", "solid", "band", "band", "belt", "split", "sweep"]),
      c2: lr.pick([pal.body, pal.accent, pal.trim, shade(pal.hull, 0.16), shade(pal.hull, -0.12), "#f1eee2"]),
      bandW: F * lr.range(0.16, 0.38),
      split: lr.range(0.25, 0.5),
      wedgeT: lr.range(0.6, 0.8),
      slant: lr.range(0.03, 0.1),
      sweepPow: lr.range(1.2, 2.2),
      sweepW: lr.range(0.08, 0.2),
      blocks: lr.int(1, 3),
      blockT: lr.range(0.3, 0.5),
      blockGap: lr.range(0.07, 0.11),
      blockLen: lr.range(0.03, 0.06),
      stripes: lr.pick([0, 1, 1, 2, 2, 3]),
      stripeOff: F * lr.range(0.12, 0.3),
      stripeGap: F * lr.range(0.06, 0.1),
      stripeW: F * lr.range(0.02, 0.045),
      stripeColor: lr.pick([pal.accent, pal.body, "#f1efe4", pal.trim]),
      stripe2: lr.pick([pal.accent, "#f1efe4", pal.trim]),
      boot: lr.next() > 0.25,
      bootColor: lr.pick(["#f2f0e6", pal.trim, pal.accent, "#161b1a"]),
      wear: clean
        ? lr.range(0, 0.12)
        : [lr.range(0.15, 0.6), lr.range(0, 0.5), lr.range(0.3, 1), lr.range(0.2, 0.8), lr.range(0, 0.3)][tier],
      planked:
        tier === 0 ? lr.int(5, 9) : tier === 1 && ["classic", "downeast"].includes(this.arch.hull) && lr.next() < 0.35 ? lr.int(8, 12) : 0,
      plates: tier >= 2 ? Math.min(60, Math.round(this.L / 2.4)) : 0,
      scuppers: tier === 1 ? (this.form.deckDrop > 0.4 ? lr.int(3, 6) : 0) : tier >= 2 ? Math.min(30, Math.round(this.L / 3)) : 0,
      scupperW: tier <= 1 ? 0.24 : 0.5 * su,
      scupperH: tier <= 1 ? 0.07 : 0.14 * su,
      ports: tier >= 2 ? lr.int(2, 7) : 0,
      portR: 0.16 * su,
      hawse: tier >= 2 ? 0.22 * su : 0,
      draft: tier >= 2,
      reg: lr.next() < [0.5, 0.85, 0.85, 0.3, 0.2][tier] ? lr.pick(REG) + " " + lr.int(1, 999) : "",
      regT: tier === 0 ? lr.range(0.76, 0.82) : lr.range(0.7, 0.77),
      regH: lr.range(0.22, 0.34),
      nameSide: true,
      nameT: tier >= 3 ? lr.range(0.7, 0.78) : tier === 0 ? lr.range(0.5, 0.6) : lr.range(0.5, 0.58),
      nameY: lr.range(0.6, 0.76),
      port: lr.pick(PORTS),
    };
    if (tier >= 3) this.livery.reg = "";
    if (tier === 0 && this.livery.reg && this.name.length > 9) this.livery.nameSide = false;
    this.sail = this.arch.sail
      ? {
          kind: lr.pick(["lug", "sprit", "lug"]),
          color: lr.pick(["#8a4b34", "#e8dfc8", "#a8402f", "#d8c9a0", "#3f5d70", "#c98a3c"]),
          mastT: lr.range(0.6, 0.68),
          h: this.L * lr.range(0.8, 1.05),
        }
      : null;
    const gr = this.stream("gear");
    this.gear = new Set((this.arch.gear || []).filter(() => gr.next() < 0.9 + this.progress * 0.1));
    const extras =
      tier === 1
        ? ["tyres", "totes", "buoys", "hatch", "raft", "steadysail"]
        : tier === 2
          ? ["tyres", "totes", "buoys", "hatch", "raft", "crane", "steadysail"]
          : tier >= 3
            ? ["raft", "crane2", "hatch", "totes"]
            : [];
    for (const k of extras) if (gr.next() < (tier === 1 ? 0.33 : 0.45)) this.gear.add(k);
    // No nets, no tenders or lifeboats, no loose buoys or floats, no deck chairs: only gear that is bolted to the vessel.
    for (const k of [
      "netdrum", "netpile", "shrimpbooms", "beams", "powerblock", "dredges", "sternreel", "bowreel",
      "skiff", "lifeboat", "buoys", "chair", "steadysail", "doors", "gantry2", "tyres",
    ])
      this.gear.delete(k);
    this.power = tier === 1 ? this.arch.power || "inboard" : "inboard";
    this.screws = tier >= 3 || (tier === 2 && gr.next() < 0.3) ? 2 : 1; // INTERIOR GRADE IS SCALED TO THE BUDGET: a $20K boat must never get a yacht joinery shop.
    this.grade = this.tier <= 1 ? "workboat" : this.tier === 2 ? "standard" : "luxury";
    const interiorPool =
      this.grade === "workboat"
        ? ["workboat", "workboat", "workboat", "painted"]
        : this.grade === "standard"
          ? ["walnut", "ivory", "painted", "teak"]
          : ["walnut", "walnut", "ivory", "graphite"];
    this.finish =
      options.finish && options.finish !== "auto" && this.finishAllowed(options.finish)
        ? options.finish
        : cost === 5000000 && this.seed === 42819
          ? "walnut"
          : this.stream("interior").pick(interiorPool);
    this.revision = options.revision || 0;
    this.material =
      tier === 0
        ? this.varnished
          ? "Oiled clinker timber"
          : "Painted clinker timber"
        : tier === 1
          ? this.livery.planked
            ? "Carvel-planked timber"
            : this.form.sectionType === "chine"
              ? r.pick(["Welded aluminium", "Composite"])
              : "Composite"
          : this.info.material;
    this.speed = clamp(2.4 * Math.sqrt(this.L) * r.range(0.85, 1.1), 3, 24);
    this.displacement = this.L * this.B * this.D * 0.55 * 1.025;
    this.hold = this.displacement * 0.22;
    const stemName = { raked: "Raked bow", plumb: "Plumb bow", clipper: "Clipper bow", spoon: "Spoon bow", axe: "Axe bow" }[this.form.stem];
    this.hullLabel = (
      stemName +
      " / " +
      (this.form.sternWidth < 0.02 ? "canoe stern" : this.form.sternRake < 0 ? "reverse transom" : "transom stern") +
      " / " +
      (this.form.sectionType === "chine" ? "hard chine" : "round bilge")
    ).toUpperCase();
    const gene = this.stream("machinery");
    this.propellerBlades = gene.int(3, 5);
    this.radarStyle = gene.pick(["array", "array", "dome"]);
    const arch = this.stream("window-arch:" + this.finish);
    this.windowCount = this.tier <= 1 ? arch.pick([2, 3]) : this.tier === 2 ? arch.pick([3, 4]) : arch.pick([4, 5, 5]);
    this.windowStyle = this.tier >= 2 ? arch.pick(["alaskan", "alaskan", "sport"]) : arch.pick(["sport", "alaskan", "panoramic"]);
    this.cabinRake =
      this.windowStyle === "alaskan"
        ? arch.range(-0.26, -0.15)
        : this.windowStyle === "sport"
          ? arch.range(0.12, 0.24)
          : arch.range(-0.03, 0.03);
    this.steeringStyle =
      this.tier >= 4 ? "sport" : this.tier === 1 ? gene.pick(["sport", "classic"]) : gene.pick(["classic", "classic", "sport"]);
    const rig = this.stream("fishing-rig");
    this.outrigger = {
      style: rig.pick(["carbon", "telescopic", "truss"]),
      reach: rig.range(0.8, 1.25),
      lift: rig.range(0.85, 1.2),
      rods: rig.int(2, 5),
    }; // BRIDGE ARCHITECTURE GENES: every seed produces a genuinely different wheelhouse.
    const br = this.stream("bridge-architecture:" + (options.revision || 0));
    this.bridgeArchetype =
      this.tier >= 3
        ? br.pick(["command", "command", "panoramic"])
        : this.tier === 2
          ? br.pick(["workboat", "command", "panoramic"])
          : br.pick(["workboat", "workboat", "pilothouse"]);
    this.helmSide = br.pick([-1, 1]);
    this.consoleStyle = this.grade === "workboat" ? br.pick(["straight", "wrap", "center"]) : br.pick(["wrap", "straight", "stepped"]);
    this.screenCount = this.grade === "workboat" ? br.pick([1, 2]) : this.grade === "standard" ? br.pick([2, 3]) : br.pick([3, 3, 4]);
    this.seatCount = this.grade === "workboat" ? 1 : br.pick([1, 2, 2]);
    this.overheadPod = this.grade !== "workboat" && br.next() > 0.28;
    this.hasSettee = this.grade === "luxury" ? br.next() > 0.3 : br.next() > 0.72;
    this.hasChartTable = this.grade === "workboat" ? false : this.grade === "standard" ? br.next() > 0.35 : br.next() > 0.18;
    this.ceilingStyle = this.grade === "workboat" ? br.pick(["plain", "panels"]) : br.pick(["battens", "panels", "ribs"]);
    this.mullionWidth = this.grade === "workboat" ? br.range(0.03, 0.046) : br.range(0.018, 0.028);
    this.visorDepth = br.range(0.3, 0.56);
    this.cabinShape = this.grade === "workboat" ? br.pick(["block", "tapered", "raked"]) : br.pick(["tapered", "raked", "block", "flared"]);
    this.floorCover = br.pick(["bare", "runner", "mat"]);
    this.gearRack = br.next() > 0.45;
    this.trimColourIndex = br.int(0, PALETTES.length - 1);
  }
  finishAllowed(f) {
    if (this.grade === "workboat") return ["workboat", "painted"].includes(f);
    if (this.grade === "standard") return ["walnut", "ivory", "painted", "teak"].includes(f);
    return ["walnut", "ivory", "graphite"].includes(f);
  }
  stream(name) {
    return new Random(hash(`${this.key}:${name}`));
  }
}
