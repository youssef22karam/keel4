  $("roof-button").addEventListener("click", () => setRoof(!state.roof));
  $("cabin-light-button").addEventListener("click", () => {
    state.lights = !state.lights;
    $("cabin-light-button").setAttribute("aria-pressed", String(state.lights));
    applyEnvironment();
  });
  $("fullscreen-button").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (viewport.requestFullscreen) await viewport.requestFullscreen();
      else toast("Fullscreen is not available in this browser.");
    } catch {
      toast("Fullscreen is blocked by this browser.");
    }
  });
  $("scene-button").addEventListener("click", () => toggleMenu("scene"));
  $("export-button").addEventListener("click", () => toggleMenu("export"));
  document.querySelectorAll("[data-scene]").forEach((b) =>
    b.addEventListener("click", () => {
      state.scene = b.dataset.scene;
      closeMenus();
      applyEnvironment();
    }),
  );
  document.querySelectorAll("[data-export]").forEach((b) => b.addEventListener("click", () => exportVessel(b.dataset.export)));
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".export-wrap") && !e.target.closest(".scene-wrap")) closeMenus();
  });
  $("help-button").addEventListener("click", () => openDialog("help-dialog"));
  $("fleet-button").addEventListener("click", () => {
    renderFleet();
    openDialog("fleet-dialog");
  });
  $("studio-tab").addEventListener("click", () => {
    $("fleet-dialog").close();
    setMobileBrief(false);
  });
  $("save-button").addEventListener("click", saveVessel);
  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
  document.querySelectorAll("dialog").forEach((d) => {
    d.addEventListener("click", (e) => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    });
    d.addEventListener("close", () => state.keys.clear());
  });
  $("mobile-brief").addEventListener("click", () => setMobileBrief(!document.body.classList.contains("brief-open")));
  $("mobile-scrim").addEventListener("click", () => setMobileBrief(false));
  $("validate-button").addEventListener("click", () => {
    if (!vessel) return;
    try {
      $("validation-output").textContent = describeReport(validateGeometry(vessel));
    } catch (e) {
      $("validation-output").textContent = "CHECK FAILED\n" + e.message;
    }
    openDialog("validation-dialog");
  });
  $("run-tests-button").addEventListener("click", async () => {
    const b = $("run-tests-button");
    b.disabled = true;
    $("validation-output").textContent = "Checking deterministic DNA and building every price-tier boundary...";
    try {
      const result = await runSelfTests({
        onProgress: (p) =>
          ($("validation-output").textContent =
            `BUILD ${p.done + 1} / ${p.total}\n$${money.format(p.cost)} / SEED ${p.seed}\n\nChecking hull topology, tube seams, and the furnished bridge...`),
      });
      $("validation-output").textContent =
        `${result.parameters.parameterCases} deterministic DNA cases: PASS\n${result.geometry.length} complete cross-tier builds: PASS\n\n` +
        result.geometry.map((x) => "$" + money.format(x.cost) + " / seed " + x.seed + " / closed: PASS").join("\n") +
        "\n\n" +
        describeReport(validateGeometry(vessel));
    } catch (e) {
      console.error("KEEL self-test:", e);
      $("validation-output").textContent = "CHECK FAILED\n" + e.message;
    } finally {
      b.disabled = false;
    }
  });
  let press = null;
  renderer.domElement.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    press = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: 0 };
    if (state.mode === "bridge") {
      state.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      renderer.domElement.setPointerCapture(e.pointerId);
      $("model-annotation").classList.remove("show");
    }
  });
  renderer.domElement.addEventListener("pointermove", (e) => {
    if (press && e.pointerId === press.id) press.moved = Math.max(press.moved, Math.hypot(e.clientX - press.x, e.clientY - press.y));
    if (state.drag && e.pointerId === state.drag.id && state.mode === "bridge") {
      const dx = e.clientX - state.drag.x,
        dy = e.clientY - state.drag.y;
      state.yaw -= dx * 0.0038;
      state.pitch = clamp(state.pitch - dy * 0.0035, -1.18, 1.05);
      state.drag.x = e.clientX;
      state.drag.y = e.clientY;
      return;
    }
    const action = pickAction(e),
      annotation = $("model-annotation");
    renderer.domElement.style.cursor = action ? "pointer" : "grab";
    if (action) {
      const labels = {
          radar: "Radar / click to change range",
          wheel: "Helm / click to steer",
          throttle: "Twin engines / adjust simulated power",
          chart: "Chartplotter / center your view",
          door: "Aft door / hold open",
        },
        rect = viewport.getBoundingClientRect();
      annotation.textContent = labels[action] || "";
      annotation.style.left = clamp(e.clientX - rect.left, 110, rect.width - 110) + "px";
      annotation.style.top = Math.max(150, e.clientY - rect.top - 31) + "px";
      annotation.classList.add("show");
    } else annotation.classList.remove("show");
  });
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (press && e.pointerId === press.id && press.moved < 6) activateAction(pickAction(e));
    press = null;
    state.drag = null;
    if (renderer.domElement.hasPointerCapture(e.pointerId)) renderer.domElement.releasePointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener("pointercancel", () => {
    press = null;
    state.drag = null;
  });
  renderer.domElement.addEventListener("pointerleave", () => {
    $("model-annotation").classList.remove("show");
  });
  renderer.domElement.addEventListener(
    "wheel",
    (e) => {
      if (state.mode !== "bridge") return;
      e.preventDefault();
      camera.fov = clamp(camera.fov + e.deltaY * 0.016, 49, 82);
      camera.updateProjectionMatrix();
    },
    { passive: false },
  );
  document.querySelectorAll("[data-walk]").forEach((b) => {
    b.style.touchAction = "none";
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      state.keys.add(b.dataset.walk);
      b.setPointerCapture(e.pointerId);
    });
    const release = () => state.keys.delete(b.dataset.walk);
    b.addEventListener("pointerup", release);
    b.addEventListener("pointercancel", release);
    b.addEventListener("lostpointercapture", release);
  });
  window.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (
      ["INPUT", "SELECT", "TEXTAREA"].includes(tag) ||
      document.activeElement?.isContentEditable ||
      document.querySelector("dialog[open]")
    )
      return;
    const k = e.key.toLowerCase();
    if (state.mode === "bridge" && ["w", "a", "s", "d", "shift", "arrowleft", "arrowright", "arrowup", "arrowdown"].includes(k)) {
      state.keys.add(k);
      e.preventDefault();
      return;
    }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === "b") {
      e.preventDefault();
      setView(state.mode === "bridge" ? "exterior" : "bridge");
    } else if (k === "r") resetCamera();
    else if (k === "v") cycleBridgeView();
    else if (k === "n" && !exporting) generate({ random: true });
    else if (k === "d") setDimensions(!state.dimensions);
    else if (k === "w") setWireframe(!state.wireframe);
    else if (k === "o") setRoof(!state.roof);
    else if (k === "l") {
      state.lights = !state.lights;
      $("cabin-light-button").setAttribute("aria-pressed", String(state.lights));
      applyEnvironment();
    } else if (k === "e") activateAction("door");
    else if (k === "escape") {
      setMobileBrief(false);
      closeMenus();
    }
  });
  window.addEventListener("keyup", (e) => state.keys.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => {
    state.keys.clear();
    state.drag = null;
    press = null;
  });
  document.addEventListener("visibilitychange", () => {
    state.keys.clear();
    lastTime = 0;
  });
  viewport.addEventListener("dragover", (e) => {
    if (e.dataTransfer.types.includes("Files")) e.preventDefault();
  });
  viewport.addEventListener("drop", async (e) => {
    e.preventDefault();
    if (exporting) return;
    const file = e.dataTransfer.files[0];
    if (!file || !file.name.toLowerCase().endsWith(".json")) {
      toast("Drop a KEEL .json blueprint to restore a vessel.");
      return;
    }
    if (file.size > 2000000) {
      toast("That blueprint is too large.");
      return;
    }
    try {
      const data = JSON.parse(await file.text());
      if (data.application !== "KEEL") throw new Error("Not a KEEL blueprint.");
      const cost = parseBudget(data.cost),
        seed = Number(data.seed);
      if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new Error("Invalid seed.");
      $("vessel-cost").value = String(cost);
      $("vessel-seed").value = String(seed);
      await generate({ restore: data });
    } catch {
      toast("That file is not a valid KEEL design blueprint.");
    }
  });
}
function cleanup() {
  if (disposed) return;
  disposed = true;
  cancelAnimationFrame(animationId);
  clearTimeout(toastTimer);
  clearTimeout(window.keelWatchdog);
  resizeObserver?.disconnect();
  controls?.dispose();
  disposeVessel(vessel);
  disposeDimensions();
  if (scene) {
    const geos = new Set(),
      mats = new Set(),
      tex = new Set();
    scene.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
      o.shadow?.map?.dispose();
    });
    for (const m of mats) {
      for (const v of Object.values(m)) if (v?.isTexture) tex.add(v);
      m.dispose();
    }
    geos.forEach((g) => g.dispose());
    tex.forEach((t) => t.dispose());
  }
  environmentTarget?.dispose();
  if (composer) {
    composer.passes.forEach((p) => p.dispose?.());
    composer.dispose();
  }
  renderer?.dispose();
}
window.addEventListener("pagehide", (e) => {
  if (!e.persisted) cleanup();
});
window.keel = {
  validateDNA,
  runSelfTests,
  validateGeometry: () => (vessel ? validateGeometry(vessel) : null),
  inspect: () =>
    vessel
      ? {
          name: vessel.dna.name,
          dna: vessel.dna.id,
          brief: { cost: vessel.dna.cost, seed: vessel.dna.seed, finish: vessel.dna.finish, revision: vessel.dna.revision },
          geometry: vessel.report,
        }
      : null,
  getBlueprint,
  generate: async (cost, seed, options = {}) => {
    if (exporting) return false;
    $("vessel-cost").value = String(cost);
    $("vessel-seed").value = String(seed);
    return generate({ restore: options });
  },
  setView,
  export: exportVessel,
  lastError: () => lastError,
  find: (cost, text) => {
    for (let seed = 1; seed < 4000; seed++) if (new VesselDNA(cost, seed).type.toLowerCase().includes(text.toLowerCase())) return seed;
    return 1;
  },
  _build: (cost, seed) => {
    const m = new VesselBuilder(new VesselDNA(cost, seed));
    m.build();
    return m;
  },
  audit: (n, costs, seedList = null, tag = false) => {
    if (seedList && tag) seedList.tag = true;
    const out = { models: 0, dirty: [], blind: [], fails: [] };
    for (const cost of costs)
      for (let i = 0; i < (seedList ? seedList.length : n); i++) {
        const seed = seedList ? seedList[i] : Math.floor(Math.random() * 4294967296);
        let model = null;
        try {
          if (seedList && seedList.tag) installTags();
          model = new VesselBuilder(new VesselDNA(cost, seed));
          if (seedList && seedList.tag) model.noBatch = true;
          model.build();
          const a = auditVessel(model);
          out.models++;
          if (a.penetrations > 0) out.dirty.push({ cost, seed, type: model.dna.type, pen: a.penetrations, worst: a.worst });
          if (!a.sightClear) out.blind.push({ cost, seed, type: model.dna.type, eye: a.eye, bowRise: a.bowRise });
        } catch (e) {
          out.fails.push({ cost, seed, err: String((e && e.stack) || e).slice(0, 300) });
        } finally {
          if (model) disposeVessel(model);
        }
      }
    return out;
  },
  fuzz: (n, costs) => {
    const fails = [];
    let worst = 0,
      tris = 0;
    const t0 = performance.now();
    for (const cost of costs)
      for (let i = 0; i < n; i++) {
        const seed = Math.floor(Math.random() * 4294967296);
        let model = null;
        const t = performance.now();
        try {
          model = new VesselBuilder(new VesselDNA(cost, seed));
          model.build();
          tris = Math.max(tris, validateGeometry(model).triangles);
        } catch (e) {
          fails.push({ cost, seed, err: String((e && e.stack) || e).slice(0, 260) });
        } finally {
          if (model) disposeVessel(model);
        }
        worst = Math.max(worst, performance.now() - t);
      }
    return {
      fails: fails.slice(0, 3),
      failCount: fails.length,
      worst: Math.round(worst),
      avg: Math.round((performance.now() - t0) / (n * costs.length)),
      tris,
    };
  },
};
async function start() {
  try {
    const params = new URLSearchParams(location.search);
    if (params.has("cost")) {
      try {
        $("vessel-cost").value = money.format(parseBudget(params.get("cost")));
      } catch {}
    }
    if (params.has("seed") && /^\d+$/.test(params.get("seed")) && Number(params.get("seed")) <= 4294967295)
      $("vessel-seed").value = params.get("seed");
    const finish = params.get("finish") || document.documentElement.dataset.keelFinish || "auto",
      revision = Number(params.get("refit") || document.documentElement.dataset.keelRefit || 0);
    $("finish-select").value = ["walnut", "ivory", "graphite"].includes(finish) ? finish : "auto";
    state.revision = Number.isFinite(revision) ? clamp(Math.floor(revision), 0, 99999) : 0;
    state.finish = $("finish-select").value;
    validateDNA();
    initStage();
    bindUI();
    syncFleetState();
    const ready = await generate({ silent: true, restore: { finish: state.finish, revision: state.revision } });
    if (ready) {
      lastMetrics = performance.now();
      animationId = requestAnimationFrame(animate);
    }
  } catch (error) {
    fatal(error);
  }
}
export function boot() {
  viewport = $("viewport");
  start();
}
