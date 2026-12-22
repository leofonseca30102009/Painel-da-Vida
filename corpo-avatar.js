// O boneco: manequim humano em malha (argila + wireframe) que corre sozinho, em pontos de LED.
// A câmera visita uma parte do corpo por capítulo (como os closes no casco da referência),
// e a postura vem da semana: quanto mais dias cumpridos, mais erguido e mais rápido.
// Corpo: manequim masculino realista; as animações do X Bot (Mixamo) são transferidas para o esqueleto dele.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";

// corpo: manequim masculino do Mixamo (corpo.glb, só malha e esqueleto) · animações: X Bot (Mixamo)
const MODEL = "corpo.glb?v=1";
// andar e correr: do Mixamo, feitos para este manequim (sem malha, no lugar) · gestos (sim, não, cabisbaixo): do X Bot
const ANDAR = "corpo-andar.fbx?v=1", CORRER = "corpo-correr.fbx?v=1";
const ANIMS = "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/models/gltf/Xbot.glb";
const canvas = document.getElementById("runner");
const ring = document.getElementById("focusRing");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// partes do corpo que um hábito pode ocupar (mesmas chaves do LUGARES no corpo.js)
// bone: onde a câmera olha · dist: distância · distN: distância no celular · shift: quanto o corpo fica à direita (o card fica à esquerda)
// yaw: de que lado a câmera olha, em graus (0 = perfil, 90 = de frente, negativo = por trás) · pitch: altura (negativo = de baixo)
const VIEWS = {
  cabeca: { bone: "Head", dist: 1.4, distN: 1.5, up: 0.07, yaw: 52, pitch: 4 },
  peito: { bone: "Spine2", dist: 2, yaw: 34, pitch: -8 },
  barriga: { bone: "Spine", dist: 2, yaw: 112, pitch: 10 },
  maos: { bone: "RightHand", dist: 2.1, yaw: 84, pitch: 6 },
  pernas: { bone: "LeftLeg", dist: 2.6, yaw: -48, pitch: 4 },
};
// capítulos 0–7 do corpo.js: início, você, os 5 hábitos (a parte do corpo vem de window.__lugar) e o desafio
const SHOTS = [
  { dist: 5.8, shift: 0, feetW: 0.6, yaw: 20, pitch: 2 },
  { dist: 5, shift: 0.13, feetW: 0.82, yaw: 58, pitch: 2 },
  { key: "mente" }, { key: "folego" }, { key: "energia" }, { key: "maos" }, { key: "recuperacao" },
  { dist: 5, shift: 0.13, feetW: 0.82, yaw: 30, pitch: 2 },
];
const shotOf = (i) => (SHOTS[i].key ? { shift: 0.13, ...(VIEWS[window.__lugar?.[SHOTS[i].key]] || VIEWS.peito), key: SHOTS[i].key } : SHOTS[i]);
const ALTURA = 1.5; // altura do boneco na cena, com folga

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a2a, 2.2));
const key = new THREE.DirectionalLight(0xffffff, 3);
key.position.set(2.5, 4, 3);
const rim = new THREE.DirectionalLight(0xffd9dc, 2.4); // contraluz levemente quente
rim.position.set(-3, 2.5, -3);
scene.add(key, rim);

// chão em grid que desliza no sentido contrário ao da corrida
const FACING = Math.PI / 2; // de perfil, correndo pra direita da tela
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(14, 14),
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uOff: { value: new THREE.Vector2() }, uColor: { value: new THREE.Color(0xd8d8d8) } },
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

const clay = new THREE.MeshStandardMaterial({ color: 0xd6d6d6, roughness: 0.5, metalness: 0.05 });
const wire = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.35, depthWrite: false });

let model, mixer, head;
const bones = {}, smoothBone = {}, meio = {};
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

// o corpo e as animações vêm de arquivos diferentes: as animações são transferidas
// osso a osso para o esqueleto do corpo (mesmos nomes do Mixamo).
const loader = new GLTFLoader(), fbx = new FBXLoader();
const ld = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));
const ldF = (url, nome) => new Promise((res, rej) => fbx.load(url, (o) => { o.animations.forEach((c) => (c.name = nome)); res(o); }, undefined, rej));
Promise.all([ld(MODEL), ld(ANIMS), ldF(ANDAR, "walk"), ldF(CORRER, "run")]).then(([body, anim, andar, correr]) => {
  model = body.scene;
  model.scale.setScalar(0.8);
  scene.add(model);
  const skinned = [];
  model.traverse((o) => {
    if (o.isBone) Object.values(VIEWS).forEach((s) => { if (o.name === s.bone && !bones[s.bone]) bones[s.bone] = o; });
    if (o.isBone && o.name === "Head") head = o;
    if (o.isMesh) { o.frustumCulled = false; if (o.isSkinnedMesh) skinned.push(o); }
  });
  skinned.forEach((m) => {
    m.material = clay;
    const w = m.clone(); // mesma malha e mesmo esqueleto, só o material muda
    w.material = wire;
    w.renderOrder = 1;
    m.parent.add(w);
  });
  const gestos = anim.animations.filter((c) => ["sad_pose", "agree", "headShake"].includes(c.name));
  const clips = [
    ...retarget(anim.scene, model, gestos),
    ...retarget(andar, model, andar.animations),
    ...retarget(correr, model, correr.animations),
  ];
  model.rotation.y = FACING;
  mixer = new THREE.AnimationMixer(model);
  clips.forEach((clip) => {
    const n = clip.name;
    if (["idle", "walk", "run"].includes(n)) {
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
  medirMeio("walk"); medirMeio("run");
  if (add.sad_pose) add.sad_pose.play(); // a medição parou tudo; esta fica sempre ligada
  mixer.addEventListener("finished", (e) => { if (e.action === gesture) { e.action.fadeOut(0.3); gesture = null; } });
  E = Enow = (window.__energy || { E: 0.5 }).E;
  play(E >= 0.62 ? "run" : "walk", 0);
  canvas.classList.add("ready");
  window.__avatarPronto = true;
  dispatchEvent(new Event("pdv:avatar"));
}).catch((e) => { console.error(e); canvas.remove(); dispatchEvent(new Event("pdv:avatar")); });

// ponto médio de cada parte do corpo ao longo de um ciclo do passo: a câmera mira nele e fica parada,
// em vez de seguir a mão ou a perna indo e voltando
function medirMeio(nome) {
  const a = base[nome];
  if (!a) return;
  const N = 24, dur = a.getClip().duration, p = new THREE.Vector3();
  mixer.stopAllAction();
  a.reset().setEffectiveWeight(1).play();
  const m = (meio[nome] = {});
  Object.keys(bones).forEach((n) => (m[n] = new THREE.Vector3()));
  for (let i = 0; i < N; i++) {
    mixer.setTime((dur * i) / N);
    model.updateMatrixWorld(true);
    for (const [n, b] of Object.entries(bones)) m[n].addScaledVector(b.getWorldPosition(p), 1 / N);
  }
  a.stop();
  a.setEffectiveWeight(0);
  mixer.setTime(0);
  for (const n of Object.keys(m)) m[n].y += Object.values(VIEWS).find((v) => v.bone === n)?.up || 0;
}

// transfere clipes de um esqueleto Mixamo (src, "mixamorig:Osso") para outro (dst, "Osso") com pose de repouso diferente:
// 1) dobra os ossos do dst até cada um apontar na mesma direção que no src (os dois ficam na mesma pose),
// 2) a cada quadro, rotação no mundo do dst = rotação no mundo do src × diferença fixa entre os dois em repouso.
function retarget(src, dst, clips) {
  const S = {}, T = {};
  src.traverse((o) => { if (o.isBone) S[o.name.replace(/^mixamorig\d*:?/, "")] = o; });
  dst.traverse((o) => { if (o.isBone) T[o.name] = o; });
  const names = Object.keys(T).filter((n) => S[n]);
  const order = names.slice().sort((a, b) => depth(T[a]) - depth(T[b]));
  function depth(o) { let d = 0; while (o.parent) { d++; o = o.parent; } return d; }
  const MAIN = { Hips: "Spine", Spine2: "Neck", LeftHand: "LeftHandMiddle1", RightHand: "RightHandMiddle1", Head: "HeadTop_End" };
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
  const q = new THREE.Quaternion(), qp = new THREE.Quaternion(), qw = new THREE.Quaternion();
  src.updateMatrixWorld(true); dst.updateMatrixWorld(true);
  // 1) mesma pose
  for (const n of order) {
    if (n === "Hips") continue;
    const c = MAIN[n] || names.find((k) => T[k].parent === T[n]);
    if (!c || !S[c]) continue;
    S[n].getWorldPosition(v1); S[c].getWorldPosition(v2); v2.sub(v1).normalize();
    T[n].getWorldPosition(v3); T[c].getWorldPosition(v4); v4.sub(v3).normalize();
    if (v2.lengthSq() < 0.5 || v4.lengthSq() < 0.5) continue;
    q.setFromUnitVectors(v4, v2);
    T[n].getWorldQuaternion(qw); qw.premultiply(q);
    T[n].parent.getWorldQuaternion(qp);
    T[n].quaternion.copy(qp.invert().multiply(qw));
    T[n].updateMatrixWorld(true);
  }
  // 2) diferença fixa em repouso
  const off = {};
  for (const n of names) {
    const a = S[n].getWorldQuaternion(new THREE.Quaternion()).invert();
    off[n] = a.multiply(T[n].getWorldQuaternion(new THREE.Quaternion()));
  }
  const hipsT0 = T.Hips.position.clone(), hipsS0 = S.Hips.position.clone();
  const ratio = (T.Hips.getWorldPosition(v1).y) / Math.max(1e-6, S.Hips.getWorldPosition(v2).y);
  const sScale = S.Hips.parent.getWorldScale(v3).y / T.Hips.parent.getWorldScale(v4).y;
  const dstRootQ = T.Hips.parent.getWorldQuaternion(new THREE.Quaternion());
  const mix = new THREE.AnimationMixer(src);
  const out = clips.map((clip) => {
    mix.stopAllAction();
    const act = mix.clipAction(clip); act.play();
    const fps = 30, nF = Math.max(2, Math.round(clip.duration * fps) + 1);
    const times = new Float32Array(nF), vals = {}, hipsY = new Float32Array(nF * 3);
    names.forEach((n) => (vals[n] = new Float32Array(nF * 4)));
    const world = {};
    for (let f = 0; f < nF; f++) {
      const t = Math.min(clip.duration, f / fps);
      times[f] = t; mix.setTime(t); src.updateMatrixWorld(true);
      for (const n of order) {
        const w = S[n].getWorldQuaternion(new THREE.Quaternion()).multiply(off[n]);
        world[n] = w;
        const pn = T[n].parent && T[n].parent.isBone ? T[n].parent.name : null;
        const pw = pn && world[pn] ? world[pn].clone() : dstRootQ.clone();
        const l = pw.invert().multiply(w);
        l.toArray(vals[n], f * 4);
      }
      const dy = (S.Hips.position.y - hipsS0.y) * sScale * ratio;
      hipsY[f * 3] = hipsT0.x; hipsY[f * 3 + 1] = hipsT0.y + dy; hipsY[f * 3 + 2] = hipsT0.z;
    }
    const tracks = names.map((n) => new THREE.QuaternionKeyframeTrack(n + ".quaternion", times, vals[n]));
    tracks.push(new THREE.VectorKeyframeTrack("Hips.position", times, hipsY));
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  });
  mix.stopAllAction();
  return out;
}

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

// alvo, distância e ângulo da câmera em cada capítulo
const tmp = new THREE.Vector3();
const RAD = Math.PI / 180;
function shotFor(i, out) {
  const s = shotOf(i);
  const narrow = w <= 760;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const [y0, y1] = window.__livre?.[i] || [0.1, 0.55]; // celular: faixa livre da tela, acima do texto
  let dist = narrow && s.distN ? s.distN : s.dist;
  if (s.bone && smoothBone[s.bone]) {
    out.look.copy(smoothBone[s.bone]);
    if (narrow) out.look.y -= (0.5 - (y0 + y1) / 2) * 2 * dist * tan; // a parte do corpo fica no meio da faixa livre
  } else {
    // corpo inteiro: no celular ele cabe na faixa livre, com os pés logo acima do texto
    if (narrow) dist = Math.max(3.2, ALTURA / (Math.max(0.15, y1 - y0) * 2 * tan));
    out.look.set(0, ((narrow ? y1 : s.feetW) - 0.5) * 2 * dist * tan, 0);
  }
  const half = dist * tan;
  out.dist = dist;
  out.yaw = s.yaw * RAD;
  out.pitch = s.pitch * RAD;
  out.shift = (narrow ? 0 : s.shift) * 2 * half * camera.aspect;
  return out;
}
const shot = () => ({ look: new THREE.Vector3(0, 0.5, 0), dist: 6, yaw: 0, pitch: 0, shift: 0 });
const A = shot(), B = shot(), cam = shot();
const NUMS = ["dist", "yaw", "pitch", "shift"];
let first = true;

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  const pos = window.__pos || 0;
  if (!mixer) return;

  // postura contínua: a energia anda devagar até o valor novo (a melhora aparece aos poucos)
  Enow += (E - Enow) * (1 - Math.exp(-dt * 1.5));
  play(Enow >= 0.62 ? "run" : "walk");
  const speed = lerp(0.8, 1, sm(0.15, 0.6, Enow));
  mixer.update(dt * speed * (reduce ? 0.5 : 1));
  if (add.sad_pose) add.sad_pose.setEffectiveWeight(0.55 * (1 - sm(0.2, 0.55, Enow)));
  if (head) head.rotation.x += lerp(0.22, -0.06, sm(0.15, 0.85, Enow));
  travelled += dt * (Enow >= 0.62 ? 3.2 : lerp(0.7, 1.3, sm(0.15, 0.6, Enow))) * (reduce ? 0.5 : 1);
  ground.material.uniforms.uOff.value.set(travelled * Math.sin(FACING), -travelled * Math.cos(FACING));

  // alvo da câmera: ponto médio fixo; só muda (devagar) quando ele troca de andar para correr
  const alvo = meio[current === base.run ? "run" : "walk"] || {};
  for (const n of Object.keys(alvo)) {
    if (!smoothBone[n]) smoothBone[n] = alvo[n].clone();
    else smoothBone[n].lerp(alvo[n], 1 - Math.exp(-dt * 3));
  }

  // câmera entre os dois capítulos vizinhos, conforme o passo da rolagem
  const a = Math.floor(pos), b = Math.min(SHOTS.length - 1, a + 1), f = pos - a;
  shotFor(a, A); shotFor(b, B);
  const k = first ? 1 : 1 - Math.exp(-dt * 9);
  first = false;
  // interpola o ângulo (e não a posição): a câmera dá a volta no corpo sem atravessar ele
  cam.look.lerp(tmp.copy(A.look).lerp(B.look, f), k);
  NUMS.forEach((n) => (cam[n] = lerp(cam[n], lerp(A[n], B[n], f), k)));
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch);
  const lx = cam.look.x - cam.shift * cy, lz = cam.look.z + cam.shift * sy; // desloca para o lado da tela
  camera.position.set(lx + cam.dist * cp * sy, Math.max(0.06, cam.look.y + cam.dist * Math.sin(cam.pitch)), lz + cam.dist * cp * cy);
  camera.lookAt(lx, cam.look.y, lz);

  // anel de foco na parte do corpo do capítulo mais perto
  const near = Math.round(pos), s = shotOf(near);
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
