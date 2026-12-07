import { TAU, clamp, lerp } from "./util.js";
import { PAINT, paintX } from "./hull-sculptor.js";
// The whole livery is painted onto one canvas and wrapped around the hull, so stripes, boot-tops,
// lettering and weathering can never float off the plating or z-fight with it.
export function paintHull(M, d, h) {
  const { W, H, side: SW, transom: TW } = PAINT,
    cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const x = cv.getContext("2d", { willReadFrequently: true }),
    P = d.palette,
    lv = d.livery,
    r = d.stream("paintwork");
  const ky = H / (h.yMax - h.yMin),
    kx = (SW - 2 * PAINT.pad) / h.L,
    Y = (y) => (h.yMax - y) * ky,
    n = 56,
    wl = h.waterBand,
    F = h.F;
  const sheer = (t) => h.sheerAt(clamp(t, 0, 1)),
    top0 = (t) => sheer(t) + F;
  const band = (top, bot, color, t0 = 0, t1 = 1, alpha = 1) => {
    x.globalAlpha = alpha;
    x.fillStyle = color;
    const a = t0 <= 0 ? -0.012 : t0,
      b = t1 >= 1 ? 1.012 : t1;
    for (const s of [-1, 1]) {
      x.beginPath();
      for (let i = 0; i <= n; i++) {
        const t = lerp(a, b, i / n);
        x.lineTo(paintX(t, s), Y(top(clamp(t, 0, 1))));
      }
      for (let i = n; i >= 0; i--) {
        const t = lerp(a, b, i / n);
        x.lineTo(paintX(t, s), Y(bot(clamp(t, 0, 1))));
      }
      x.closePath();
      x.fill();
    }
    if (t0 <= 0) x.fillRect(W - TW, Y(top(0)), TW, Y(bot(0)) - Y(top(0)));
    x.globalAlpha = 1;
  };
  const poly = (pts, color) => {
    for (const s of [-1, 1]) {
      x.fillStyle = color;
      x.beginPath();
      for (const [t, y] of pts) x.lineTo(paintX(t, s), Y(y));
      x.closePath();
      x.fill();
    }
  };
  // Topsides.
  x.fillStyle = P.hull;
  x.fillRect(0, 0, W, H);
  switch (lv.scheme) {
    case "band":
      band(top0, (t) => sheer(t) - lv.bandW, lv.c2);
      break;
    case "belt":
      band(
        (t) => sheer(t) - lv.bandW * 0.45,
        (t) => sheer(t) - lv.bandW * 1.35,
        lv.c2,
      );
      break;
    case "split":
      band(
        () => wl + F * lv.split,
        () => 0,
        lv.c2,
      );
      break;
    case "wedge":
      poly(
        [
          [lv.wedgeT, top0(lv.wedgeT)],
          [1.012, top0(1)],
          [1.012, 0],
          [lv.wedgeT - lv.slant, 0],
        ],
        lv.c2,
      );
      break;
    case "sweep": {
      const c = (t) => lerp(wl + F * 0.14, sheer(t) - F * 0.08, Math.pow(t, lv.sweepPow)),
        wd = (t) => F * lv.sweepW * (0.35 + 0.65 * t);
      band(
        (t) => c(t) + wd(t),
        (t) => c(t) - wd(t),
        lv.c2,
      );
      break;
    }
    case "blocks":
      for (let k = 0; k < lv.blocks; k++) {
        const t0 = lv.blockT + k * lv.blockGap,
          t1 = t0 + lv.blockLen;
        poly(
          [
            [t0 + lv.slant, top0(t0)],
            [t1 + lv.slant, top0(t1)],
            [t1, 0],
            [t0, 0],
          ],
          k % 2 ? lv.stripeColor : lv.c2,
        );
      }
      break;
    default:
      break;
  }
  for (let i = 0; i < lv.stripes; i++) {
    const o = lv.stripeOff + i * lv.stripeGap;
    band(
      (t) => sheer(t) - o,
      (t) => sheer(t) - o - lv.stripeW,
      i === 1 ? lv.stripe2 : lv.stripeColor,
    );
  }
  // Antifouling and boot-top.
  x.fillStyle = P.bottom;
  x.fillRect(0, Y(0), W, H - Y(0));
  if (lv.boot) {
    x.fillStyle = lv.bootColor;
    x.fillRect(0, Y(wl), W, Y(0) - Y(wl));
  }
  // Planking seams for timber hulls, faint plate butts for steel.
  if (lv.planked) {
    x.lineWidth = 1.6;
    for (const s of [-1, 1])
      for (let k = 1; k < lv.planked; k++)
        for (const [dy, c] of [
          [0, "rgba(20,12,6,.34)"],
          [1.7, "rgba(255,240,215,.14)"],
        ]) {
          x.strokeStyle = c;
          x.beginPath();
          for (let i = 0; i <= n; i++) {
            const t = i / n;
            x.lineTo(paintX(t, s), Y(lerp(h.bottomAt(t), sheer(t), k / lv.planked)) + dy);
          }
          x.stroke();
        }
  }
  if (lv.plates) {
    x.fillStyle = "rgba(0,0,0,.075)";
    for (const s of [-1, 1]) for (let k = 1; k < lv.plates; k++) x.fillRect(paintX(k / lv.plates, s), 0, 1.2, H);
  }
  // Honest work: rust weeps under the guard, grime along the waterline.
  const streaks = Math.round(lv.wear * 26);
  for (let i = 0; i < streaks; i++) {
    const s = r.pick([-1, 1]),
      t = r.range(0.04, 0.96),
      X = paintX(t, s),
      y0 = Y(sheer(t) - h.guardH * r.range(0.9, 3)),
      len = Math.max(4, (Y(wl) - y0) * r.range(0.25, 0.95)),
      w = r.range(1.5, 5);
    const g = x.createLinearGradient(0, y0, 0, y0 + len),
      c = r.pick(["96,52,26", "60,44,30", "40,36,30"]);
    g.addColorStop(0, `rgba(${c},${0.1 + r.range(0.14, 0.36) * lv.wear})`);
    g.addColorStop(1, `rgba(${c},0)`);
    x.fillStyle = g;
    x.fillRect(X - w * 0.5, y0, w, len);
  }
  {
    const y0 = Y(wl + F * 0.24),
      y1 = Y(wl),
      g = x.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, "rgba(30,40,30,0)");
    g.addColorStop(1, `rgba(30,40,30,${0.07 + lv.wear * 0.2})`);
    x.fillStyle = g;
    x.fillRect(0, y0, W, y1 - y0);
  }
  // Freeing ports, portholes and hawse pipes are painted rather than modelled.
  if (lv.scuppers) {
    const t1 = (h.focsle || 0.82) - 0.04;
    x.fillStyle = "rgba(12,18,16,.84)";
    for (const s of [-1, 1])
      for (let k = 0; k < lv.scuppers; k++) {
        const t = lerp(0.1, t1, (k + 0.5) / lv.scuppers),
          w = Math.max(3, lv.scupperW * kx);
        x.fillRect(paintX(t, s) - w * 0.5, Y(h.mainDeckY + lv.scupperH * 1.3), w, Math.max(2, lv.scupperH * ky));
      }
  }
  if (lv.ports && h.focsle) {
    const rr = lv.portR;
    for (const s of [-1, 1])
      for (let k = 0; k < lv.ports; k++) {
        const t = lerp(h.focsle + 0.03, 0.92, (k + 0.5) / lv.ports),
          y = clamp((h.mainDeckY + h.foreDeckY) * 0.5 + rr, wl + rr * 2, sheer(t) - rr * 2.5);
        x.fillStyle = "#16242a";
        x.beginPath();
        x.ellipse(paintX(t, s), Y(y), Math.max(1.5, rr * kx), rr * ky, 0, 0, TAU);
        x.fill();
        x.lineWidth = Math.max(1, rr * ky * 0.22);
        x.strokeStyle = "rgba(235,230,210,.8)";
        x.stroke();
      }
  }
  if (lv.hawse)
    for (const s of [-1, 1]) {
      const t = 0.9,
        y = sheer(t) - (sheer(t) - wl) * 0.3,
        rr = lv.hawse;
      x.fillStyle = "#10181a";
      x.beginPath();
      x.ellipse(paintX(t, s), Y(y), Math.max(2, rr * kx * 1.3), rr * ky, 0, 0, TAU);
      x.fill();
      x.lineWidth = Math.max(1, rr * ky * 0.25);
      x.strokeStyle = "rgba(20,24,22,.55)";
      x.stroke();
    }
  // Lettering picks light or dark ink from whatever colour ended up behind it.
  const lumAt = (X, Yp) => {
    const q = x.getImageData(clamp(X | 0, 0, W - 1), clamp(Yp | 0, 0, H - 1), 1, 1).data;
    return (q[0] * 0.3 + q[1] * 0.59 + q[2] * 0.11) / 255;
  };
  const text = (str, X, Yc, hm, k, weight = 700, maxW = 1e9) => {
    if (!str) return;
    let fs = Math.max(6, hm * ky);
    const font = () => `${weight} ${fs}px "DM Sans",Arial,sans-serif`;
    x.save();
    x.translate(X, Yc);
    x.scale(k / ky, 1);
    x.font = font();
    const wdt = x.measureText(str).width * (k / ky);
    if (wdt > maxW) {
      fs *= maxW / wdt;
      x.font = font();
    }
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = lumAt(X, Yc) < 0.56 ? "#f4f1e4" : "#1b2420";
    x.fillText(str, 0, 0);
    x.restore();
  };
  const topH = (t) => sheer(t) - wl;
  for (const s of [-1, 1]) {
    if (lv.reg) text(lv.reg, paintX(lv.regT, s), Y(wl + topH(lv.regT) * 0.55), topH(lv.regT) * lv.regH, kx, 700, SW * 0.11);
    if (lv.nameSide)
      text(
        d.name.toUpperCase(),
        paintX(lv.nameT, s),
        Y(wl + topH(lv.nameT) * lv.nameY),
        Math.min(topH(lv.nameT) * 0.19, h.L * 0.02),
        kx,
        600,
        lv.reg ? SW * 0.2 : SW * 0.3,
      );
  }
  if (h.hasTransom) {
    const kT = (TW - 2 * PAINT.pad) / (2 * h.transomHalf),
      top = topH(0),
      X = W - TW * 0.5;
    text(d.name.toUpperCase(), X, Y(wl + top * 0.64), top * 0.2, kT, 700, TW * 0.78);
    text(lv.port, X, Y(wl + top * 0.38), top * 0.11, kT, 500, TW * 0.6);
  }
  if (lv.draft)
    for (const s of [-1, 1])
      for (const t of [0.035, 0.93]) {
        x.fillStyle = "rgba(240,238,225,.85)";
        for (let i = 1; i <= 6; i++) {
          const y = -h.D + (i * (h.D + wl * 2)) / 6;
          if (y > h.bottomAt(t) + 0.05) x.fillRect(paintX(t, s) - 2, Y(y), 4, 1.5);
        }
      }
  {
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "rgba(255,255,255,.05)");
    g.addColorStop(1, "rgba(0,0,0,.10)");
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  }
  const tex = M.texture(cv);
  tex.anisotropy = 8;
  return tex;
}
// A small tiling deck surface: laid teak, non-slip paint or scuffed steel. Tinted by the deck material colour.
export function paintDeck(M, d) {
  const S = 256,
    [cv, x] = M.canvas(S, S),
    r = d.stream("deck-surface"),
    kind = d.deckKind;
  if (kind === "teak") {
    x.fillStyle = "#e9e2d2";
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < 8; i++) {
      x.fillStyle = `rgba(${r.pick(["120,90,50", "60,40,20", "255,250,235"])},${r.range(0.03, 0.12)})`;
      x.fillRect(i * 32, 0, 32, S);
      x.fillStyle = "rgba(38,28,18,.62)";
      x.fillRect(i * 32, 0, 2, S);
      const j = r.range(0, S);
      x.fillRect(i * 32, j, 32, 1.5);
      for (let k = 0; k < 5; k++) {
        x.strokeStyle = `rgba(80,56,30,${r.range(0.04, 0.12)})`;
        x.beginPath();
        const a = i * 32 + r.range(4, 28);
        x.moveTo(a, 0);
        x.bezierCurveTo(a + 3, 80, a - 3, 170, a + 1, S);
        x.stroke();
      }
    }
  } else {
    x.fillStyle = kind === "steel" ? "#e6e5df" : "#f1f0ea";
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < 1500; i++) {
      x.fillStyle = r.next() > 0.5 ? "rgba(0,0,0,.07)" : "rgba(255,255,255,.12)";
      x.fillRect(r.range(0, S), r.range(0, S), 1.3, 1.3);
    }
    if (kind === "steel") {
      x.fillStyle = "rgba(0,0,0,.09)";
      x.fillRect(0, 0, S, 1.5);
      x.fillRect(0, 0, 1.5, S);
      for (let i = 0; i < 9; i++) {
        x.strokeStyle = `rgba(70,50,36,${r.range(0.04, 0.12)})`;
        x.lineWidth = r.range(1, 4);
        x.beginPath();
        const a = r.range(0, S),
          b = r.range(0, S);
        x.moveTo(a, b);
        x.lineTo(a + r.range(-50, 50), b + r.range(-50, 50));
        x.stroke();
      }
    }
  }
  const tex = M.texture(cv, [1, 1]);
  tex.anisotropy = 4;
  return tex;
}
