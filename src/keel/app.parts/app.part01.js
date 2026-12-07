// Adapted from github.com/youssef22karam/keel. The app code was originally a single inline script; it is now split across the modules in this folder.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { $, TAU, V, clamp, lerp, money, number, reducedMotion, smooth } from "./util.js";
import { VesselDNA } from "./vessel-dna.js";
import { collectFitPoints, visibleBounds } from "./fit.js";
import { VesselBuilder, disposeVessel } from "./vessel-builder.js";
import { auditVessel, installTags } from "./audit.js";
import "./layout.js";
import "./builder/exterior.js";
import "./builder/gear.js";
import "./builder/cabin.js";
import "./builder/fixtures.js";
import "./builder/interior.js";
import "./builder/props.js";
import "./builder/displays.js";

let viewport = null;
const state = {
  mode: "exterior",
  scene: "sea",
  wireframe: false,
  dimensions: false,
  roof: false,
  lights: true,
  rig: true,
  rotate: false,
  quality: true,
  eye: V(),
  yaw: 0,
  pitch: -0.09,
  keys: new Set(),
  drag: null,
  tween: null,
  exteriorPose: null,
  revision: 0,
  briefKey: "",
  finish: "auto",
  tour: 0,
  doorForced: false,
};
let backdrop = null,
  backdropTexture = null;
let renderer,
  scene,
  camera,
  controls,
  composer,
  ssaoPass,
  ground,
  grid,
  contactShadow,
  water,
  coast,
  sun,
  ambient,
  fillLight,
  environmentTarget,
  resizeObserver,
  vessel = null,
  generation = 0,
  dimensionGroup = null,
  disposed = false,
  animationId = 0,
  toastTimer = 0;
let lastTime = 0,
  lastDisplay = 0,
  lastMetrics = 0,
  frames = 0,
  frameRate = 0;
let lastError = "";
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3500);
}
function fatal(error) {
  console.error("KEEL:", error);
  clearTimeout(window.keelWatchdog);
  $("loading").classList.remove("ready");
  $("loading-title").textContent = "THE SHIPYARD COULD NOT START";
  $("loading-detail").textContent = /WebGL|context|GPU/i.test(error?.message || "")
    ? "WebGL 2 is unavailable. Enable hardware acceleration and use a current browser, then reload."
    : "The engine could not start. Check your connection and reload. If it continues, open the browser console for the detailed error.";
  $("loading-line").hidden = true;
  $("retry-button").hidden = false;
  $("engine-status").textContent = "ENGINE OFFLINE";
  viewport.setAttribute("aria-busy", "false");
}
function initStage() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute("aria-label", "3D vessel. Drag to orbit and scroll to zoom. Press B to enter its bridge.");
  viewport.prepend(renderer.domElement);
  scene = new THREE.Scene();
  backdrop = document.createElement("canvas");
  backdrop.width = 4;
  backdrop.height = 256;
  backdropTexture = new THREE.CanvasTexture(backdrop);
  backdropTexture.colorSpace = THREE.SRGBColorSpace;
  scene.background = backdropTexture;
  scene.fog = new THREE.Fog("#e8ece4", 65, 180);
  camera = new THREE.PerspectiveCamera(35, 1, 0.1, 2500);
  camera.position.set(29, 18, 32);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.minDistance = 2;
  controls.maxDistance = 130;
  controls.maxPolarAngle = Math.PI * 0.78;
  controls.minPolarAngle = 0.06;
  controls.autoRotateSpeed = 0.33;
  controls.addEventListener("start", () => {
    state.tween = null;
  });
  ambient = new THREE.HemisphereLight("#eef2e5", "#8c9883", 1.55);
  scene.add(ambient);
  sun = new THREE.DirectionalLight("#fff0d5", 2.7);
  sun.position.set(-21, 33, 23);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 0.2, far: 120 });
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 3;
  sun.target.position.set(0, 2, 0);
  scene.add(sun, sun.target);
  fillLight = new THREE.DirectionalLight("#cadfda", 0.8);
  fillLight.position.set(23, 14, -18);
  scene.add(fillLight);
  const env = new RoomEnvironment(),
    pmrem = new THREE.PMREMGenerator(renderer);
  environmentTarget = pmrem.fromScene(env, 0.06);
  scene.environment = environmentTarget.texture;
  scene.environmentIntensity = 0.66;
  env.dispose();
  pmrem.dispose();
  ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ color: "#e4e9de", roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  grid = new THREE.GridHelper(180, 120, "#a6b29b", "#b5beac");
  grid.material.transparent = true;
  grid.material.opacity = 0.16;
  grid.material.depthWrite = false;
  scene.add(grid);
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext("2d"),
    gradient = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
  gradient.addColorStop(0, "rgba(43,60,30,.20)");
  gradient.addColorStop(0.5, "rgba(43,60,30,.08)");
  gradient.addColorStop(1, "rgba(43,60,30,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  scene.add(contactShadow);
  const seaGeo = new THREE.PlaneGeometry(2200, 2200, 120, 120);
  seaGeo.rotateX(-Math.PI / 2);
  const seaMat = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      seaColor: { value: new THREE.Color("#3f7480") },
      horizon: { value: new THREE.Color("#cad6cb") },
      light: { value: 1 },
    },
    vertexShader: `uniform float time; varying vec3 worldPosition; varying vec3 seaNormal;
        void main(){vec3 p=position;float a=.08;float x=p.x*.35+time*.5;float z=p.z*.27+time*.43;p.y+=sin(x)*cos(z)*a+sin(p.x*1.1+p.z*.8-time)*.018;seaNormal=normalize(vec3(-cos(x)*cos(z)*a*.35,1.,sin(x)*sin(z)*a*.27));worldPosition=(modelMatrix*vec4(p,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(worldPosition,1.);}`,
    fragmentShader: `uniform vec3 seaColor;uniform vec3 horizon;uniform float light;uniform float time;varying vec3 worldPosition;varying vec3 seaNormal;
        void main(){vec3 viewDir=normalize(cameraPosition-worldPosition);float fresnel=pow(1.-max(dot(viewDir,seaNormal),0.),4.);float spec=pow(max(dot(reflect(-normalize(vec3(-.4,1.,.7)),seaNormal),viewDir),0.),110.);float ripple=sin(worldPosition.x*3.5+sin(worldPosition.z*2.8+time))*sin(worldPosition.z*4.8-time)*.009;vec3 color=mix(seaColor,horizon,fresnel*.72)+vec3(spec*.25+ripple);float fade=1.-exp(-length(worldPosition.xz-cameraPosition.xz)*.004);color=mix(color,horizon,fade*.90);gl_FragColor=vec4(color*light,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    side: THREE.DoubleSide,
  });
  water = new THREE.Mesh(seaGeo, seaMat);
  water.frustumCulled = false;
  water.visible = false;
  scene.add(water);
  coast = new THREE.Group();
  coast.visible = false;
  const coastMat = new THREE.MeshStandardMaterial({ color: "#8e9c8c", roughness: 1 });
  for (let j = 0; j < 3; j++) {
    const pos = [],
      idx = [],
      n = 60,
      xx = -280 + j * 290,
      zz = 480 + j * 110;
    for (let i = 0; i <= n; i++) {
      const x = xx + (i / n - 0.5) * 290,
        y = Math.pow(Math.sin((i / n) * Math.PI), 1.8) * (13 + Math.sin(i * 0.47 + j) * 5 + Math.sin(i * 0.17) * 8);
      pos.push(x, 0, zz, x, y, zz);
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, coastMat);
    coastMat.side = THREE.DoubleSide;
    coast.add(mesh);
  }
  scene.add(coast);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  ssaoPass = new SSAOPass(scene, camera, 1, 1, 14);
  ssaoPass.kernelRadius = 0.3;
  ssaoPass.minDistance = 0.0002;
  ssaoPass.maxDistance = 0.04;
  composer.addPass(ssaoPass);
  composer.addPass(new OutputPass());
  resizeObserver = new ResizeObserver(resizeStage);
  resizeObserver.observe(viewport);
  resizeStage();
  renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    cancelAnimationFrame(animationId);
    fatal(new Error("WebGL context lost."));
  });
  renderer.domElement.addEventListener("webglcontextrestored", () => location.reload());
}
function resizeStage() {
  if (!renderer) return;
  const w = Math.max(1, viewport.clientWidth),
    h = Math.max(1, viewport.clientHeight);
  renderer.setSize(w, h, false);
  composer?.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (vessel && state.mode === "exterior" && !state.drag) resetCamera(false);
}
function fitPose() {
  const box = vessel.bounds,
    center = box.getCenter(V()),
    size = box.getSize(V()),
    target = center.clone();
  target.y += size.y * 0.035;
  const direction = (camera.aspect < 1 ? V(0.65, 0.7, 2.7) : V(1.3, 0.7, 1.65)).normalize();
  let distance = 43;
  const savedPos = camera.position.clone(),
    savedQuat = camera.quaternion.clone();
  camera.fov = 35;
  camera.updateProjectionMatrix();
  const projected = V();
  for (let j = 0; j < 5; j++) {
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    let factor = 0;
    for (const point of vessel.fitPoints) {
      projected.copy(point).project(camera);
      factor = Math.max(factor, Math.abs(projected.x) / 0.88, Math.abs(projected.y) / 0.8);
    }
    distance *= clamp(factor, 0.78, 1.8);
  }
  camera.position.copy(savedPos);
  camera.quaternion.copy(savedQuat);
  return { position: target.clone().addScaledVector(direction, distance), target };
}
function tweenCamera(pose, duration = 850) {
  if (reducedMotion) {
    camera.position.copy(pose.position);
    controls.target.copy(pose.target);
    controls.update();
    return;
  }
  state.tween = {
    start: performance.now(),
    duration,
    from: camera.position.clone(),
    fromTarget: controls.target.clone(),
    to: pose.position,
    toTarget: pose.target,
  };
}
function resetCamera(animate = true) {
  if (!vessel) return;
  if (state.mode === "bridge") {
    state.eye.copy(vessel.helm.start);
    state.tour = 0;
    state.yaw = 0;
    state.pitch = 0.02;
    updateBridgeCamera(0);
    return;
  }
  camera.fov = 35;
  camera.near = 0.1;
  camera.updateProjectionMatrix();
  const pose = fitPose();
  if (animate) tweenCamera(pose);
  else {
    state.tween = null;
    camera.position.copy(pose.position);
    controls.target.copy(pose.target);
    controls.update();
  }
}
function cycleBridgeView() {
  if (!vessel || state.mode !== "bridge") return;
  if (vessel.dna.tier === 0) {
    state.yaw += Math.PI;
    updateBridgeCamera(0);
    return;
  }
  state.tour = (state.tour + 1) % 4;
  state.keys.clear();
  const u = vessel.unit,
    h = vessel.helm;
  if (state.tour === 0) {
    // 1. HELM VIEW: standing at the wheel, looking straight over the bow and instruments
    state.eye.copy(h.start);
    state.yaw = 0;
    state.pitch = 0.02;
    toast("Helm Station / Unobstructed panoramic view over the bow and sea.");
  } else if (state.tour === 1) {
    // 2. PANORAMIC WINDSHIELD: stepped forward against the front glass
    state.eye.set(0, h.start.y, clamp(vessel.D * 0.25, h.minZ, h.maxZ));
    state.yaw = 0;
    state.pitch = 0.01;
    toast("Panoramic Windshield / Direct view of the foredeck, windlass & horizon.");
  } else if (state.tour === 2) {
    // 3. NAVIGATOR DESK: looking at Admiralty charts and almanacs
    state.eye.set(vessel.W * 0.22, h.start.y, clamp(-vessel.D * 0.12, h.minZ, h.maxZ));
    const target = V(vessel.W * 0.3, 1.15 * u, -vessel.D * 0.42),
      delta = target.sub(state.eye);
    state.yaw = Math.atan2(delta.x, delta.z);
    state.pitch = Math.atan2(delta.y, Math.hypot(delta.x, delta.z));
    toast("Navigator's Desk / Admiralty charts, instruments & maritime almanacs.");
  } else {
    // 4. AFT FISHING DECK VIEW: looking aft out the door over rods & wake
    state.eye.set(0, h.start.y, clamp(-vessel.D * 0.46, h.minZ, h.maxZ));
    state.yaw = Math.PI;
    state.pitch = -0.04;
    toast("Aft Cockpit / View of the fishing rods, rocket launcher & wake.");
  }
  if (blocked(state.eye.x, state.eye.z)) {
    state.eye.copy(h.start);
    state.tour = 0;
    state.yaw = 0;
    state.pitch = 0.02;
  }
  updateBridgeCamera(0);
  if (!reducedMotion) renderer.domElement.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 450, easing: "ease-out" });
}
function setView(mode, regenerated = false, preservePose = false) {
  if (!vessel) return;
  const previous = state.mode;
  if (mode === "bridge" && previous === "exterior" && !regenerated)
    state.exteriorPose = { position: camera.position.clone(), target: controls.target.clone() };
  state.mode = mode;
  state.tween = null;
  state.drag = null;
  state.keys.clear();
  controls.enabled = mode === "exterior";
  controls.autoRotate = mode === "exterior" && state.rotate && !reducedMotion;
  viewport.classList.toggle("view-mode-bridge", mode === "bridge");
  for (const [id, m] of [
    ["exterior-button", "exterior"],
    ["bridge-button", "bridge"],
  ]) {
    $(id).classList.toggle("active", mode === m);
    $(id).setAttribute("aria-pressed", String(mode === m));
  }
  if (mode === "bridge") {
    if (!preservePose || previous !== "bridge") state.eye.copy(vessel.helm.start);
    state.yaw = preservePose ? state.yaw : 0;
    // Pitch level so horizon is centered and bow is completely visible through the windscreen:
    state.pitch = preservePose ? state.pitch : 0.02;
    camera.fov = 66;
    camera.near = Math.max(0.00008, 0.012 * vessel.dna.scale);
    // Ultra-clear glazing in bridge mode for crisp, vibrant ocean and foredeck sightlines:
    vessel.m.glass.opacity = 0.05;
    camera.updateProjectionMatrix();
    updateBridgeCamera(0);
    $("orbit-hint").textContent = "Drag to look / WASD to walk / V for viewpoints";
    $("bridge-overline").textContent = vessel.dna.name.toUpperCase() + (vessel.dna.tier === 0 ? " / OPEN COCKPIT" : " / COMMAND BRIDGE");
    $("bridge-description").textContent =
      vessel.dna.tier === 0
        ? "Open sky. Oiled timber. A simpler kind of voyage."
        : vessel.dna.finish === "walnut"
          ? "Quarter-sawn walnut joinery. Aged brass. Clear panoramic view over the bow."
          : vessel.dna.finish === "ivory"
            ? "Oiled teak. Ivory enamel. Unobstructed sightlines to the sea."
            : "Smoked graphite oak. Brushed stainless steel. High-visibility wheelhouse.";
  } else {
    camera.fov = 35;
    camera.near = 0.1;
    camera.up.set(0, 1, 0);
    camera.updateProjectionMatrix();
    vessel.m.glass.opacity = 0.18;
    if (!preservePose) {
      if (previous === "bridge" && state.exteriorPose && !regenerated) {
        camera.position.copy(state.exteriorPose.position);
        controls.target.copy(state.exteriorPose.target);
        controls.update();
      } else resetCamera(!regenerated);
    }
    $("orbit-hint").textContent = "Drag to orbit / Scroll to explore";
  }
  if (!preservePose) state.tour = 0;
  setRoof(state.roof);
  setDimensions(state.dimensions);
  applyEnvironment();
  renderer.domElement.focus({ preventScroll: true });
  if (!reducedMotion) renderer.domElement.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 500, easing: "ease-out" });
}
function blocked(x, z) {
  if (!vessel || vessel.dna.tier === 0) return false;
  const margin = 0.1 * vessel.unit;
  return vessel.colliders.some((b) => Math.abs(x - b.x) < b.w * 0.5 + margin && Math.abs(z - b.z) < b.d * 0.5 + margin);
}
function updateBridgeCamera(dt) {
  if (!vessel || state.mode !== "bridge") return;
  const h = vessel.helm,
    keys = state.keys,
    u = h.unit || 1,
    speed = dt * u * (keys.has("shift") ? 2.15 : 1.25),
    dir = V(Math.sin(state.yaw), 0, Math.cos(state.yaw)),
    right = V(-Math.cos(state.yaw), 0, Math.sin(state.yaw)),
    next = state.eye.clone();
  if (keys.has("w")) next.addScaledVector(dir, speed);
  if (keys.has("s")) next.addScaledVector(dir, -speed);
  if (keys.has("a")) next.addScaledVector(right, -speed);
  if (keys.has("d")) next.addScaledVector(right, speed);
  if (keys.has("arrowleft")) state.yaw += dt * 0.85;
  if (keys.has("arrowright")) state.yaw -= dt * 0.85;
  if (keys.has("arrowup")) state.pitch = clamp(state.pitch + dt * 0.7, -1.18, 1.05);
  if (keys.has("arrowdown")) state.pitch = clamp(state.pitch - dt * 0.7, -1.18, 1.05);
  let minZ = h.minZ,
    minX = h.minX,
    maxX = h.maxX;
  const door = vessel.doors[0];
  if (door && door.open > 0.83 && Math.abs(next.x) < door.width * 0.31 && Math.abs(state.eye.x) < door.width * 0.34)
    minZ = -vessel.D * 0.5 - 0.23 * u;
  next.z = clamp(next.z, minZ, h.maxZ);
  if (vessel.dna.tier > 0) {
    const bevel = Math.max(0, -next.z - vessel.D * 0.37) * (vessel.W / vessel.D);
    minX = Math.max(minX, -vessel.W * 0.5 + 0.26 * u + bevel);
    maxX = Math.min(maxX, vessel.W * 0.5 - 0.26 * u - bevel);
    if (next.z < h.minZ) {
      minX = -door.width * 0.3;
      maxX = door.width * 0.3;
    }
  }
  next.x = clamp(next.x, minX, maxX);
  if (!blocked(next.x, state.eye.z)) state.eye.x = next.x;
  if (!blocked(state.eye.x, next.z)) state.eye.z = next.z;
  state.eye.y = h.start.y;
  vessel.root.updateMatrixWorld(true);
  camera.position.copy(h.group.localToWorld(state.eye.clone()));
  const direction = V(Math.sin(state.yaw) * Math.cos(state.pitch), Math.sin(state.pitch), Math.cos(state.yaw) * Math.cos(state.pitch));
  camera.up.set(0, 1, 0).applyQuaternion(vessel.root.quaternion);
  camera.lookAt(h.group.localToWorld(state.eye.clone().add(direction)));
}
function applyEnvironment() {
  if (!scene) return;
  const atSea = state.scene !== "studio" || state.mode === "bridge",
    night = state.scene === "night",
    gold = state.scene === "golden",
    bg = night ? "#263c3e" : gold ? "#cdc3a6" : atSea ? "#cad6ce" : "#e8ece4";
  {
    const c = backdrop.getContext("2d"),
      g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, night ? "#0c161c" : gold ? "#e9b27c" : atSea ? "#8fb9cc" : "#cfdbe0");
    g.addColorStop(0.42, bg);
    g.addColorStop(1, bg);
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 256);
    backdropTexture.needsUpdate = true;
  }
  scene.fog.color.set(bg);
  scene.fog.near = atSea ? 100 : 65;
  scene.fog.far = atSea ? 1300 : 180;
  ground.visible = grid.visible = contactShadow.visible = !atSea;
  water.visible = coast.visible = atSea;
  sun.color.set(night ? "#a2c1c7" : gold ? "#ffcb8c" : "#fff1d8");
  sun.intensity = night ? 0.28 : gold ? 2.1 : 2.7;
  ambient.intensity = night ? 0.27 : gold ? 1.04 : 1.55;
  fillLight.intensity = night ? 0.16 : 0.8;
  scene.environmentIntensity = night ? 0.22 : gold ? 0.5 : 0.66;
  sun.position.set(gold ? -34 : -21, gold ? 12 : 33, 23);
  renderer.toneMappingExposure = state.mode === "bridge" ? 1.13 : 1.08;
  water.material.uniforms.horizon.value.set(bg);
  water.material.uniforms.seaColor.value.set(night ? "#1c3538" : gold ? "#5d7a70" : "#3f7480");
  water.material.uniforms.light.value = night ? 0.53 : 1;
  viewport.classList.toggle("night", night);
  viewport.classList.toggle("afloat", atSea && !night && state.mode !== "bridge");
  if (vessel) {
    for (const f of vessel.foams || []) f.visible = atSea;
    if (vessel.foamMat) vessel.foamMat.opacity = night ? 0.3 : gold ? 0.7 : 0.9;
    for (const l of vessel.lights) l.object.intensity = state.lights ? l.base * (night ? 1.2 : 0.85) : 0;
    vessel.m.led.emissiveIntensity = state.lights ? 1.7 : 0.08;
    ssaoPass.kernelRadius = state.mode === "bridge" ? 0.16 * vessel.unit * vessel.dna.scale : 0.32;
    ssaoPass.enabled = state.quality;
  }
  $("lighting-label").textContent = night ? "After dark" : gold ? "Golden hour" : atSea ? "At sea" : "Studio lighting";
  document.querySelectorAll("[data-scene]").forEach((b) => b.classList.toggle("chosen", b.dataset.scene === state.scene));
  renderer.shadowMap.needsUpdate = true;
}
function setRoof(open) {
  state.roof = Boolean(open);
  if (vessel) for (const roof of vessel.roofs) roof.visible = !state.roof;
  $("roof-button").classList.toggle("active", state.roof);
  $("roof-button").setAttribute("aria-pressed", String(state.roof));
  if (renderer) renderer.shadowMap.needsUpdate = true;
}
function setWireframe(enabled) {
  state.wireframe = Boolean(enabled);
  if (vessel) {
    const seen = new Set();
    vessel.root.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        if (!seen.has(m) && "wireframe" in m) {
          seen.add(m);
          m.wireframe = state.wireframe;
        }
    });
  }
  $("wireframe-button").classList.toggle("active", state.wireframe);
  $("wireframe-button").setAttribute("aria-pressed", String(state.wireframe));
}
function disposeDimensions() {
  if (!dimensionGroup) return;
  dimensionGroup.traverse((o) => {
    o.geometry?.dispose();
    if (o.material) o.material.dispose();
  });
  dimensionGroup.removeFromParent();
  dimensionGroup = null;
}
function buildDimensions() {
  disposeDimensions();
  if (!vessel) return;
  dimensionGroup = new THREE.Group();
  scene.add(dimensionGroup);
  const b = vessel.bounds,
    min = b.min,
    max = b.max,
    x = min.x - 0.7,
    y = min.y + 0.1,
    z = max.z + 0.9,
    mat = new THREE.LineDashedMaterial({ color: "#78915f", dashSize: 0.16, gapSize: 0.1, transparent: true, opacity: 0.75 });
  const add = (pts) => {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => V(...p))), mat.clone());
    line.computeLineDistances();
    dimensionGroup.add(line);
  };
  add([
    [x, y, min.z],
    [x, y, max.z],
  ]);
  for (const zz of [min.z, max.z])
    add([
      [x - 0.2, y, zz],
      [min.x + 0.3, y, zz],
    ]);
  add([
    [min.x, y, z],
    [max.x, y, z],
  ]);
  for (const xx of [min.x, max.x])
    add([
      [xx - 0.05, y, z + 0.2],
      [xx + 0.05, y, max.z - 0.2],
    ]);
  mat.dispose();
  $("dimension-label").textContent =
    `${vessel.dna.L.toFixed(1)} m LOA / ${vessel.dna.B.toFixed(1)} m BEAM / ${vessel.dna.D.toFixed(1)} m DRAFT`;
  setDimensions(state.dimensions);
}
function setDimensions(on) {
  state.dimensions = Boolean(on);
  const visible = state.dimensions && state.mode === "exterior";
  if (dimensionGroup) dimensionGroup.visible = visible;
  $("dimension-label").hidden = !visible;
  $("dimension-button").classList.toggle("active", state.dimensions);
  $("dimension-button").setAttribute("aria-pressed", String(state.dimensions));
}
function parseBudget(raw) {
  const match = String(raw)
    .replace(/[$,\s]/g, "")
    .match(/^(\d+(?:\.\d*)?|\.\d+)([kmbt])?$/i);
  if (!match) throw new Error("Enter a USD budget, such as 250,000 or 5M.");
  const cost = Number(match[1]) * ({ k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[match[2]?.toLowerCase()] || 1);
  if (!Number.isFinite(cost) || cost < 100 || cost > 1e12) throw new Error("Choose a budget from $100 to $1 trillion.");
  return cost;
}
function parseBrief() {
  const cost = parseBudget($("vessel-cost").value),
    raw = $("vessel-seed").value.trim(),
    seed = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isInteger(seed) || seed < 0 || seed > 4294967295)
    throw new Error("The design seed must be a whole number from 0 to 4,294,967,295.");
  return { cost, seed };
}
function inputError(text = "") {
  $("input-error").textContent = text;
  $("input-error").hidden = !text;
  $("vessel-cost").setAttribute("aria-invalid", String(Boolean(text) && !/seed/i.test(text)));
  $("vessel-seed").setAttribute("aria-invalid", String(/seed/i.test(text)));
}
function newSeed() {
  let seed;
  do {
    if (globalThis.crypto?.getRandomValues) {
      const bytes = new Uint32Array(1);
      crypto.getRandomValues(bytes);
      seed = bytes[0];
    } else seed = Math.floor(Math.random() * 4294967296);
  } while (seed === Number($("vessel-seed").value));
  $("vessel-seed").value = String(seed);
  return seed;
}
function updateHUD() {
  const d = vessel.dna;
  $("vessel-cost").value = money.format(d.cost);
  $("vessel-seed").value = String(d.seed);
  $("vessel-name").textContent = d.name;
  $("vessel-type").textContent = d.type;
  $("vessel-id").textContent = "K-" + String(d.seed).padStart(6, "0");
  $("tier-number").textContent = String(d.tier).padStart(2, "0");
  $("tier-name").textContent = d.info.name;
  $("tier-range").textContent = d.info.range;
  for (const [id, v] of [
    ["spec-length", number.format(d.L) + " m"],
    ["spec-beam", number.format(d.B) + " m"],
    ["spec-draft", number.format(d.D) + " m"],
    ["spec-displacement", number.format(d.displacement) + " t"],
    ["spec-speed", d.speed.toFixed(1) + " kn"],
    ["spec-material", d.material],
  ])
    $(id).textContent = v;
  document.querySelectorAll(".tier-scale i").forEach((el, i) => {
    el.className = i === d.tier ? "current" : i < d.tier ? "filled" : "";
  });
  document.querySelectorAll("[data-cost]").forEach((b) => b.classList.toggle("active", Number(b.dataset.cost) === d.cost));
  $("equipment-list").replaceChildren(
    ...[...vessel.equipment].map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }),
  );
  $("hull-label").textContent = d.hullLabel;
  [...$("palette").children].forEach(
    (el, i) => (el.style.background = [d.palette.hull, d.palette.body, d.palette.accent, d.palette.bottom][i]),
  );
  $("palette").setAttribute("aria-label", d.palette.name + " vessel palette");
  $("dna-status").textContent = "DNA " + d.id;
  syncFleetState();
  $("finish-select").disabled = $("refit-button").disabled = d.tier === 0;
  $("refit-button").firstChild.textContent = d.tier === 0 ? "An open-timber cockpit" : "Reimagine the bridge ";
  $("vessel-cost").style.fontSize = $("vessel-cost").value.length > 16 ? "15px" : $("vessel-cost").value.length > 12 ? "18px" : "21px";
}
function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 12)));
}
function positionStage(model) {
  const y = model.bounds.min.y - 0.17;
  ground.position.y = y;
  grid.position.y = y + 0.012;
  contactShadow.position.set(0, y + 0.025, 0);
  contactShadow.scale.set(model.dna.B * model.dna.scale * 1.9, 34, 1);
}
async function generate({ random = false, refit = false, restore = null, preservePose = false, silent = false } = {}) {
  if (exporting) return false;
  if (random) newSeed();
  let brief;
  try {
    brief = parseBrief();
    inputError();
  } catch (e) {
    inputError(e.message);
    return false;
  }
  const ticket = ++generation,
    previous = vessel,
    key = brief.cost + ":" + brief.seed;
  if (restore) {
    state.revision = clamp(Math.floor(Number(restore.revision) || 0), 0, 99999);
    state.finish = ["walnut", "ivory", "graphite", "auto"].includes(restore.finish) ? restore.finish : "auto";
    $("finish-select").value = state.finish;
  } else {
    if (state.briefKey !== key) state.revision = 0;
    state.finish = $("finish-select").value;
