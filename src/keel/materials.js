import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { TAU, V, clamp, lerp } from "./util.js";
import { jit } from "./palettes.js";
import { drawNauticalChart } from "./charts.js";

export const DISPLAY_ATLAS = {
  chart: [0, 0, 256, 192],
  radar: [256, 0, 256, 192],
  sounder: [0, 192, 256, 192],
  printed: [256, 192, 128, 96],
  artwork: [384, 192, 128, 96],
  clock: [256, 288, 128, 96],
  barometer: [384, 288, 128, 96],
  overhead: [0, 384, 512, 128],
};

export function remapUV(geo, rect, size = 512) {
  const [x0, y0, rw, rh] = rect,
    pad = 1.5;
  const u0 = (x0 + pad) / size,
    u1 = (x0 + rw - pad) / size;
  const v1 = 1 - (y0 + pad) / size,
    v0 = 1 - (y0 + rh - pad) / size;
  const uv = geo.getAttribute("uv");
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, lerp(u0, u1, uv.getX(i)), lerp(v0, v1, uv.getY(i)));
  uv.needsUpdate = true;
  return geo;
}

export function applyVertexColor(geo, hex) {
  const pos = geo.getAttribute("position");
  if (!pos) return geo;
  const c = new THREE.Color(hex),
    n = pos.count,
    arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(arr, 3));
  return geo;
}

export class Materials {
  constructor(d) {
    this.dna = d;
    this.all = [];
    this.textures = new Set();
    this.displays = [];
    this.displayKinds = new Set();
    const p = d.palette,
      finish = d.finish,
      fit = d.stream("fitout-surfaces:" + d.revision + ":" + d.tier);
    const surface = {
      workboat: {
        wood: ["#b09a74", "#b6a07d", "#a98f69"],
        head: "#c9cbc0",
        console: "#46584f",
        trim: "metal",
        seat: ["#57676b", "#5f6c68", "#4f6167"],
        piping: "#98a39a",
        floor: "#a99b7c",
        rug: "#6d7365",
      },
      painted: {
        wood: ["#d3c4a6", "#cfc0a1", "#c8bd9f"],
        head: "#e0e0d3",
        console: "#54635a",
        trim: "chrome",
        seat: ["#68797a", "#708079", "#5f7173"],
        piping: "#c3c6b8",
        floor: "#bdb49a",
        rug: "#77806f",
      },
      teak: {
        wood: ["#b79468", "#bd9d74", "#b08c60"],
        head: "#e7e3d5",
        console: "#263c38",
        trim: "bronze",
        seat: ["#6c6956", "#69705c", "#59634f"],
        piping: "#b5a38b",
        floor: "#c4a77e",
        rug: "#5a6350",
      },
      walnut: {
        wood: ["#896348", "#936e50", "#805e48"],
        head: "#e6e3d4",
        console: "#263c38",
        trim: "bronze",
        seat: ["#59634f", "#69705c", "#6c6956"],
        piping: "#b5a38b",
        floor: "#c4a77e",
        rug: "#5a6350",
      },
      ivory: {
        wood: ["#b79a70", "#b79f7c", "#bea783"],
        head: "#e6e3d4",
        console: "#d2d2bf",
        trim: "bronze",
        seat: ["#5c6e72", "#617879", "#7b8173"],
        piping: "#b5a38b",
        floor: "#c4a77e",
        rug: "#5a6350",
      },
      graphite: {
        wood: ["#72654f", "#796f59", "#686452"],
        head: "#6a7165",
        console: "#263c38",
        trim: "chrome",
        seat: ["#444d45", "#515e57", "#525e62"],
        piping: "#848b79",
        floor: "#c4a77e",
        rug: "#4d5a4e",
      },
    }[finish] || {
      wood: ["#896348", "#936e50", "#805e48"],
      head: "#e6e3d4",
      console: "#263c38",
      trim: "bronze",
      seat: ["#59634f", "#69705c", "#6c6956"],
      piping: "#b5a38b",
      floor: "#c4a77e",
      rug: "#5a6350",
    };
    const bare = d.grade === "workboat";
    const woodColor = jit(fit.pick(surface.wood), fit, 0.03, 0.12, 0.09);
    // Texture #1 (512x512): Wood grain + subtle plank caulking
    const woodTex = this.woodTexture(fit);
    // Texture #2 (128x128): Woven fabric / fine non-slip deck grain
    const fabricTex = this.fabricTexture();
    const seatColor = fit.pick(surface.seat);
    const ceramicColor = fit.pick(["#d5d5bf", "#aebbb0", "#c8bc9e"]);

    // 8 core shared MeshStandardMaterials (plus lazy #9 display and #10 label = <= 10 total):
    this.matPaint = this.std("Hull & superstructure paint", "#ffffff", { vertexColors: true, roughness: 0.42, metalness: 0.16 });
    this.matDeck = this.std("Marine deck", p.deck, { roughness: 0.86, metalness: 0.03 });
    this.matHull = this.std("Hull paintwork", "#ffffff", { roughness: 0.4, metalness: 0.1 });
    this.matCanvas = this.std("Sailcloth, canvas & netting", "#ffffff", {
      vertexColors: true,
      roughness: 0.92,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    this.matWood = this.std(bare ? "Marine plywood timber" : "Marine joinery timber", "#ffffff", {
      vertexColors: true,
      map: woodTex,
      roughness: bare ? 0.76 : 0.48,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.matMetal = this.std("Marine metalwork", "#ffffff", {
      vertexColors: true,
      roughness: 0.25,
      metalness: 0.88,
      side: THREE.DoubleSide,
    });
    this.matGlass = this.std("Low-iron marine glazing", "#91b5aa", {
      roughness: 0.09,
      metalness: 0.06,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.matFabric = this.std("Marine upholstery & cordage", "#ffffff", {
      vertexColors: true,
      map: fabricTex,
      roughness: 0.84,
      metalness: 0,
    });
    this.matDark = this.std("Dark marine trim & rubber", "#ffffff", { vertexColors: true, roughness: 0.52, metalness: 0.26 });
    this.matGlow = this.std("Marine lighting & indicators", "#fff1d5", {
      vertexColors: true,
      emissive: "#ffe0ac",
      emissiveIntensity: 1.7,
      roughness: 0.25,
    });

    // Direct material references read/mutated by app.js:
    this.glass = this.matGlass;
    this.led = this.matGlow;

    // Color-tagged palette slots mapped onto the 8 shared MeshStandardMaterials:
    const slot = (material, color, extra = null) => (extra ? { material, color, ...extra } : { material, color });
    this.hull = slot(this.matPaint, p.hull, { isHull: true });
    this.bottom = slot(this.matPaint, p.bottom, { isHull: true });
    this.boot = slot(this.matPaint, p.trim, { isHull: true });
    this.body = slot(this.matPaint, p.body);
    this.accent = slot(this.matPaint, p.accent);
    this.rail = slot(this.matPaint, "#dedfd0");
    this.orange = slot(this.matPaint, "#c97040");
    this.red = slot(this.matPaint, "#a73c32");
    this.crate = slot(this.matPaint, "#b1b3a0");
    this.ivory = slot(this.matPaint, surface.head);
    this.console = slot(this.matPaint, surface.console);
    this.paper = slot(this.matPaint, "#e1dcc2");
    this.ceramic = slot(this.matPaint, ceramicColor);
    this.coffee = slot(this.matPaint, "#30221a");
    this.leaf = slot(this.matPaint, "#405c35");
    this.guard = slot(this.matPaint, d.guardColor || p.trim);
    this.inner = slot(this.matPaint, d.innerColor || p.body);
    this.pane = slot(this.matMetal, "#1d2c33");
    this.steel = slot(this.matPaint, "#8d9690");
    this.floats = ["#e8662c", "#f2b21d", "#e5457d", "#f4f0e2", "#d93a2b", "#35a0c9"].map((c) => slot(this.matPaint, c));
    this.tubs = ["#2f6fae", "#d9732b", "#9aa3a5", "#f0eee6", "#2f8f6a", "#c9382e"].map((c) => slot(this.matPaint, c));
    this.sail = slot(this.matCanvas, d.sail?.color || "#e8dfc8");
    this.awning = slot(this.matCanvas, p.accent);
    this.netting = slot(this.matCanvas, "#3f5348");
    this.bookMats = ["#596f68", "#b59965", "#a5684f", "#314a52", "#b5b4a0"].map((c) => slot(this.matPaint, c));

    this.deck = slot(this.matDeck, p.deck);
    this.wood = slot(this.matWood, woodColor);
    this.innerWood = slot(this.matWood, "#aa8c68");
    this.floor = slot(this.matWood, surface.floor);

    this.metal = slot(this.matMetal, "#b0b8ae");
    this.chrome = slot(this.matMetal, "#cbd1c6");
    this.bronze = slot(this.matMetal, "#ae8a50");
    this.blade = slot(this.matMetal, "#b69258");
    this.trim = surface.trim === "chrome" ? this.chrome : surface.trim === "metal" ? this.metal : this.bronze;

    this.leather = slot(this.matFabric, seatColor);
    this.piping = slot(this.matFabric, surface.piping);
    this.rug = slot(this.matFabric, surface.rug);
    this.rope = slot(this.matFabric, "#a79976");
    this.net = slot(this.matFabric, "#46594c");

    this.dark = slot(this.matDark, p.trim);
    this.rubber = slot(this.matDark, "#24342e");
    this.top = slot(this.matDark, "#28352f");

    this.green = slot(this.matGlow, "#5ac389");
    this.port = slot(this.matGlow, "#e65c44");

    // Lazy shared atlas handles (Texture #3 = displays, Texture #4 = labels)
    this.displayAtlas = null;
    this.labelAtlas = null;
    this.staticDrawn = new Set();
  }
  std(name, color, props = {}) {
    const mat = new THREE.MeshStandardMaterial({ name, color, ...props });
    this.all.push(mat);
    return mat;
  }
  texture(canvas, repeat = null) {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 2;
    if (repeat) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(...repeat);
    }
    this.textures.add(t);
    return t;
  }
  canvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return [c, c.getContext("2d")];
  }
  woodTexture(r) {
    const [c, x] = this.canvas(512, 512);
    x.fillStyle = "#d2bd9e";
    x.fillRect(0, 0, 512, 512);
    for (let j = 0; j < 8; j++) {
      const px = j * 64;
      x.fillStyle = `rgba(80,62,40,${j % 2 ? 0.04 : 0.015})`;
      x.fillRect(px, 0, 64, 512);
      x.fillStyle = "#4a453544";
      x.fillRect(px, 0, 1.5, 512);
    }
    for (let i = 0; i < 280; i++) {
      const a = r.range(0, 512);
      x.strokeStyle = `rgba(68,43,24,${r.range(0.025, 0.12)})`;
      x.lineWidth = r.range(0.4, 1.3);
      x.beginPath();
      x.moveTo(a, 0);
      x.bezierCurveTo(a + Math.sin(i) * 10, 160, a - 6, 340, a + 4, 512);
      x.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = r.range(0, 512),
        b = r.range(0, 512);
      x.strokeStyle = "#51361c15";
      x.beginPath();
      x.ellipse(a, b, r.range(2, 5), r.range(22, 55), 0.03, 0, TAU);
      x.stroke();
    }
    return this.texture(c, [1.5, 1.5]);
  }
  fabricTexture() {
    const [c, x] = this.canvas(128, 128);
    x.fillStyle = "#b8b5a6";
    x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 2) {
      x.strokeStyle = i % 4 ? "#9c9d9055" : "#e2dfc055";
      x.beginPath();
      x.moveTo(i, 0);
      x.lineTo(i, 128);
      x.moveTo(0, i);
      x.lineTo(128, i);
      x.stroke();
    }
    return this.texture(c, [8, 8]);
  }
  ensureDisplayAtlas() {
    if (this.displayAtlas) return this.displayAtlas;
    const [c, ctx] = this.canvas(512, 512);
    ctx.fillStyle = "#0e2220";
    ctx.fillRect(0, 0, 512, 512);
    const texture = this.texture(c);
    const material = new THREE.MeshBasicMaterial({ name: "Bridge displays", map: texture, toneMapped: false });
    this.all.push(material);
    this.displayAtlas = { canvas: c, ctx, texture, material };
    this.displays.push(this.displayAtlas);
    return this.displayAtlas;
  }
  ensureLabelAtlas() {
    if (this.labelAtlas) return this.labelAtlas;
    const [c, ctx] = this.canvas(512, 512);
    const texture = this.texture(c);
    const material = new THREE.MeshBasicMaterial({
      name: "Hull lettering & markings",
      map: texture,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.all.push(material);
    this.labelAtlas = { canvas: c, ctx, texture, material, slots: 0 };
    return this.labelAtlas;
  }
  label(text, color = "#e0e5d2", bg = null, aspect = 7, font = 500) {
    const atlas = this.ensureLabelAtlas(),
      slot = Math.min(3, atlas.slots++),
      y0 = slot * 128,
      h = 128,
      w = 512;
    const x = atlas.ctx;
    x.save();
    x.clearRect(0, y0, w, h);
    if (bg) {
      x.fillStyle = bg;
      x.fillRect(0, y0, w, h);
    }
    x.fillStyle = color;
    const fontSize = Math.min(h * 0.58, (w / Math.max(1, text.length)) * 1.15);
    x.font = `${font} ${fontSize}px Arial`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(text, w * 0.5, y0 + h * 0.53, w - 16);
    x.restore();
    atlas.texture.needsUpdate = true;
    return { material: atlas.material, rect: [0, y0, w, h] };
  }
  display(kind) {
    const atlas = this.ensureDisplayAtlas();
    this.displayKinds.add(kind);
    return { material: atlas.material, rect: DISPLAY_ATLAS[kind] || DISPLAY_ATLAS.chart };
  }
  chartPaper() {
    const atlas = this.ensureDisplayAtlas(),
      rect = DISPLAY_ATLAS.printed;
    if (!this.staticDrawn.has("printed")) {
      this.staticDrawn.add("printed");
      const [x0, y0, rw, rh] = rect,
        x = atlas.ctx;
      x.save();
      x.beginPath();
      x.rect(x0, y0, rw, rh);
      x.clip();
      x.translate(x0, y0);
      drawNauticalChart(x, rw, rh, 0, true);
      x.restore();
      atlas.texture.needsUpdate = true;
    }
    return { material: atlas.material, rect };
  }
  dial(kind = "clock") {
    const atlas = this.ensureDisplayAtlas(),
      key = kind === "clock" ? "clock" : "barometer",
      rect = DISPLAY_ATLAS[key];
    if (!this.staticDrawn.has(key)) {
      this.staticDrawn.add(key);
      const [x0, y0, rw, rh] = rect,
        x = atlas.ctx,
        cx = x0 + rw * 0.5,
        cy = y0 + rh * 0.5,
        R = Math.min(rw, rh) * 0.44;
      x.save();
      x.fillStyle = "#dedbc7";
      x.fillRect(x0, y0, rw, rh);
      x.translate(cx, cy);
      for (let i = 0; i < 24; i++) {
        const a = (i * TAU) / 24;
        x.strokeStyle = "#4c5648";
        x.lineWidth = i % 2 ? 1 : 2;
        x.beginPath();
        x.moveTo(Math.sin(a) * (i % 2 ? R * 0.86 : R * 0.76), -Math.cos(a) * (i % 2 ? R * 0.86 : R * 0.76));
        x.lineTo(Math.sin(a) * R * 0.95, -Math.cos(a) * R * 0.95);
        x.stroke();
      }
      x.strokeStyle = "#2c342b";
      x.lineCap = "round";
      if (key === "clock") {
        x.lineWidth = 2.4;
        x.beginPath();
        x.moveTo(0, 0);
        x.lineTo(-R * 0.42, -R * 0.32);
        x.stroke();
        x.lineWidth = 1.6;
        x.beginPath();
        x.moveTo(0, 0);
        x.lineTo(R * 0.55, -R * 0.45);
        x.stroke();
      } else {
        x.lineWidth = 2;
        x.beginPath();
        x.moveTo(0, R * 0.15);
        x.lineTo(R * 0.48, -R * 0.48);
        x.stroke();
      }
      x.fillStyle = "#ae8a50";
      x.beginPath();
      x.arc(0, 0, 3, 0, TAU);
      x.fill();
      x.restore();
      atlas.texture.needsUpdate = true;
    }
    return { material: atlas.material, rect };
  }
  artwork(r) {
    const atlas = this.ensureDisplayAtlas(),
      rect = DISPLAY_ATLAS.artwork;
    if (!this.staticDrawn.has("artwork")) {
      this.staticDrawn.add("artwork");
      const [x0, y0, rw, rh] = rect,
        x = atlas.ctx;
      x.save();
      x.beginPath();
      x.rect(x0, y0, rw, rh);
      x.clip();
      x.translate(x0, y0);
      x.scale(rw / 768, rh / 480);
      const g = x.createLinearGradient(0, 0, 0, 480);
      g.addColorStop(0, "#91aaa9");
      g.addColorStop(0.55, "#e0cdb0");
      g.addColorStop(0.56, "#667e79");
      g.addColorStop(1, "#294a4d");
      x.fillStyle = g;
      x.fillRect(0, 0, 768, 480);
      x.fillStyle = "#f2ddaf";
      x.beginPath();
      x.arc(575, 155, 34, 0, TAU);
      x.fill();
      for (let i = 0; i < 60; i++) {
        const y = r.range(275, 480);
        x.strokeStyle = `rgba(210,216,186,${r.range(0.05, 0.3)})`;
        x.lineWidth = r.range(2, 4);
        x.beginPath();
        const a = r.range(0, 768);
        x.moveTo(a, y);
        x.lineTo(a + r.range(18, 90), y);
        x.stroke();
      }
      x.fillStyle = "#2f4544";
      x.beginPath();
      x.moveTo(205, 319);
      x.lineTo(439, 319);
      x.lineTo(405, 355);
      x.lineTo(237, 350);
      x.closePath();
      x.fill();
      x.fillStyle = "#d4c8a6";
      x.fillRect(300, 273, 58, 46);
      x.fillStyle = "#3e5250";
      x.fillRect(308, 283, 17, 18);
      x.fillRect(331, 283, 18, 18);
      x.lineWidth = 6;
      x.strokeStyle = "#334a47";
      x.beginPath();
      x.moveTo(325, 274);
      x.lineTo(325, 207);
      x.lineTo(363, 242);
      x.stroke();
      x.restore();
      atlas.texture.needsUpdate = true;
    }
    return { material: atlas.material, rect };
  }
}

export class Parts {
  constructor(root) {
    this.root = root;
  }
  resolveMat(mat) {
    if (Array.isArray(mat)) return { material: mat, color: null, rect: null, isHull: false };
    if (mat && mat.isMaterial) return { material: mat, color: mat.vertexColors ? "#ffffff" : null, rect: null, isHull: false };
    return { material: mat.material, color: mat.color || null, rect: mat.rect || null, isHull: Boolean(mat.isHull) };
  }
  mesh(geo, mat, pos = [0, 0, 0], rot = null, parent = this.root) {
    const info = this.resolveMat(mat),
      realMat = info.material;
    if (info.rect) remapUV(geo, info.rect);
    if (!Array.isArray(realMat) && realMat.vertexColors && !geo.getAttribute("color")) applyVertexColor(geo, info.color || "#ffffff");
    const a = new THREE.Mesh(geo, realMat);
    a.position.set(...pos);
    if (rot) a.rotation.set(...rot);
    a.castShadow = !Array.isArray(realMat) ? !realMat.transparent : true;
    a.receiveShadow = true;
    if (info.isHull) a.userData.isHull = true;
    if (this.tag) a.userData.tag = this.tag;
    parent.add(a);
    return a;
  }
  box(w, h, d, x, y, z, mat, parent = this.root, rot = null) {
    return this.mesh(new THREE.BoxGeometry(w, h, d), mat, [x, y, z], rot, parent);
  }
  round(w, h, d, x, y, z, mat, parent = this.root, r = 0.03, rot = null) {
    const geo =
      Math.max(w, h, d) < 0.25
        ? new THREE.BoxGeometry(w, h, d)
        : new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w * 0.48, h * 0.48, d * 0.48));
    return this.mesh(geo, mat, [x, y, z], rot, parent);
  }
  cylinder(rt, rb, h, x, y, z, mat, parent = this.root, rot = null, n = 12) {
    return this.mesh(new THREE.CylinderGeometry(rt, rb, h, Math.min(n, 12)), mat, [x, y, z], rot, parent);
  }
  sphere(rx, ry, rz, x, y, z, mat, parent = this.root) {
    const a = this.mesh(new THREE.SphereGeometry(1, 12, 8), mat, [x, y, z], null, parent);
    a.scale.set(rx, ry, rz);
    return a;
  }
  torus(r, t, x, y, z, mat, parent = this.root, rot = null, arc = TAU, radial = 8, tubular = 16) {
    return this.mesh(new THREE.TorusGeometry(r, t, Math.min(radial, 8), Math.min(tubular, 16), arc), mat, [x, y, z], rot, parent);
  }
  rod(a, b, r, mat, parent = this.root, n = 6) {
    a = Array.isArray(a) ? V(...a) : a;
    b = Array.isArray(b) ? V(...b) : b;
    const delta = b.clone().sub(a);
    if (delta.lengthSq() < 1e-12) return null;
    const o = this.mesh(
      new THREE.CylinderGeometry(r, r, delta.length(), Math.min(n, 8), 1, true),
      mat,
      a.clone().add(b).multiplyScalar(0.5).toArray(),
      null,
      parent,
    );
    o.quaternion.setFromUnitVectors(V(0, 1, 0), delta.normalize());
    return o;
  }
  pipeGeometry(pts, r, closed = false, steps = null, radial = 6) {
    const points = pts.map((a) => (Array.isArray(a) ? V(...a) : a.clone()));
    if (closed && points[0].distanceToSquared(points.at(-1)) < 1e-10) points.pop();
    const c = new THREE.CatmullRomCurve3(points, closed, "centripetal");
    const len = c.getLength();
    const rad = Math.min(radial, 6);
    const prop = Math.max(closed ? 20 : 6, Math.round(len * (closed ? 0.65 : 2.2)));
    const segments = steps && steps <= 48 ? steps : Math.min(48, prop);
    const geo = new THREE.TubeGeometry(c, segments, r, rad, closed);
    let audit = null;
    if (closed) {
      const pos = geo.getAttribute("position");
      let seam = 0;
      for (let j = 0; j <= rad; j++)
        seam = Math.max(
          seam,
          V()
            .fromBufferAttribute(pos, j)
            .distanceTo(V().fromBufferAttribute(pos, segments * (rad + 1) + j)),
        );
      audit = { closed: true, start: c.getPoint(0), end: c.getPoint(1), seamError: seam };
    }
    return { geo, audit };
  }
  pipe(pts, r, mat, parent = this.root, closed = false, steps = null, radial = 6) {
    const { geo, audit } = this.pipeGeometry(pts, r, closed, steps, radial);
    const a = this.mesh(geo, mat, [0, 0, 0], null, parent);
    a.userData.closedPath = closed;
    if (audit) a.userData.pathAudit = audit;
    return a;
  }
  quad(a, b, c, d, mat, parent = this.root) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return this.mesh(g, mat, [0, 0, 0], null, parent);
  }
  slab(points, y, h, mat, parent = this.root, bevel = 0) {
    const s = new THREE.Shape(points.map((a) => new THREE.Vector2(a[0], -a[1])));
    return this.mesh(
      new THREE.ExtrudeGeometry(s, {
        depth: h,
        bevelEnabled: bevel > 0,
        bevelSegments: 1,
        steps: 1,
        bevelSize: bevel,
        bevelThickness: bevel,
        curveSegments: 8,
      }),
      mat,
      [0, y, 0],
      [-Math.PI / 2, 0, 0],
      parent,
    );
  }
  footprint(w, d, cut = 0.12) {
    return [
      [-w * 0.5, -d * (0.5 - cut)],
      [-w * (0.5 - cut), -d * 0.5],
      [w * (0.5 - cut), -d * 0.5],
      [w * 0.5, -d * (0.5 - cut)],
      [w * 0.5, d * (0.5 - cut)],
      [w * (0.5 - cut), d * 0.5],
      [-w * (0.5 - cut), d * 0.5],
      [-w * 0.5, d * (0.5 - cut)],
    ];
  }
  label(text, w, h, x, y, z, mat, parent = this.root, rot = null) {
    return this.mesh(new THREE.PlaneGeometry(w, h), mat, [x, y, z], rot, parent);
  }
  frame(points, r, mat, parent = this.root, closed = false) {
    const a = closed ? [...points, points[0]] : points;
    for (let i = 1; i < a.length; i++) this.rod(a[i - 1], a[i], r, mat, parent, 6);
    return null;
  }
}
