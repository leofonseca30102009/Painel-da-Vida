// O boneco: manequim humano em malha (argila + wireframe) que corre sozinho, em pontos de LED.
// A câmera visita uma parte do corpo por capítulo (como os closes no casco da referência),
// e a postura vem da semana: quanto mais dias cumpridos, mais erguido e mais rápido.
// Modelo provisório: X Bot (Mixamo), dos exemplos do Three.js.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// corpo masculino: Soldier (Mixamo). As poses de ânimo (sad_pose, agree, headShake) vêm do X Bot,
// que usa o mesmo esqueleto (ossos mixamorig*), então os clipes servem no Soldier.
const MODEL = "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/Soldier.glb";
const POSES = "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/Xbot.glb";
const canvas = document.getElementById("runner");
const ring = document.getElementById("focusRing");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// capítulos 0–7 do app.js: sala, você, mente, fôlego, energia, mãos, recuperação, desafio
// bone: onde a câmera olha · dist: distância · shift: quanto o corpo fica à direita da tela (o card fica à esquerda)
const SHOTS = [
  { bone: null, dist: 6, shift: 0 },
  { bone: null, dist: 4.8, shift: 0 },
  { bone: "Head", dist: 2.4, shift: 0.13, up: -0.08, key: "mente" },
  { bone: "Spine2", dist: 1.9, shift: 0.13, key: "folego" },
  { bone: "Spine", dist: 1.9, shift: 0.13, key: "energia" },
  { bone: "RightHand", dist: 2.5, shift: 0.13, key: "maos" },
  { bone: "LeftLeg", dist: 2.1, shift: 0.13, key: "recuperacao" },
  { bone: null, dist: 8.5, shift: 0.17 },
];

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
// luz de estúdio: pouca luz ambiente e uma luz principal de lado, pra o volume do corpo aparecer
scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x0b1824, 0.9));
const key = new THREE.DirectionalLight(0xffffff, 4.2);
key.position.set(3, 4.5, 2.2);
const fill = new THREE.DirectionalLight(0x9fc6e8, 0.8);
fill.position.set(-2.5, 1.5, 3);
const rim = new THREE.DirectionalLight(0x7cc4ff, 5);
rim.position.set(-3, 3, -3.5);
scene.add(key, fill, rim);

// chão em grid que desliza no sentido contrário ao da corrida
const FACING = Math.PI / 2; // de perfil, correndo pra direita da tela
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(14, 14),
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uOff: { value: new THREE.Vector2() }, uColor: { value: new THREE.Color(0x8fcaff) } },
    vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform vec2 uOff; uniform vec3 uColor; varying vec2 vP;
      void main(){
        vec2 g = (vP + uOff) / 0.45;
        vec2 f = abs(fract(g - 0.5) - 0.5) / fwidth(g);
        float line = 1.0 - min(min(f.x, f.y), 1.0);
        float fade = 1.0 - smoothstep(0.8, 3.6, length(vP * vec2(0.55, 1.0)));
        gl_FragColor = vec4(uColor, line * fade * 0.7);
      }`,
  })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const clay = new THREE.MeshStandardMaterial({ color: 0x8ea6bd, roughness: 0.55, metalness: 0.08 });
const wire = new THREE.MeshBasicMaterial({ color: 0xbfe0ff, wireframe: true, transparent: true, opacity: 0.12, depthWrite: false });

let model, mixer, head;
const bones = {}, smoothBone = {};
const base = {}, add = {};
let current = null, gesture = null;
let E = 0.5, Enow = 0.5, travelled = 0;

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function play(name, fade = 0.8) {
  const next = base[name];
  if (!next || current === next) return;
  next.enabled = true;
  next.setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
  if (current) current.fadeOut(fade);
  current = next;
}
function nod(name) {
  const a = add[name];
  if (!a) return;
  gesture = a;
  a.reset().setLoop(THREE.LoopOnce, 1).setEffectiveWeight(1).fadeIn(0.15).play();
}

// O Soldier vem com uma mochila nas costas, que vira um bloco na silhueta de perfil.
// Na malha (em cm, Z para cima, costas no Y negativo) ela é tudo que sai além de ~12 cm atrás da coluna,
// entre o quadril e o pescoço: esses triângulos saem.
function semMochila(m) {
  const g = m.geometry, p = g.attributes.position;
  if (!g.index || p.count < 1000) return;
  const fora = (i) => p.getY(i) < -12.5 && p.getZ(i) > 112 && p.getZ(i) < 163 && Math.abs(p.getX(i)) < 24;
  const idx = g.index.array, keep = [];
  for (let t = 0; t < idx.length; t += 3) {
    if (fora(idx[t]) && fora(idx[t + 1]) && fora(idx[t + 2])) continue;
    keep.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  g.setIndex(keep);
}

const loader = new GLTFLoader();
Promise.all([loader.loadAsync(MODEL), loader.loadAsync(POSES).catch(() => ({ animations: [] }))]).then(([gltf, poses]) => {
  model = gltf.scene;
  model.scale.setScalar(0.8);
  model.rotation.y = FACING;
  scene.add(model);
  const skinned = [];
  model.traverse((o) => {
    if (o.isMesh && /visor/i.test(o.name)) o.visible = false; // sem o visor: o rosto fica à mostra
    if (o.isBone) SHOTS.forEach((s) => { if (s.bone && o.name.endsWith(s.bone) && !bones[s.bone]) bones[s.bone] = o; });
    if (o.isBone && /Head$/.test(o.name)) head = o;
    if (o.isSkinnedMesh) skinned.push(o);
  });
  skinned.forEach(semMochila);
  skinned.filter((m) => m.visible).forEach((m) => {
    m.material = clay;
    const w = m.clone(); // mesma malha e mesmo esqueleto, só o material muda
    w.material = wire;
    w.renderOrder = 1;
    m.parent.add(w);
  });
  mixer = new THREE.AnimationMixer(model);
  [...gltf.animations, ...poses.animations].forEach((clip) => {
    const n = ["Idle", "Walk", "Run"].includes(clip.name) ? clip.name.toLowerCase() : clip.name;
    if (base[n]) return; // o Soldier tem prioridade nos passos
    if (["idle", "walk", "run"].includes(n) && gltf.animations.includes(clip)) {
      const a = mixer.clipAction(clip);
      a.setEffectiveWeight(0);
      base[n] = a;
    } else if (["sad_pose", "agree", "headShake"].includes(n)) {
      THREE.AnimationUtils.makeClipAdditive(clip);
      const c = n.endsWith("_pose") ? THREE.AnimationUtils.subclip(clip, n, 2, 3, 30) : clip;
      const a = mixer.clipAction(c);
      a.setEffectiveWeight(0);
      if (n.endsWith("_pose")) a.play();
      add[n] = a;
    }
  });
  mixer.addEventListener("finished", (e) => { if (e.action === gesture) { e.action.fadeOut(0.3); gesture = null; } });
  E = Enow = (window.__energy || { E: 0.5 }).E;
  play(E >= 0.62 ? "run" : "walk", 0);
  canvas.classList.add("ready");
}).catch(() => canvas.remove());

addEventListener("pdv:energy", (e) => {
  E = e.detail.E;
  if (e.detail.reason === "check") nod("agree");
  else if (e.detail.reason === "uncheck") nod("headShake");
});

let w = innerWidth, h = innerHeight;
function resize() {
  w = innerWidth; h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w <= 760 ? 42 : 30;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// onde a câmera fica e pra onde olha em cada capítulo
const tmp = new THREE.Vector3();
function shotFor(i, out) {
  const s = SHOTS[i];
  const half = s.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const narrow = w <= 760;
  const shiftW = (narrow ? 0 : s.shift) * 2 * half * camera.aspect;
  let T;
  if (s.bone && smoothBone[s.bone]) {
    T = smoothBone[s.bone].clone();
    if (narrow) T.y -= half * 0.35; // no celular o card fica embaixo: a parte do corpo sobe
  } else {
    // corpo inteiro: pés na linha da régua (68% da altura)
    const feetY = narrow ? 0.56 : 0.68;
    T = new THREE.Vector3(0, (feetY - 0.5) * 2 * half, 0);
  }
  out.cam.set(T.x - shiftW, T.y + 0.08 * s.dist * 0.3, T.z + s.dist);
  out.look.set(T.x - shiftW, T.y, T.z);
  return out;
}
const A = { cam: new THREE.Vector3(), look: new THREE.Vector3() };
const B = { cam: new THREE.Vector3(), look: new THREE.Vector3() };
const camPos = new THREE.Vector3(0, 1, 6), camLook = new THREE.Vector3(0, 0.5, 0);
let first = true;

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  const pos = window.__pos || 0;
  if (!mixer || pos < 0.6) return; // na sala ele ainda não aparece: não gasta GPU

  // postura contínua: a energia anda devagar até o valor novo (a melhora aparece aos poucos)
  Enow += (E - Enow) * (1 - Math.exp(-dt * 1.5));
  play(Enow >= 0.62 ? "run" : "walk");
  const speed = lerp(0.6, 1.05, sm(0.15, 0.6, Enow));
  mixer.update(dt * speed * (reduce ? 0.5 : 1));
  if (add.sad_pose) add.sad_pose.setEffectiveWeight(1 - sm(0.2, 0.55, Enow));
  if (head) head.rotation.x += lerp(0.38, -0.12, sm(0.15, 0.85, Enow));
  travelled += dt * (Enow >= 0.62 ? 3.2 : lerp(0.7, 1.3, sm(0.15, 0.6, Enow))) * (reduce ? 0.5 : 1);
  ground.material.uniforms.uOff.value.set(travelled * Math.sin(FACING), -travelled * Math.cos(FACING));

  // ossos suavizados: o balanço da corrida não sacode a câmera
  model.updateMatrixWorld(true);
  for (const [n, b] of Object.entries(bones)) {
    b.getWorldPosition(tmp);
    const up = SHOTS.find((s) => s.bone === n)?.up || 0;
    tmp.y += up;
    if (!smoothBone[n]) smoothBone[n] = tmp.clone();
    else smoothBone[n].lerp(tmp, 1 - Math.exp(-dt * 3));
  }

  // câmera entre os dois capítulos vizinhos, conforme o passo da rolagem
  const a = Math.floor(pos), b = Math.min(SHOTS.length - 1, a + 1), f = pos - a;
  shotFor(a, A); shotFor(b, B);
  const tc = A.cam.clone().lerp(B.cam, f), tl = A.look.clone().lerp(B.look, f);
  const k = first ? 1 : 1 - Math.exp(-dt * 9);
  camPos.lerp(tc, k); camLook.lerp(tl, k);
  first = false;
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // anel de foco na parte do corpo do capítulo mais perto
  const near = Math.round(pos), s = SHOTS[near];
  if (ring) {
    if (s?.bone && smoothBone[s.bone]) {
      const p = smoothBone[s.bone].clone().project(camera);
      const x = (p.x * 0.5 + 0.5) * w, y = (-p.y * 0.5 + 0.5) * h;
      ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      ring.style.opacity = Math.max(0, 1 - Math.abs(pos - near) * 3);
      ring.classList.toggle("done", !!window.__partDone?.[s.key]);
      window.__focusPt = [x, y];
    } else ring.style.opacity = 0;
  }
  renderer.render(scene, camera);
});
