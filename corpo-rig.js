// Dá esqueleto ao corpo esculpido (corpo.glb, pose neutra, sem rig) usando o esqueleto do X Bot (Mixamo).
// 1. clona o X Bot e escala para a altura do corpo;
// 2. dobra braços e pernas do esqueleto até coincidirem com os do corpo (punho e tornozelo medidos na malha);
// 3. essa pose vira a pose de ligação; cada vértice é puxado pelos 3 ossos mais próximos (peso pela distância);
// 4. as animações do X Bot (walk, run, sad_pose...) passam a mover o corpo novo.
import * as THREE from "three";
import { clone as skClone } from "three/addons/utils/SkeletonUtils.js";

const nome = (b) => b.name.replace(/^mixamorig:?/, "");
const SEG = [
  ["Hips", "Spine"], ["Spine", "Spine1"], ["Spine1", "Spine2"], ["Spine2", "Neck"], ["Neck", "Head"], ["Head", "HeadTop_End"],
  ...["Left", "Right"].flatMap((s) => [
    [s + "Shoulder", s + "Arm"], [s + "Arm", s + "ForeArm"], [s + "ForeArm", s + "Hand"], [s + "Hand", s + "HandMiddle1", 1.6],
    [s + "UpLeg", s + "Leg"], [s + "Leg", s + "Foot"], [s + "Foot", s + "ToeBase"], [s + "ToeBase", s + "Toe_End"],
  ]),
];

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
function mirar(root, b, c, alvo) {
  root.updateMatrixWorld(true);
  const bp = b.getWorldPosition(new THREE.Vector3()), cp = c.getWorldPosition(new THREE.Vector3());
  const d = cp.sub(bp).normalize(), t = alvo.clone().sub(bp).normalize();
  const qd = new THREE.Quaternion().setFromUnitVectors(d, t);
  const wq = b.getWorldQuaternion(new THREE.Quaternion());
  const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  b.quaternion.copy(pq.multiply(qd.multiply(wq)));
  root.updateMatrixWorld(true);
}

// Os clipes da Mixamo também gravam a posição de cada osso: isso devolveria o esqueleto às medidas do X Bot.
// Fica só a rotação (e a posição do quadril, que faz o corpo subir e descer no passo).
export function soRotacao(clip) {
  const c = clip.clone();
  c.tracks = c.tracks.filter((t) => t.name.endsWith(".quaternion") || /Hips\.position$/.test(t.name));
  return c;
}

export function riggar(corpoG, xbotG, material, opcoes = {}) {
  const root = skClone(xbotG.scene);
  let skel = null;
  root.traverse((o) => { if (o.isSkinnedMesh) { o.visible = false; skel = skel || o.skeleton; } });
  const B = {};
  root.traverse((o) => { if (o.isBone) B[nome(o)] = o; });
  const W = (n) => B[n].getWorldPosition(new THREE.Vector3());

  let geo = null;
  corpoG.scene.traverse((o) => { if (o.isMesh && !geo) geo = o.geometry.clone(); });
  geo.computeBoundingBox();
  const H = geo.boundingBox.max.y;
  const P = geo.attributes.position, n = P.count;

  // escala: topo da cabeça do esqueleto = topo da cabeça do corpo
  root.updateMatrixWorld(true);
  const s = H / W("HeadTop_End").y;
  root.scale.multiplyScalar(s);
  root.updateMatrixWorld(true);

  // guarda a pose original do X Bot para medir depois quanto a perna encurtou
  const orig = new Map(); root.traverse((o) => { if (o.isBone) orig.set(o, o.quaternion.clone()); });
  const peOrig = W("LeftFoot").y;

  // marcos medidos na malha (esquerda = +X, frente = +Z)
  const k = H / 1.8;
  // centro de uma fatia horizontal de um lado do corpo
  const fatia = (sg, y, dy, maxX = 0.2 * k) => { const c = new THREE.Vector3(); let m = 0; for (let i = 0; i < n; i++) if (sg * P.getX(i) > 0.004 && sg * P.getX(i) < maxX && Math.abs(P.getY(i) - y) < dy) { c.add(v1.fromBufferAttribute(P, i)); m++; } return m ? c.divideScalar(m) : null; };
  // virilha: a menor altura em que as duas pernas viram um pedaço só de malha (coxas grossas se encostam, mas não dividem vértices)
  const pertoDe = (alvo) => { let ini = -1, dmin = 9; for (let i = 0; i < n; i++) { const d = v1.fromBufferAttribute(P, i).distanceTo(alvo); if (d < dmin) { dmin = d; ini = i; } } return ini; };
  const pesL = pertoDe(new THREE.Vector3(0.08 * k, 0.05 * k, 0)), pesR = pertoDe(new THREE.Vector3(-0.08 * k, 0.05 * k, 0));
  const ligadas = (corte) => {
    const idx = geo.index.array, viz = Array.from({ length: n }, () => []);
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + (e + 1) % 3]; if (P.getY(a) < corte && P.getY(b) < corte) { viz[a].push(b); viz[b].push(a); } }
    const vis = new Uint8Array(n), fila = [pesL]; vis[pesL] = 1;
    while (fila.length) { const a = fila.pop(); if (a === pesR) return true; for (const b of viz[a]) if (!vis[b]) { vis[b] = 1; fila.push(b); } }
    return false;
  };
  let lo = 0.4 * k, hi = 1.15 * k;
  for (let it = 0; it < 10; it++) { const m = (lo + hi) / 2; if (ligadas(m)) hi = m; else lo = m; }
  const virilha = lo;
  const comp = (a, b) => W(b).distanceTo(W(a));
  const ajustaComp = (a, b, L) => { const c = B[b]; c.position.multiplyScalar(L / comp(a, b)); root.updateMatrixWorld(true); };
  const marcos = { virilha };
  for (const [lado, sg] of [["Left", 1], ["Right", -1]]) {
    // perna: quadril, joelho, tornozelo, ponta do pé
    const coxa = fatia(sg, virilha - 0.05 * k, 0.02 * k);
    const quadril = new THREE.Vector3(coxa.x * 0.85, virilha + 0.06 * k, coxa.z);
    const torn = fatia(sg, 0.1 * k, 0.012 * k);
    const joelho = fatia(sg, torn.y + 0.5 * (quadril.y - torn.y), 0.015 * k);
    let ponta = null; for (let i = 0; i < n; i++) if (sg * P.getX(i) > 0.004 && P.getY(i) < 0.05 * k && (!ponta || P.getZ(i) > ponta.z)) ponta = v1.fromBufferAttribute(P, i).clone();
    const bola = ponta.clone(); bola.z -= 0.06 * k; bola.y = 0.03 * k;
    B[lado + "UpLeg"].position.copy(B.Hips.worldToLocal(quadril.clone())); root.updateMatrixWorld(true);
    mirar(root, B[lado + "UpLeg"], B[lado + "Leg"], joelho); ajustaComp(lado + "UpLeg", lado + "Leg", quadril.distanceTo(joelho));
    mirar(root, B[lado + "Leg"], B[lado + "Foot"], torn); ajustaComp(lado + "Leg", lado + "Foot", joelho.distanceTo(torn));
    mirar(root, B[lado + "Foot"], B[lado + "ToeBase"], bola); ajustaComp(lado + "Foot", lado + "ToeBase", torn.distanceTo(bola));
    mirar(root, B[lado + "ToeBase"], B[lado + "Toe_End"], ponta); ajustaComp(lado + "ToeBase", lado + "Toe_End", bola.distanceTo(ponta));

    // braço: punho = parte mais baixa do braço (o ponto mais de fora entre a cintura e o peito)
    let mx = 0;
    for (let i = 0; i < n; i++) { const y = P.getY(i); if (y > 0.55 * k && y < 1.25 * k) mx = Math.max(mx, sg * P.getX(i)); }
    const lat = []; let ymin = 9;
    for (let i = 0; i < n; i++) { const y = P.getY(i); if (y > 0.5 * k && y < 1.25 * k && sg * P.getX(i) > mx - 0.09) { lat.push(i); ymin = Math.min(ymin, y); } }
    const punho = new THREE.Vector3(); let c = 0;
    for (const i of lat) if (P.getY(i) < ymin + 0.12) { punho.add(v1.fromBufferAttribute(P, i)); c++; }
    punho.divideScalar(c || 1);
    const pulso = punho.clone().add(new THREE.Vector3(0, 0.05 * k, 0));
    const ombro = W(lado + "Arm");
    const razao = comp(lado + "Arm", lado + "ForeArm") / (comp(lado + "Arm", lado + "ForeArm") + comp(lado + "ForeArm", lado + "Hand"));
    const total = ombro.distanceTo(pulso);
    mirar(root, B[lado + "Arm"], B[lado + "ForeArm"], pulso); ajustaComp(lado + "Arm", lado + "ForeArm", total * razao);
    mirar(root, B[lado + "ForeArm"], B[lado + "Hand"], pulso); ajustaComp(lado + "ForeArm", lado + "Hand", W(lado + "ForeArm").distanceTo(pulso));
    mirar(root, B[lado + "Hand"], B[lado + "HandMiddle1"], punho.clone().add(new THREE.Vector3(0, -0.03 * k, 0)));
    marcos[lado] = { quadril, joelho, torn, ponta, punho };
  }

  // pesos: 3 ossos mais próximos (distância ao segmento osso → filho)
  const segs = SEG.filter(([a, b]) => B[a] && B[b]).map(([a, b, ext = 1]) => {
    const A = W(a), Bp = W(b), D = Bp.clone().sub(A).multiplyScalar(ext);
    const lado = a.startsWith("Left") ? 1 : a.startsWith("Right") ? -1 : 0;
    const membro = /UpLeg|Leg|Foot|Toe/.test(a) ? "perna" : /Arm|ForeArm|Hand/.test(a) && !/Shoulder/.test(a) ? "braco" : /Shoulder/.test(a) ? "ombro" : "tronco";
    return { nome: a, bone: B[a], A, D, L2: D.lengthSq(), lado, membro };
  });
  const bones = skel.bones;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const p = new THREE.Vector3(), tmp = new THREE.Vector3();
  // cada perna, abaixo da virilha, é um pedaço de malha separado: o lado vem da ligação dos vértices, não do X
  const ladoPerna = new Int8Array(n);
  {
    const corte = virilha - 0.005 * k, idx = geo.index.array, viz = Array.from({ length: n }, () => []);
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + (e + 1) % 3]; if (P.getY(a) < corte && P.getY(b) < corte) { viz[a].push(b); viz[b].push(a); } }
    for (const [lado, sg] of [["Left", 1], ["Right", -1]]) {
      const alvo = marcos[lado].torn; let ini = -1, dmin = 9;
      for (let i = 0; i < n; i++) { const d = v1.fromBufferAttribute(P, i).distanceTo(alvo); if (d < dmin) { dmin = d; ini = i; } }
      const fila = [ini]; ladoPerna[ini] = sg;
      while (fila.length) { const a = fila.pop(); for (const b of viz[a]) if (!ladoPerna[b]) { ladoPerna[b] = sg; fila.push(b); } }
    }
  }
  // o mesmo para os braços: abaixo da axila, braço e tronco não se tocam
  const ladoBraco = new Int8Array(n);
  // desce até achar um corte em que o braço já está solto do tronco
  let axila = Math.min(W("LeftArm").y, W("RightArm").y) - 0.12 * k;
  for (let tentativa = 0; tentativa < 14; tentativa++, axila -= 0.02 * k) {
    ladoBraco.fill(0);
    const idx = geo.index.array, viz = Array.from({ length: n }, () => []);
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + (e + 1) % 3]; if (P.getY(a) < axila && P.getY(b) < axila) { viz[a].push(b); viz[b].push(a); } }
    let ok = true;
    for (const [lado, sg] of [["Left", 1], ["Right", -1]]) {
      const alvo = marcos[lado].punho; let ini = -1, dmin = 9;
      for (let i = 0; i < n; i++) { const d = v1.fromBufferAttribute(P, i).distanceTo(alvo); if (d < dmin) { dmin = d; ini = i; } }
      const fila = [ini]; ladoBraco[ini] = sg; let cont = 1;
      while (fila.length) { const a = fila.pop(); for (const b of viz[a]) if (!ladoBraco[b]) { ladoBraco[b] = sg; fila.push(b); cont++; } }
      marcos[lado].bracoVert = cont;
      if (cont > n * 0.1) ok = false; // ainda encostado no tronco
    }
    marcos.axila = axila;
    if (ok) break;
    if (tentativa === 13) ladoBraco.fill(0);
  }
  const noBraco = (sg) => { const t = tmp.copy(p).sub(sg.A).dot(sg.D) / sg.L2; if (t < 0.08) return false; const pr = tmp.copy(sg.A).addScaledVector(sg.D, Math.min(1, t)); return pr.distanceTo(p) < 0.075 * k; };
  const segDist = (sg) => { const t = Math.max(0, Math.min(1, tmp.copy(p).sub(sg.A).dot(sg.D) / sg.L2)); return tmp.copy(sg.A).addScaledVector(sg.D, t).distanceTo(p); };
  const melhores = [];
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(P, i);
    melhores.length = 0;
    const lp = ladoPerna[i], lb = ladoBraco[i];
    const quadY = lp ? marcos[lp > 0 ? "Left" : "Right"].quadril.y : 0;
    let perto = null, dp = 9;
    for (const sg of segs) {
      // osso da esquerda não puxa vértice da direita (pernas e braços colados viram membrana na corrida)
      if (sg.lado && sg.lado * (lp || p.x) < -0.004) continue;
      if (lp) {
        // perna: só os ossos dela; o quadril entra só na faixa da articulação
        if (sg.membro !== "perna" && !(sg.nome === "Hips" && p.y > quadY - 0.05 * k)) continue;
      } else if (lb) {
        // braço abaixo da axila: só os ossos do braço
        if (sg.membro !== "braco" || sg.lado !== lb) continue;
      } else {
        // tronco: braço só no músculo do braço (ao longo do úmero e dentro do raio dele); coxa só logo acima da articulação
        if (sg.membro === "braco" && (p.y < axila || sg.nome.endsWith("ForeArm") || sg.nome.endsWith("Hand") || !noBraco(sg))) continue;
        if (sg.membro === "perna" && (!sg.nome.endsWith("UpLeg") || p.y > marcos[sg.lado > 0 ? "Left" : "Right"].quadril.y + 0.03 * k)) continue;
      }
      const d = segDist(sg);
      if (d < dp) { dp = d; perto = sg; }
      melhores.push([d, sg.bone, sg]);
    }
    // ombro (acima da axila): depois que o osso mais perto é do braço, só ossos do mesmo braço (e o ombro) puxam
    if (!lp && !lb && perto && perto.membro === "braco") {
      for (let m = melhores.length - 1; m >= 0; m--) { const sg = melhores[m][2]; if (sg.lado !== perto.lado || (sg.membro !== "braco" && sg.membro !== "ombro")) melhores.splice(m, 1); }
    }
    while (melhores.length < 3) melhores.push([9, melhores[0][1], null]);
    melhores.sort((a, b) => a[0] - b[0]);
    const d0 = melhores[0][0] + 1e-4;
    let soma = 0;
    for (let k = 0; k < 3; k++) {
      const [d, bone] = melhores[k];
      const w = d > d0 * 1.8 + 0.01 ? 0 : 1 / Math.pow(d + 0.01, 4);
      si[i * 4 + k] = bones.indexOf(bone); sw[i * 4 + k] = w; soma += w;
    }
    for (let k = 0; k < 3; k++) sw[i * 4 + k] /= soma;
  }

  // suaviza os pesos pela malha: a fronteira entre dois ossos vira uma faixa de transição (sem rasgo na junta).
  // Pernas abaixo da virilha e braços abaixo da axila não dividem vértices com o resto, então não se misturam.
  {
    const usados = [...new Set(si)].filter((b, j) => true);
    const col = new Map(usados.map((b, j) => [b, j])), nb = usados.length;
    let w = new Float32Array(n * nb);
    for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) if (sw[i * 4 + q] > 0) w[i * nb + col.get(si[i * 4 + q])] += sw[i * 4 + q];
    const idx = geo.index.array, viz = Array.from({ length: n }, () => new Set());
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + (e + 1) % 3]; viz[a].add(b); viz[b].add(a); }
    const vl = viz.map((s) => [...s]);
    let w2 = new Float32Array(n * nb);
    for (let it = 0; it < (opcoes.suavizar ?? 14); it++) {
      for (let i = 0; i < n; i++) {
        const L = vl[i], base = i * nb;
        for (let c = 0; c < nb; c++) w2[base + c] = w[base + c] * 0.5;
        if (!L.length) { for (let c = 0; c < nb; c++) w2[base + c] = w[base + c]; continue; }
        const f = 0.5 / L.length;
        for (const j of L) { const bj = j * nb; for (let c = 0; c < nb; c++) w2[base + c] += w[bj + c] * f; }
      }
      [w, w2] = [w2, w];
    }
    // 4 maiores por vértice
    for (let i = 0; i < n; i++) {
      const base = i * nb, top = [];
      for (let c = 0; c < nb; c++) if (w[base + c] > 0.01) top.push([w[base + c], c]);
      top.sort((a, b) => b[0] - a[0]);
      let soma = 0;
      for (let q = 0; q < 4; q++) { const t = top[q]; si[i * 4 + q] = t ? usados[t[1]] : 0; sw[i * 4 + q] = t ? t[0] : 0; soma += t ? t[0] : 0; }
      for (let q = 0; q < 4; q++) sw[i * 4 + q] /= soma || 1;
    }
  }
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  geo.computeVertexNormals();

  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.name = "corpo";
  mesh.frustumCulled = false;
  mesh.scale.setScalar(1 / s); // a malha já está em metros; o root está escalado
  root.add(mesh);
  root.updateMatrixWorld(true);
  const sk = new THREE.Skeleton(bones);
  sk.calculateInverses(); // a pose ajustada vira a pose de ligação
  mesh.bind(sk, mesh.matrixWorld);

  // pernas mais curtas que as do X Bot: as animações levantariam o pé do chão. Mede na pose original e desce o corpo.
  const bindQ = new Map(); root.traverse((o) => { if (o.isBone) bindQ.set(o, o.quaternion.clone()); });
  orig.forEach((q, b) => b.quaternion.copy(q)); root.updateMatrixWorld(true);
  const piso = W("LeftFoot").y - peOrig;
  bindQ.forEach((q, b) => b.quaternion.copy(q)); root.updateMatrixWorld(true);
  root.position.y -= piso;
  marcos.piso = piso;
  return { root, mesh, bones: B, marcos };
}
