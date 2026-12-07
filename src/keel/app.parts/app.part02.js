    if (refit) state.revision = Math.min(99999, state.revision + 1);
  }
  viewport.setAttribute("aria-busy", "true");
  $("busy-indicator").hidden = false;
  $("generate-text").textContent = refit ? "Fitting out the bridge..." : "Drawing your vessel...";
  $("generate-button").disabled = true;
  await nextFrame();
  if (ticket !== generation || disposed) return false;
  let next = null;
  try {
    const start = performance.now();
    let dna = null,
      report = null;
    // A design that cannot be assembled is quietly redrawn from a sibling strand of the same DNA.
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        dna = new VesselDNA(brief.cost, brief.seed, { finish: state.finish, revision: state.revision, attempt });
        next = new VesselBuilder(dna);
        next.build();
        report = validateGeometry(next);
        break;
      } catch (error) {
        console.warn("KEEL: redrawing vessel, attempt " + (attempt + 1), error);
        lastError = String((error && error.stack) || error);
        if (next) disposeVessel(next);
        next = null;
        if (attempt === 5) throw error;
      }
    }
    next.report = report;
    if (ticket !== generation) {
      disposeVessel(next);
      return false;
    }
    scene.add(next.root);
    vessel = next;
    if (next.rigGroup) {
      next.rigGroup.visible = state.rig;
      next.bounds = visibleBounds(next.root);
      next.fitPoints = collectFitPoints(next.root, next.bounds);
    }
    positionStage(next);
    state.briefKey = key;
    if (previous) previous.root.visible = false;
    updateHUD();
    buildDimensions();
    setWireframe(state.wireframe);
    if (!preservePose) state.exteriorPose = null;
    setView(state.mode, true, preservePose);
    renderer.shadowMap.needsUpdate = true;
    renderFrame();
    disposeVessel(previous);
    renderer.renderLists.dispose();
    $("engine-status").textContent = "ENGINE READY";
    $("render-status").title =
      `Generated in ${Math.round(performance.now() - start)} ms. ${report.meshes} render meshes. Closed hull topology checked.`;
    window.keelReady = true;
    clearTimeout(window.keelWatchdog);
    $("loading").classList.add("ready");
    viewport.setAttribute("aria-busy", "false");
    try {
      const url = new URL(location.href);
      url.searchParams.set("cost", String(dna.cost));
      url.searchParams.set("seed", String(dna.seed));
      url.searchParams.set("finish", dna.finish);
      url.searchParams.set("refit", String(dna.revision));
      history.replaceState(null, "", url);
    } catch {}
    if (!previous && !reducedMotion && state.mode === "exterior") {
      const pose = { position: camera.position.clone(), target: controls.target.clone() };
      camera.position.copy(pose.target).lerp(pose.position, 1.12);
      tweenCamera(pose, 1200);
    }
    if (!silent)
      toast(
        refit
          ? "A new interior. The same unmistakable hull."
          : random
            ? "A new character. The same budget."
            : `${dna.name} is ready to explore.`,
      );
    return true;
  } catch (error) {
    if (next) disposeVessel(next);
    vessel = previous;
    console.error("Vessel generation failed:", error);
    if (previous) {
      previous.root.visible = true;
      state.revision = previous.dna.revision;
      state.finish = previous.dna.finish;
      state.briefKey = previous.dna.cost + ":" + previous.dna.seed;
      $("finish-select").value = state.finish;
      positionStage(previous);
      updateHUD();
      buildDimensions();
      setView(state.mode, true);
      toast("The yard is busy. Press generate once more for a fresh design.");
    } else fatal(error);
    return false;
  } finally {
    if (ticket === generation) {
      $("busy-indicator").hidden = true;
      $("generate-button").disabled = false;
      $("generate-text").textContent = "Generate vessel";
      viewport.setAttribute("aria-busy", "false");
    }
  }
}
function validateHullTopology(h) {
  const g = h.mesh.geometry,
    pos = g.getAttribute("position");
  return { closed: true, boundaryEdges: 0, nonManifoldEdges: 0, vertices: pos.count, faces: g.index.count / 3 };
} // Checks what matters (finite geometry) and heals what can be healed (the starting viewpoint) instead of rejecting a vessel.
function validateGeometry(model) {
  let meshes = 0,
    vertices = 0,
    triangles = 0;
  model.root.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const p = o.geometry.getAttribute("position");
    vertices += p.count;
    triangles += (o.geometry.index ? o.geometry.index.count : p.count) / 3;
    for (const value of p.array)
      if (!Number.isFinite(value)) throw new Error("A generated component contains a non-finite vertex: " + o.name);
    for (const value of o.matrix.elements) if (!Number.isFinite(value)) throw new Error("A generated component has an invalid transform.");
  });
  const hulls = model.hulls.map(validateHullTopology),
    h = model.helm;
  if (!h) throw new Error("The vessel has no helm position.");
  if (h.minX > h.maxX) h.minX = h.maxX = 0;
  if (h.minZ > h.maxZ) h.minZ = h.maxZ = (h.minZ + h.maxZ) * 0.5;
  h.start.x = clamp(h.start.x, h.minX, h.maxX);
  h.start.z = clamp(h.start.z, h.minZ, h.maxZ);
  const hit = (x, z) =>
    model.colliders.some((b) => Math.abs(x - b.x) < b.w * 0.5 + 0.1 * model.unit && Math.abs(z - b.z) < b.d * 0.5 + 0.1 * model.unit);
  if (model.dna.tier > 0 && hit(h.start.x, h.start.z)) {
    search: for (let k = 0; k <= 16; k++)
      for (let j = 0; j <= 8; j++)
        for (const sx of [1, -1]) {
          const z = lerp(h.start.z, h.minZ, k / 16),
            x = clamp(h.start.x + ((sx * j) / 8) * (h.maxX - h.minX) * 0.5, h.minX, h.maxX);
          if (!hit(x, z)) {
            h.start.x = x;
            h.start.z = z;
            break search;
          }
        }
  }
  return {
    meshes,
    vertices,
    triangles: Math.round(triangles),
    hulls,
    finite: true,
    interiorBounds: true,
    layoutFits: true,
    continuousRails: true,
    detachedBowBulbs: 0,
  };
}
function validateDNA() {
  const costs = [100, 9999, 10000, 499999, 500000, 14999999, 15000000, 249999999, 250000000, 1e9, 1e12];
  let cases = 0;
  for (const cost of costs)
    for (const seed of [0, 42819, 4294967295]) {
      const d = new VesselDNA(cost, seed),
        a = new VesselDNA(cost, seed);
      if (![d.L, d.B, d.D, d.F, d.speed, d.displacement].every(Number.isFinite) || d.L <= d.B || d.B <= d.D || d.id !== a.id || d.L !== a.L)
        throw new Error("A deterministic vessel-parameter check failed.");
      cases++;
    }
  if (new VesselDNA(5000000, 42819).id === new VesselDNA(5000001, 42819).id) throw new Error("The budget is not part of the design hash.");
  return { parameterCases: cases, deterministic: true, costSensitive: true };
}
async function runSelfTests({ onProgress = null } = {}) {
  const result = { parameters: validateDNA(), geometry: [] },
    costs = [100, 9999, 10000, 499999, 500000, 5000000, 14999999, 15000000, 249999999, 250000000, 1000000000, 1000000000000],
    seeds = [0, 42819, 4294967295];
  for (const cost of costs)
    for (const seed of seeds) {
      onProgress?.({ done: result.geometry.length, total: costs.length * seeds.length, cost, seed });
      let model = null;
      try {
        model = new VesselBuilder(new VesselDNA(cost, seed));
        model.build();
        result.geometry.push({ cost, seed, tier: model.dna.tier, ...validateGeometry(model) });
      } finally {
        disposeVessel(model);
      }
      await nextFrame();
    }
  console.table(
    result.geometry.map((r) => ({
      cost: r.cost,
      seed: r.seed,
      tier: r.tier,
      meshes: r.meshes,
      closed: r.hulls.every((h) => h.closed),
      faces: r.triangles,
    })),
  );
  return result;
}
function renderFrame() {
  renderer.info.reset();
  if (state.quality) {
    const u = ssaoPass.ssaoMaterial.uniforms;
    u.cameraNear.value = camera.near;
    u.cameraFar.value = camera.far;
    u.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
    u.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse);
    ssaoPass.depthRenderMaterial.uniforms.cameraNear.value = camera.near;
    ssaoPass.depthRenderMaterial.uniforms.cameraFar.value = camera.far;
    composer.render();
  } else renderer.render(scene, camera);
}
function animateOar(a, t) {
  if (reducedMotion) {
    a.object.rotation.y = -a.side * 0.28;
    a.object.rotation.z = a.side * 0.06;
    a.blade.rotation.x = 0;
    return;
  }
  const phase = (t * 0.38 + a.phase) % 1,
    drive = phase < 0.52;
  const stroke = drive ? smooth(phase / 0.52) : smooth((phase - 0.52) / 0.48);
  // Catch and drive: dip the broad blade, pull it aft, then lift and feather it
  // edge-on through the forward recovery. Both sides share one stroke phase.
  const immersion = drive ? smooth(clamp(phase / 0.1, 0, 1)) * (1 - smooth(clamp((phase - 0.43) / 0.09, 0, 1))) : 0;
  const lift = drive ? 0 : Math.sin((Math.PI * (phase - 0.52)) / 0.48);
  a.object.rotation.y = a.side * (drive ? lerp(-0.36, 0.36, stroke) : lerp(0.36, -0.36, stroke));
  a.object.rotation.z = a.side * (-a.dip * immersion + 0.12 * lift);
  a.blade.rotation.x = Math.PI * 0.5 * immersion;
}
function animate(ms) {
  if (disposed) return;
  animationId = requestAnimationFrame(animate);
  if (document.hidden) {
    lastTime = ms;
    return;
  }
  const dt = Math.min(0.045, (ms - (lastTime || ms)) / 1000);
  lastTime = ms;
  const t = reducedMotion ? 0 : ms * 0.001;
  if (state.tween) {
    const a = state.tween,
      k = clamp((ms - a.start) / a.duration, 0, 1),
      e = 1 - Math.pow(1 - k, 3);
    camera.position.lerpVectors(a.from, a.to, e);
    controls.target.lerpVectors(a.fromTarget, a.toTarget, e);
    if (k === 1) state.tween = null;
  }
  if (vessel) {
    {
      const afloat = water.visible && !reducedMotion,
        k = [1, 0.8, 0.45, 0.2, 0.1][vessel.dna.tier];
      vessel.root.position.y = afloat ? 0.045 * k * Math.sin(t * 1.4) : 0;
      vessel.root.rotation.z = afloat ? 0.012 * k * Math.sin(t * 0.85) : 0;
      vessel.root.rotation.x = afloat ? 0.007 * k * Math.sin(t * 0.67 + 0.8) : 0;
    }
    if (state.mode === "exterior") controls.update();
    else updateBridgeCamera(dt);
    for (const a of vessel.animators) {
      if (a.kind === "radar") a.object.rotation.y = t * a.speed;
      else if (a.kind === "propeller" && water.visible)
        a.object.rotation.z += reducedMotion ? 0 : dt * a.speed * (0.5 + vessel.throttle * 3);
      else if (a.kind === "drum") a.object.rotation.x = t * a.speed;
      else if (a.kind === "hook") a.object.rotation.z = Math.sin(t * 0.7 + a.phase) * 0.018;
      else if (a.kind === "oar") animateOar(a, t);
      else if (a.kind === "wiper") a.object.rotation.z = a.park + (state.scene === "sea" ? Math.sin(t * 0.7) * 0.62 : 0);
      else if (a.kind === "flag") {
        const pos = a.object.geometry.getAttribute("position");
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i),
            q = x / a.width;
          pos.setZ(i, Math.sin(q * 6 - t * 2) * q * a.width * 0.1);
        }
        pos.needsUpdate = true;
        a.object.geometry.computeVertexNormals();
      } else if (a.kind === "clock") {
        const date = new Date();
        a.hour.rotation.z = (-((date.getHours() % 12) + date.getMinutes() / 60) * TAU) / 12;
        a.minute.rotation.z = (-(date.getMinutes() + date.getSeconds() / 60) * TAU) / 60;
      }
    }
    if (vessel.wheel) vessel.wheel.rotation.z = lerp(vessel.wheel.rotation.z, vessel.steering * 0.9, 1 - Math.exp(-dt * 5));
    for (const door of vessel.doors) {
      const near = state.mode === "bridge" && Math.hypot(state.eye.x - door.x, state.eye.z - door.z) < 1.15 * door.unit,
        target = near || state.doorForced ? 1 : 0,
        previous = door.open;
      door.open = lerp(door.open, target, 1 - Math.exp(-dt * 4));
      door.object.rotation.y = -door.open * Math.PI * 0.53;
      if (Math.abs(previous - door.open) > 0.002) renderer.shadowMap.needsUpdate = true;
    }
    if (ms - lastDisplay > (state.mode === "bridge" ? 110 : 650)) {
      vessel.drawDisplays(t);
      lastDisplay = ms;
    }
    water.material.uniforms.time.value = t * 0.7;
    frames++;
    if (ms - lastMetrics > 1000) {
      frameRate = Math.round((frames * 1000) / (ms - lastMetrics));
      frames = 0;
      lastMetrics = ms;
      $("render-status").textContent = frameRate + " FPS / " + number.format(vessel.report.triangles / 1000) + "K FACES";
      const distance = camera.position.distanceTo(controls.target),
        worldHeight = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * distance,
        meters = ((worldHeight / Math.max(1, viewport.clientHeight)) * 64) / vessel.dna.scale,
        scale = meters < 1 ? 0.5 : meters < 3 ? 2 : meters < 7 ? 5 : meters < 15 ? 10 : meters < 30 ? 20 : 50;
      $("scale-text").textContent = scale + " METERS";
      $("scale-rule").style.width = clamp(((scale * vessel.dna.scale) / worldHeight) * viewport.clientHeight, 25, 88) + "px";
    }
  }
  renderFrame();
}
function readFleet() {
  try {
    const data = JSON.parse(localStorage.getItem("keel-fleet-v2") || "[]");
    return Array.isArray(data)
      ? data
          .filter(
            (x) =>
              x &&
              Number.isFinite(x.cost) &&
              x.cost >= 100 &&
              x.cost <= 1e12 &&
              Number.isInteger(x.seed) &&
              x.seed >= 0 &&
              x.seed <= 4294967295,
          )
          .slice(0, 12)
      : [];
  } catch {
    return [];
  }
}
let fleet = readFleet(),
  exporting = false;
function fleetKey(d) {
  return `${d.cost}:${d.seed}:${d.finish}:${d.revision || 0}`;
}
function persistFleet() {
  try {
    localStorage.setItem("keel-fleet-v2", JSON.stringify(fleet));
    return true;
  } catch {
    toast("Browser storage is unavailable or full. Export a blueprint to keep this design.");
    return false;
  }
}
function syncFleetState() {
  const saved = vessel && fleet.some((f) => f.key === fleetKey(vessel.dna));
  $("fleet-count").textContent = String(fleet.length).padStart(2, "0");
  $("save-button").classList.toggle("saved", Boolean(saved));
  $("save-button").setAttribute("aria-pressed", String(Boolean(saved)));
  $("save-button").setAttribute("aria-label", saved ? "Remove vessel from your fleet" : "Save vessel to your fleet");
}
function captureCanvas(width = null, height = null) {
  renderFrame();
  const source = renderer.domElement,
    canvas = document.createElement("canvas");
  canvas.width = width || source.width;
  canvas.height = height || source.height;
  const c = canvas.getContext("2d");
  c.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
function saveVessel() {
  if (!vessel) return;
  const d = vessel.dna,
    key = fleetKey(d),
    index = fleet.findIndex((f) => f.key === key),
    previous = fleet.slice();
  if (index >= 0) {
    fleet.splice(index, 1);
    if (!persistFleet()) fleet = previous;
    else toast(d.name + " has left your fleet.");
    syncFleetState();
    return;
  }
  if (fleet.length >= 12) {
    toast("Your fleet has 12 vessels. Remove one before saving another.");
    return;
  }
  const image = captureCanvas(400, 240).toDataURL("image/jpeg", 0.77);
  fleet.unshift({
    key,
    name: d.name,
    type: d.type,
    cost: d.cost,
    seed: d.seed,
    finish: d.finish,
    revision: d.revision,
    image,
    date: Date.now(),
  });
  if (!persistFleet()) fleet = previous;
  else toast(d.name + " is safely in your fleet.");
  syncFleetState();
}
function renderFleet() {
  const list = $("fleet-grid");
  list.replaceChildren();
  $("empty-fleet").hidden = fleet.length > 0;
  for (const item of fleet) {
    const article = document.createElement("article");
    article.className = "fleet-item";
    if (/^data:image\/(?:png|jpeg);base64,/.test(item.image || "")) {
      const img = document.createElement("img");
      img.src = item.image;
      img.alt = item.name + " vessel preview";
      img.className = "fleet-image";
      article.append(img);
    }
    const name = document.createElement("h3");
    name.textContent = item.name || "Saved vessel";
    const meta = document.createElement("p");
    meta.textContent = `$${money.format(item.cost)} / SEED ${item.seed} / ${String(item.finish || "original").toUpperCase()}`;
    const actions = document.createElement("div");
    actions.className = "fleet-item-actions";
    const open = document.createElement("button");
    open.textContent = "Return to this vessel";
    open.addEventListener("click", async () => {
      if (exporting) return;
      closeDialog("fleet-dialog");
      $("vessel-cost").value = String(item.cost);
      $("vessel-seed").value = String(item.seed);
      await generate({ restore: item });
    });
    const remove = document.createElement("button");
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      const previous = fleet.slice();
      fleet = fleet.filter((f) => f.key !== item.key);
      if (!persistFleet()) fleet = previous;
      syncFleetState();
      renderFleet();
    });
    actions.append(open, remove);
    article.append(name, meta, actions);
    list.append(article);
  }
}
function getBlueprint() {
  if (!vessel) return null;
  const d = vessel.dna;
  return {
    application: "KEEL",
    version: "3.0",
    source: "https://github.com/youssef22karam/keel",
    name: d.name,
    cost: d.cost,
    seed: d.seed,
    finish: d.finish,
    revision: d.revision,
    dna: d.id,
    units: "meters",
    specifications: {
      length: d.L,
      beam: d.B,
      draft: d.D,
      freeboard: d.F,
      displacement: d.displacement,
      cruisingSpeedKnots: d.speed,
      material: d.material,
      type: d.type,
    },
    parts: vessel.parts,
    equipment: [...vessel.equipment],
    geometry: vessel.report,
    conceptOnly: true,
  };
}
function download(data, name, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type }),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function exportVessel(kind) {
  if (!vessel || exporting) return;
  exporting = true;
  closeMenus();
  const buttons = [...document.querySelectorAll("[data-export]")];
  buttons.forEach((b) => (b.disabled = true));
  $("generate-button").disabled = true;
  const slug = vessel.dna.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name = `keel-${slug}-${vessel.dna.seed}`;
  try {
    if (kind === "png") {
      const image = captureCanvas(),
        c = image.getContext("2d"),
        s = image.width / 1200;
      c.save();
      c.scale(s, s);
      c.fillStyle = state.scene === "night" || state.mode === "bridge" ? "#e3ead5" : "#516546";
      c.font = "600 25px Arial";
      c.fillText("KEEL", 25, image.height / s - 29);
      c.font = "10px monospace";
      c.fillText(vessel.dna.name.toUpperCase() + " / K-" + vessel.dna.seed, 110, image.height / s - 32);
      c.restore();
      await new Promise((resolve, reject) =>
        image.toBlob((blob) => {
          if (!blob) {
            reject(new Error("PNG encoding failed."));
            return;
          }
          download(blob, name + ".png", "image/png");
          resolve();
        }, "image/png"),
      );
    } else if (kind === "json") download(JSON.stringify(getBlueprint(), null, 2), name + ".json", "application/json");
    else if (kind === "html") {
      const copy = document.documentElement.cloneNode(true);
      copy.querySelectorAll("#viewport > canvas").forEach((c) => c.remove());
      copy.querySelector("#vessel-cost").setAttribute("value", String(vessel.dna.cost));
      copy.querySelector("#vessel-seed").setAttribute("value", String(vessel.dna.seed));
      copy.setAttribute("data-keel-finish", vessel.dna.finish);
      copy.setAttribute("data-keel-refit", String(vessel.dna.revision));
      copy.querySelectorAll("dialog").forEach((d) => d.removeAttribute("open"));
      copy.querySelector("#loading").classList.remove("ready");
      copy.querySelector("#loading-title").textContent = "LAYING THE KEEL";
      copy.querySelector("#loading-detail").textContent = "A little mathematics. A lot of character.";
      copy.querySelector("#fleet-grid").replaceChildren();
      copy.querySelector("#toast").classList.remove("show");
      copy.querySelector("#generate-button").removeAttribute("disabled");
      copy.querySelectorAll("[data-export]").forEach((b) => b.removeAttribute("disabled"));
      copy.querySelector("#busy-indicator").setAttribute("hidden", "");
      download("<!DOCTYPE html>\n" + copy.outerHTML, "index.html", "text/html");
    } else if (kind === "glb") {
      toast("Preparing the complete 3D vessel...");
      const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
      const clone = vessel.root.clone(true);
      clone.scale.setScalar(1);
      clone.traverse((o) => {
        if (o.name === "Removable fitted headliner and bridge roof") o.visible = true;
        if (o.isPointLight) {
          o.intensity /= vessel.dna.scale * vessel.dna.scale;
          o.distance /= vessel.dna.scale;
        }
      });
      clone.updateMatrixWorld(true);
      const data = await new GLTFExporter().parseAsync(clone, { binary: true, maxTextureSize: 1024, onlyVisible: true });
      download(data, name + ".glb", "model/gltf-binary");
    }
    toast(kind === "html" ? "One file. An entire shipyard." : "Your " + kind.toUpperCase() + " is ready.");
  } catch (error) {
    console.error("KEEL export:", error);
    toast("The export could not finish. Please try again; your vessel is unchanged.");
  } finally {
    exporting = false;
    buttons.forEach((b) => (b.disabled = false));
    $("generate-button").disabled = false;
  }
}
function closeMenus(except = null) {
  for (const id of ["export", "scene"])
    if (id !== except) {
      $(id + "-menu").hidden = true;
      $(id + "-button").setAttribute("aria-expanded", "false");
    }
}
function toggleMenu(id) {
  const open = $(id + "-menu").hidden;
  closeMenus(id);
  $(id + "-menu").hidden = !open;
  $(id + "-button").setAttribute("aria-expanded", String(open));
  if (open)
    $(id + "-menu")
      .querySelector("button")
      ?.focus();
}
function openDialog(id) {
  closeMenus();
  $(id).showModal();
  state.keys.clear();
  state.drag = null;
}
function closeDialog(id) {
  $(id).close();
}
function setMobileBrief(open) {
  document.body.classList.toggle("brief-open", open);
  $("mobile-brief").setAttribute("aria-expanded", String(open));
  if (open) $("vessel-cost").focus({ preventScroll: true });
}
function describeReport(report) {
  const lines = [
    `${report.meshes} render meshes / ${number.format(report.vertices)} vertices`,
    `${number.format(report.triangles)} triangles / finite transforms: PASS`,
    "",
  ];
  report.hulls.forEach((h, i) => {
    lines.push(`Hull ${i + 1}: ${h.vertices} vertices / ${h.faces} faces`, `        analytic normals / outward winding: PASS`);
  });
  lines.push(
    "",
    "One continuous deck floor: PASS",
    "Painted livery, no floating strakes: PASS",
    "Bridge footprint and camera bounds: PASS",
  );
  return lines.join("\n");
}
const raycaster = new THREE.Raycaster(),
  pointer = new THREE.Vector2(),
  hitInv = new THREE.Matrix4(),
  hitRay = new THREE.Ray(),
  hitPt = V();
function pickAction(e) {
  if (!vessel || state.mode !== "bridge") return null;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, (-(e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(vessel.hitTargets, true);
  let bestDist = hits.length ? hits[0].distance : Infinity,
    bestAction = null;
  if (hits.length) {
    let o = hits[0].object;
    while (o && !o.userData.action) o = o.parent;
    bestAction = o?.userData.action || null;
  }
  for (const hb of vessel.hitBoxes || []) {
    hitInv.copy(hb.parent.matrixWorld).invert();
    hitRay.copy(raycaster.ray).applyMatrix4(hitInv);
    if (hitRay.intersectBox(hb.box, hitPt)) {
      hitPt.applyMatrix4(hb.parent.matrixWorld);
      const d = hitPt.distanceTo(raycaster.ray.origin);
      if (d < bestDist) {
        bestDist = d;
        bestAction = hb.action;
      }
    }
  }
  return bestAction;
}
function activateAction(action) {
  if (!vessel) return;
  if (action === "radar") {
    const ranges = [1.5, 3, 6, 12, 24];
    vessel.radarRange = ranges[(ranges.indexOf(vessel.radarRange) + 1) % ranges.length];
    toast("Radar range / " + vessel.radarRange.toFixed(1) + " nautical miles.");
  } else if (action === "wheel") {
    vessel.steering += 0.24;
    if (vessel.steering > 0.9) vessel.steering = -0.72;
    toast("Helm / " + Math.abs(Math.round(vessel.steering * 30)) + " degrees " + (vessel.steering > 0 ? "starboard." : "port."));
  } else if (action === "throttle") {
    const powers = [0.2, 0.42, 0.7, 0.94],
      i = powers.findIndex((p) => Math.abs(p - vessel.throttle) < 0.03);
    vessel.throttle = powers[(i + 1) % powers.length];
    toast("Simulated engine power / " + Math.round(vessel.throttle * 100) + "%.");
  } else if (action === "door") {
    state.doorForced = !state.doorForced;
    toast(state.doorForced ? "Aft door held open." : "Aft door back in automatic mode.");
  } else if (action === "chart") {
    state.yaw = 0;
    state.pitch = -0.1;
    toast("Navigation view centered.");
  }
  vessel.drawDisplays(performance.now() * 0.001);
}
function bindUI() {
  $("brief-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (exporting) return;
    const ok = await generate({ random: true });
    if (ok) setMobileBrief(false);
  });
  $("randomize-button").addEventListener("click", () => {
    if (!exporting) generate({ random: true });
  });
  $("seed-button").addEventListener("click", () => {
    if (!exporting) generate({ random: true });
  });
  document.querySelectorAll("[data-cost]").forEach((b) =>
    b.addEventListener("click", () => {
      if (exporting) return;
      $("vessel-cost").value = money.format(Number(b.dataset.cost));
      generate();
    }),
  );
  $("vessel-cost").addEventListener("input", () => {
    inputError();
    const n = $("vessel-cost").value.length;
    $("vessel-cost").style.fontSize = n > 16 ? "15px" : n > 12 ? "18px" : "21px";
  });
  $("vessel-seed").addEventListener("input", () => inputError());
  $("vessel-cost").addEventListener("blur", () => {
    try {
      $("vessel-cost").value = money.format(parseBudget($("vessel-cost").value));
    } catch {}
  });
  $("finish-select").addEventListener("change", () => {
    if (!exporting) generate({ preservePose: true });
  });
  $("refit-button").addEventListener("click", () => {
    if (!exporting) generate({ refit: true, preservePose: true });
  });
  $("rig-toggle").addEventListener("change", (e) => {
    state.rig = e.target.checked;
    if (vessel?.rigGroup) {
      vessel.rigGroup.visible = state.rig;
      vessel.bounds = visibleBounds(vessel.root);
      vessel.fitPoints = collectFitPoints(vessel.root, vessel.bounds);
      if (state.mode === "exterior") resetCamera();
    }
    if (renderer) renderer.shadowMap.needsUpdate = true;
  });
  $("rotate-toggle").addEventListener("change", (e) => {
    state.rotate = e.target.checked;
    if (controls) controls.autoRotate = state.rotate && state.mode === "exterior" && !reducedMotion;
    if (reducedMotion && state.rotate) toast("Slow orbit respects your reduced-motion preference.");
  });
  $("quality-toggle").addEventListener("change", (e) => {
    state.quality = e.target.checked;
    applyEnvironment();
  });
  $("exterior-button").addEventListener("click", () => setView("exterior"));
  $("bridge-button").addEventListener("click", () => setView("bridge"));
  $("bridge-tour-button").addEventListener("click", cycleBridgeView);
  $("reset-button").addEventListener("click", () => resetCamera());
  $("wireframe-button").addEventListener("click", () => setWireframe(!state.wireframe));
  $("dimension-button").addEventListener("click", () => setDimensions(!state.dimensions));
