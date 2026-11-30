// Painel da Vida — "corpo": a sala, o mergulho no quadro e o boneco correndo, ligados ao mesmo banco do painel.
// Mesma conta (Supabase), mesma tabela `docs`, mesmas coleções:
//   tarefas  {titulo, data, hora, periodo, area, feito, criado}  ← card "hoje" da sala
//   planos   {titulo, horizonte, periodo, alvo, atual, unidade, status, area, auto, passos, criado}  ← metas do painel
//   metas    {meta, atual, alvo, unidade, mes, ordem}          ← metas antigas (o painel passa pra "planos" ao editar)
//   treinos  {data, ...}                                       ← treino registrado no dia marca "treinar" sozinho
// Campo novo nas metas: `corpo` (mente, folego, energia, maos, recuperacao). O `area` do painel
// (Carreira e negócio, Saúde e corpo…) não é tocado; sem `corpo`, a parte sai da área.
// Coleções novas (só desta tela):
//   habitos_feitos/AAAA-MM-DD  {data, itens: {planejar: {hora}, ...}}
//   habito_fotos/AAAA-MM-DD_id {data, habito, foto}            ← foto pequena (cabe no limite de 64 KB por registro)
//   config/desafio             {inicio, tentativas: [], quebra}
// ?demo abre com dados de exemplo, sem conta e sem gravar nada.
const $ = (s, el = document) => el.querySelector(s);
const U = (id, w) => `https://images.unsplash.com/${id}?w=${w}&q=80&auto=format&fit=crop`;
const SRCSET = (id) => [1280, 1920, 2880, 3840].map((w) => `${U(id, w)} ${w}w`).join(", ");
const ICON = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.3" r="3.4"/></svg>',
};
const PHOTO = { room: "photo-1675162113699-9ac46c409a8b", sky: "photo-1531147646552-1eec68116469" };
const DEMO = new URLSearchParams(location.search).has("demo");
// dentro da aba Corpo do painel (iframe): sem o link de volta, links abrem fora da moldura
const EMBED = new URLSearchParams(location.search).has("embed") || window.top !== window.self;
if (EMBED) {
  document.documentElement.classList.add("embed");
  document.querySelectorAll(".gate a, #toPanel").forEach((a) => (a.target = "_top"));
}

/* ---------- os 5 não-negociáveis e a parte do corpo de cada um ---------- */
const HABITS = [
  { id: "planejar", name: "planejar o dia", sub: "3 prioridades no papel, antes do celular", time: "06:30" },
  { id: "treinar", name: "treinar 45 min", sub: "academia, corrida ou casa", time: "07:00" },
  { id: "comer", name: "comer limpo", sub: "comida de verdade, zero açúcar", time: "12:00" },
  { id: "ler", name: "ler 10 páginas", sub: "livro de papel, sem tela", time: "21:30" },
  { id: "dormir", name: "dormir até as 23h", sub: "celular fora do quarto", time: "23:00" },
];
const H = Object.fromEntries(HABITS.map((h) => [h.id, h]));
// mesma ordem dos SHOTS do corpo-avatar.js
const PARTS = [
  { key: "mente", label: "mente", part: "cabeça", habit: "ler", title: "como anda<em>tua cabeça.</em>" },
  { key: "folego", label: "fôlego", part: "peito", habit: "treinar", title: "quanto ar<em>tu tem.</em>" },
  { key: "energia", label: "energia", part: "barriga", habit: "comer", title: "o que<em>te abastece.</em>" },
  { key: "maos", label: "mãos", part: "mãos", habit: "planejar", title: "o que tuas mãos<em>constroem.</em>" },
  { key: "recuperacao", label: "recuperação", part: "pernas", habit: "dormir", title: "o corpo<em>se refaz dormindo.</em>" },
];
const P = Object.fromEntries(PARTS.map((p) => [p.key, p]));

const dayKey = (d = new Date()) => d.toLocaleDateString("sv-SE");
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const HOJE = () => dayKey();

/* ---------- dados (vêm do banco do painel) ---------- */
let banco = null;
const D = { tarefas: [], planos: [], metasAnt: [], metas: [], treinos: [], feitos: new Map(), fotos: new Map(), desafio: undefined, perfil: null, pronto: false };
// área do painel → parte do corpo (só quando a meta ainda não tem `corpo`) e o caminho de volta para metas novas
const PARTE_DA_AREA = { "Saúde e corpo": "folego", "Estudo": "mente", "Carreira e negócio": "maos", "Dinheiro": "maos", "Pessoal": "maos", "Relacionamentos": "maos", "Experiências": "recuperacao" };
const AREA_DA_PARTE = { mente: "Estudo", folego: "Saúde e corpo", energia: "Saúde e corpo", maos: "Carreira e negócio", recuperacao: "Saúde e corpo" };
const areaDe = (g) => (P[g.corpo] ? g.corpo : PARTE_DA_AREA[g.area] || "maos");
const nomeDe = (g) => g.titulo || g.meta || "meta sem nome";
// metas ativas, com as mesmas regras de período do painel (semana, mês, ano e longo prazo)
const segundaDe = (k) => { const d = new Date(k + "T12:00:00"); return dayKey(addDays(d, -((d.getDay() + 6) % 7))); };
const periodoAtual = (hz) => { const h = HOJE(); return hz === "semana" ? segundaDe(h) : hz === "mes" ? h.slice(0, 7) : hz === "ano" ? h.slice(0, 4) : ""; };
const HZ_ORDEM = { semana: 0, mes: 1, ano: 2, longo: 3 };
const HZ_NOME = { semana: "semana", mes: "mês", ano: "ano", longo: "longo prazo" };
function juntarMetas() {
  const hzP = (p) => (HZ_ORDEM[p.horizonte] != null ? p.horizonte : /^\d{4}$/.test(p.horizonte || "") ? "ano" : p.horizonte ? "longo" : "ano");
  const perP = (p, hz) => (hz === "longo" ? "" : p.periodo || (hz === "mes" ? p.mes || HOJE().slice(0, 7) : /^\d{4}$/.test(p.horizonte || "") ? p.horizonte : HOJE().slice(0, 4)));
  const todas = [
    ...D.planos.map((p) => ({ ...p, _col: "planos" })),
    ...D.metasAnt.map((m) => ({ ...m, titulo: m.meta, _col: "metas", criado: m.ordem })),
  ].map((g) => { const hz = hzP(g); return { ...g, _hz: hz, _per: perP(g, hz) }; });
  D.metas = todas.filter((g) => g.status !== "Concluído" && (g._hz === "longo" || g._per === periodoAtual(g._hz)));
}
const itensDo = (k) => (D.feitos.get(k) || {}).itens || {};
const treinoNo = (k) => D.treinos.some((t) => t.data === k);
function habitInfo(k, id) {
  const it = itensDo(k)[id];
  if (it) return { hora: it.hora, foto: D.fotos.get(`${k}_${id}`)?.foto || null };
  if (id === "treinar" && treinoNo(k)) return { hora: "treino registrado", viaTreino: true, foto: D.fotos.get(`${k}_${id}`)?.foto || null };
  return null;
}
const dayDone = (k) => HABITS.every((h) => habitInfo(k, h.id));

async function write(fn, ok) {
  try { await fn(banco); if (ok) toast(ok); return true; }
  catch (e) { console.error(e); toast(e && e.code === "sessao" ? "a sessão expirou. entra de novo no painel." : "não salvou. confere a internet."); return false; }
}

/* ---------- capítulos ---------- */
const CH = [
  { key: "sala", name: "sala" },
  { key: "voce", name: "você", kicker: "energia · teus dados ao vivo", title: "como tu tá<em>indo.</em>",
    desc: "ele corre no ritmo da tua semana. cada dia cumprido endireita a postura e levanta a cabeça." },
  ...PARTS.map((p) => ({ key: p.key, name: p.label, part: p, kicker: `${p.label} · ${p.part}`, title: p.title, desc: H[p.habit].name + ". " + H[p.habit].sub + "." })),
  { key: "desafio", name: "desafio", kicker: "constância · 21 dias", title: "a regra<em>é a regra.</em>", desc: "os cinco, todo dia. faltou um, volta pro dia 1." },
];
const LAST = CH.length - 1;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

$("#partChaps").innerHTML = PARTS.map((p, i) => {
  const h = H[p.habit];
  return `<section class="chap" data-ch="${i + 2}" aria-labelledby="t-${p.key}">
    <div class="card card-part" data-part="${p.key}">
      <p class="micro part-top"><span>${p.label} · ${p.part}</span><span>${h.time}</span></p>
      <h2 class="habit-name" id="t-${p.key}">${h.name}</h2>
      <p class="habit-state"></p>
      <div class="habit-actions">
        <button class="btn" data-act="toggle" data-id="${h.id}"></button>
        <button class="btn ghost snap" data-act="photo" data-id="${h.id}" hidden>${ICON.camera}</button>
      </div>
      <p class="micro sub-label">esta semana</p>
      <div class="week"></div>
      <p class="micro sub-label">metas de ${p.label}</p>
      <ul class="part-goals goals"></ul>
    </div>
  </section>`;
}).join("");
$("#gArea").innerHTML = PARTS.map((p) => `<option value="${p.key}">${p.label} (${p.part})</option>`).join("");
$("#gArea").value = "maos";

$("#roomPhoto").srcset = SRCSET(PHOTO.room); $("#roomPhoto").sizes = "100vw"; $("#roomPhoto").src = U(PHOTO.room, 1920);
$("#paintingPhoto").srcset = SRCSET(PHOTO.sky); $("#paintingPhoto").sizes = "100vw"; $("#paintingPhoto").src = U(PHOTO.sky, 1920);
const chapEl = [...document.querySelectorAll(".chap")].sort((a, b) => a.dataset.ch - b.dataset.ch);
let cardInfo = [];

/* ---------- sala ---------- */
function renderRoom() {
  const now = new Date(), h = now.getHours();
  const nome = (D.perfil && D.perfil.nome) || "Leo";
  $("#greet").textContent = (h < 5 ? "boa madrugada" : h < 12 ? "bom dia" : h < 18 ? "boa tarde" : "boa noite");
  $(".room-sub").lastChild.textContent = `, ${nome}.${DEMO ? " (exemplo)" : ""}`;
  $("#heroDate").textContent = now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
}

// apagar em dois toques (os dados são reais): o 1º arma, o 2º apaga
function armed(btn) {
  if (btn.classList.contains("armed")) return true;
  btn.classList.add("armed"); const old = btn.innerHTML; btn.textContent = "apagar?";
  setTimeout(() => { if (btn.isConnected) { btn.classList.remove("armed"); btn.innerHTML = old; } }, 3000);
  return false;
}

/* ---------- metas ---------- */
const fmt = (n) => (Number.isInteger(n) ? String(n) : (+n).toFixed(1).replace(".", ","));
const passoDe = (g) => (g.unidade === "reais" ? 100 : 1);
const metasOrdenadas = () => D.metas.slice().sort((a, b) => HZ_ORDEM[a._hz] - HZ_ORDEM[b._hz] || (a.criado || 0) - (b.criado || 0));
function goalLi(g, inRoom) {
  const temAlvo = g.alvo > 0;
  const atual = +g.atual || 0;
  const pct = temAlvo ? Math.min(100, (atual / g.alvo) * 100) : 0;
  const passos = (g.passos || []).length ? `${g.passos.filter((x) => x.feito).length}/${g.passos.length} passos` : "";
  const num = g.auto ? `conta sozinha no painel` : temAlvo ? `<b>${fmt(atual)}</b> de ${fmt(g.alvo)} <span class="unit"></span> · ${Math.round(pct)}%` : passos || `<b>${fmt(atual)}</b> <span class="unit"></span>`;
  return `<li class="goal" data-gid="${g.id}">
    <div class="goal-top">
      <div><p class="goal-name"></p>
        <p class="goal-num">${inRoom ? `<button class="chip" data-garea="${g.id}"></button>` : ""}<span class="dim">${HZ_NOME[g._hz]} · </span>${num}</p></div>
      <div class="goal-btns">
        ${g.auto ? "" : `<button class="bump" data-bump="${g.id}" ${temAlvo && atual >= g.alvo ? "disabled" : ""}>${ICON.plus}</button>`}
        ${inRoom ? `<button class="del" data-gdel="${g.id}">${ICON.x}</button>` : ""}
      </div>
    </div>
    ${temAlvo ? `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${g.alvo}" aria-valuenow="${atual}"><i style="width:${pct}%"></i></div>` : ""}
  </li>`;
}
function fillGoalText(list) {
  list.querySelectorAll(".goal").forEach((li) => {
    const g = D.metas.find((x) => x.id === li.dataset.gid);
    const nome = nomeDe(g);
    li.querySelector(".goal-name").textContent = nome; // texto do usuário entra como texto puro
    const un = li.querySelector(".unit"); if (un) un.textContent = g.unidade || "";
    li.querySelector(".bump")?.setAttribute("aria-label", `Avançar ${passoDe(g)} em ${nome}`);
    li.querySelector(".bar")?.setAttribute("aria-label", nome);
    const chip = li.querySelector(".chip");
    if (chip) { chip.textContent = P[areaDe(g)].label; chip.setAttribute("aria-label", `Parte do corpo de ${nome}: ${P[areaDe(g)].label}. Toque para trocar`); }
    li.querySelector(".del")?.setAttribute("aria-label", `Apagar meta: ${nome}`);
  });
}
function renderGoals() {
  const lista = metasOrdenadas();
  const comAlvo = lista.filter((g) => g.alvo > 0);
  $("#goalTally").innerHTML = lista.length ? (comAlvo.length ? `<b>${comAlvo.filter((g) => g.atual >= g.alvo).length}</b> de ${comAlvo.length}` : `<b>${lista.length}</b>`) : "";
  const room = $("#goals");
  if (room.querySelector(".armed")) { setTimeout(later, 3100); return; } // não some com o "apagar?" armado
  room.innerHTML = lista.length ? lista.map((g) => goalLi(g, true)).join("") : '<li class="empty">nenhuma meta ainda. cria a primeira aqui embaixo.</li>';
  fillGoalText(room);
  PARTS.forEach((p) => {
    const list = $(`.card-part[data-part="${p.key}"] .part-goals`);
    const mine = lista.filter((g) => areaDe(g) === p.key);
    list.innerHTML = mine.length ? mine.map((g) => goalLi(g, false)).join("") : `<li class="empty">nenhuma meta de ${p.label}. na sala, toca na etiqueta de uma meta pra trazer ela pra cá.</li>`;
    fillGoalText(list);
  });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-bump]");
  if (b) {
    const g = D.metas.find((x) => x.id === b.dataset.bump);
    const nv = (+g.atual || 0) + passoDe(g);
    g.atual = nv; renderGoals();
    write((db) => db.doc(`${g._col}/${g.id}`).update({ atual: nv }));
    if (g.alvo > 0 && nv >= g.alvo) toast(`meta batida: ${nomeDe(g)}`);
    return;
  }
  const a = e.target.closest("[data-garea]");
  if (a) {
    const g = D.metas.find((x) => x.id === a.dataset.garea);
    const i = PARTS.findIndex((p) => p.key === areaDe(g));
    const nova = PARTS[(i + 1) % PARTS.length].key;
    g.corpo = nova; renderGoals();
    write((db) => db.doc(`${g._col}/${g.id}`).update({ corpo: nova }));
    return;
  }
  const d = e.target.closest("[data-gdel]");
  if (d && armed(d)) {
    const g = D.metas.find((x) => x.id === d.dataset.gdel);
    write((db) => db.doc(`${g._col}/${g.id}`).delete(), `meta apagada: ${nomeDe(g).slice(0, 30)}`);
  }
});
$("#goalForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const meta = $("#gTitle").value.trim();
  const alvo = parseFloat(String($("#gMax").value).replace(",", "."));
  if (!meta || !(alvo > 0)) { toast("dá um nome e um total maior que zero"); return; }
  const corpo = $("#gArea").value;
  // meta nova vai para "planos" como meta do mês, igual às criadas no painel
  const doc = { titulo: meta.slice(0, 120), area: AREA_DA_PARTE[corpo], status: "Ativo", alvo, atual: 0, unidade: $("#gUnit").value.trim().slice(0, 24),
    criado: Date.now(), horizonte: "mes", periodo: HOJE().slice(0, 7), passos: [], corpo };
  e.target.reset(); $("#gArea").value = corpo;
  write((db) => db.collection("planos").doc().set(doc), `meta do mês criada em ${P[corpo].label}`);
});

/* ---------- tarefas de hoje ---------- */
const periodoAgora = () => { const h = new Date().getHours(); return h < 12 ? "Manhã" : h < 18 ? "Tarde" : "Noite"; };
function renderTasks() {
  const el = $("#tasks");
  if (el.querySelector(".armed")) { setTimeout(later, 3100); return; }
  const l = D.tarefas.filter((t) => t.data === HOJE()).sort((a, b) => (a.feito - b.feito) || (a.criado || 0) - (b.criado || 0));
  const done = l.filter((t) => t.feito).length;
  $("#taskTally").innerHTML = l.length ? `<b>${done}</b> de ${l.length}` : "";
  if (!l.length) { el.innerHTML = '<li class="empty">nada anotado pra hoje. escreve acima o que importa.</li>'; return; }
  el.innerHTML = l.map((t) => `<li class="task ${t.feito ? "done" : ""}" data-id="${t.id}">
      <button class="tick" data-task="toggle" aria-pressed="${!!t.feito}">${ICON.check}</button>
      <span class="txt"></span>
      <button class="del" data-task="del">${ICON.x}</button>
    </li>`).join("");
  el.querySelectorAll(".task").forEach((li) => {
    const t = l.find((x) => x.id === li.dataset.id);
    li.querySelector(".txt").textContent = t.titulo;
    li.querySelector(".tick").setAttribute("aria-label", `${t.feito ? "Desfazer" : "Concluir"}: ${t.titulo}`);
    li.querySelector(".del").setAttribute("aria-label", `Apagar: ${t.titulo}`);
  });
}
$("#tasks").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-task]");
  if (!btn) return;
  const t = D.tarefas.find((x) => x.id === btn.closest(".task").dataset.id);
  if (btn.dataset.task === "del") { if (armed(btn)) write((db) => db.doc("tarefas/" + t.id).delete(), "tarefa apagada"); return; }
  t.feito = !t.feito; renderTasks();
  write((db) => db.doc("tarefas/" + t.id).update({ feito: t.feito }));
});
$("#quickAdd").addEventListener("submit", (e) => {
  e.preventDefault();
  const titulo = $("#quickInput").value.trim();
  if (!titulo) return;
  $("#quickInput").value = "";
  const areas = (D.perfil && Array.isArray(D.perfil.areas) && D.perfil.areas.length) ? D.perfil.areas : ["Pessoal"];
  const doc = { titulo: titulo.slice(0, 160), data: HOJE(), hora: null, periodo: periodoAgora(), area: areas[0], feito: false, criado: Date.now() };
  write((db) => db.collection("tarefas").doc().set(doc), "anotado (também aparece no painel)");
});

/* ---------- hábitos: régua, cards das partes, semana ---------- */
let lastReason = "init";
const WD = ["d", "s", "t", "q", "q", "s", "s"];
function renderHabits() {
  const k = HOJE();
  $("#ruler").innerHTML = HABITS.map((h, i) => {
    const c = habitInfo(k, h.id);
    return `<li class="${c ? "done" : ""}"><button data-act="toggle" data-id="${h.id}" aria-pressed="${!!c}" aria-label="${c ? "Desfazer" : "Marcar feito"}: ${h.name}">
      <span class="pt"></span><span class="num">0${i + 1}</span><span class="lab">${h.id}</span></button></li>`;
  }).join("");
  const partDone = {};
  PARTS.forEach((p) => {
    const h = H[p.habit], c = habitInfo(k, h.id);
    partDone[p.key] = !!c;
    const card = $(`.card-part[data-part="${p.key}"]`);
    card.querySelector(".habit-state").textContent = c ? (c.viaTreino ? "feito: teu treino de hoje está no painel" : `feito às ${c.hora}`) : "ainda não, hoje.";
    const b = card.querySelector('[data-act="toggle"]');
    b.innerHTML = c ? `${ICON.x} desfazer` : `${ICON.check} marcar feito`;
    b.classList.toggle("ghost", !!c);
    b.setAttribute("aria-pressed", !!c);
    const snap = card.querySelector('[data-act="photo"]');
    snap.hidden = !c;
    snap.classList.toggle("has-photo", !!c?.foto);
    snap.style.backgroundImage = c?.foto ? `url('${c.foto}')` : "";
    snap.setAttribute("aria-label", c?.foto ? `Trocar foto: ${h.name}` : `Adicionar foto: ${h.name}`);
    let n = 0;
    card.querySelector(".week").innerHTML = [6, 5, 4, 3, 2, 1, 0].map((back) => {
      const d = addDays(new Date(), -back), on = !!habitInfo(dayKey(d), h.id);
      if (on) n++;
      return `<span class="${on ? "on" : ""} ${back === 0 ? "today" : ""}"><i></i>${WD[d.getDay()]}</span>`;
    }).join("");
    card.querySelector(".week").setAttribute("aria-label", `${h.name}: ${n} de 7 dias nesta semana`);
  });
  window.__partDone = partDone;
}
let pendingHabit = null;
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-act][data-id]");
  if (!btn) return;
  const id = btn.dataset.id, k = HOJE();
  if (btn.dataset.act === "toggle") {
    const info = habitInfo(k, id);
    if (info?.viaTreino && !itensDo(k)[id]) { toast("o treino de hoje já conta. pra desfazer, apaga o treino no painel."); return; }
    const itens = { ...itensDo(k) };
    if (itens[id]) { delete itens[id]; lastReason = "uncheck"; }
    else { itens[id] = { hora: new Date().toTimeString().slice(0, 5) }; lastReason = "check"; }
    D.feitos.set(k, { data: k, itens });
    renderAll();
    write((db) => db.doc("habitos_feitos/" + k).set({ data: k, itens }));
    if (itens[id]) {
      const left = HABITS.filter((h) => !habitInfo(k, h.id)).length;
      toast(left ? `feito. faltam ${left} pro dia contar` : "dia completo. +1 no desafio");
    }
  } else if (btn.dataset.act === "photo") {
    pendingHabit = id;
    $("#photoInput").click();
  }
});
$("#photoInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  const k = HOJE();
  if (!file || !pendingHabit || !habitInfo(k, pendingHabit)) return;
  try {
    const foto = await shrink(file);
    const id = `${k}_${pendingHabit}`;
    D.fotos.set(id, { data: k, habito: pendingHabit, foto });
    renderHabits();
    write((db) => db.doc("habito_fotos/" + id).set({ data: k, habito: pendingHabit, foto }), "foto guardada");
  } catch { toast("não deu pra ler essa imagem"); }
});
// foto pequena: cada registro do banco aceita até ~64 KB
function shrink(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(img.src);
      for (const [max, q] of [[420, 0.72], [340, 0.65], [260, 0.6]]) {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        const url = c.toDataURL("image/jpeg", q);
        if (url.length < 55000) return res(url);
      }
      rej(new Error("grande demais"));
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

/* ---------- desafio de 21 dias (regra: dia passado incompleto zera) ---------- */
let regraAplicada = false;
function aplicarRegra() {
  if (regraAplicada || !D.pronto) return;
  regraAplicada = true;
  const hoje = HOJE();
  if (!D.desafio) {
    // primeiro uso: o desafio começa hoje
    D.desafio = { inicio: hoje, tentativas: [] };
    write((db) => db.doc("config/desafio").set(D.desafio));
    return;
  }
  const ini = new Date(D.desafio.inicio + "T12:00:00");
  let n = 0;
  for (let i = 0; i < 21; i++) {
    const k = dayKey(addDays(ini, i));
    if (k >= hoje) return;
    if (!dayDone(k)) {
      const novo = { inicio: hoje, tentativas: [...(D.desafio.tentativas || []), { inicio: D.desafio.inicio, falhou: k, dias: n }], quebra: { em: hoje, falhou: k, dia: i + 1 } };
      D.desafio = novo;
      write((db) => db.doc("config/desafio").set(novo));
      setTimeout(() => toast("faltou um dia. o desafio zerou."), 1500);
      return;
    }
    n++;
  }
}
function renderStreak() {
  const hoje = HOJE();
  const des = D.desafio || { inicio: hoje, tentativas: [] };
  const start = new Date(des.inicio + "T12:00:00");
  let done = 0;
  const cells = [];
  for (let i = 0; i < 21; i++) {
    const k = dayKey(addDays(start, i));
    const ok = dayDone(k);
    if (ok) done++;
    cells.push(`<i class="${ok ? "done" : ""} ${k === hoje ? "today" : ""}">${i + 1}</i>`);
  }
  $("#days").innerHTML = cells.join("");
  $("#streakDay").textContent = done;
  const dayN = Math.floor((new Date(hoje + "T12:00:00") - start) / 864e5) + 1;
  let run = dayDone(hoje) ? 1 : 0;
  for (let d = addDays(new Date(), -1); dayKey(d) >= des.inicio && dayDone(dayKey(d)); d = addDays(d, -1)) run++;
  const best = Math.max(0, ...(des.tentativas || []).map((a) => a.dias));
  const broke = des.quebra && des.quebra.em === hoje ? des.quebra : null;
  const fmtD = (k) => new Date(k + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
  $("#streakFoot").innerHTML = broke
    ? `<span class="broke">quebrou no dia ${broke.dia} (${fmtD(broke.falhou)}). regra é regra: recomeçou hoje.</span>${best ? `melhor tentativa: ${best} dias.` : ""}`
    : dayN > 21 ? "<b>21 dias seguidos.</b> desafio concluído."
    : `dia ${dayN}, <b>${run} ${run === 1 ? "dia" : "dias"} seguidos</b>, faltam ${21 - dayN}.${best ? ` recorde: ${best}.` : ""}`;
  $("#weekBars").innerHTML = [6, 5, 4, 3, 2, 1, 0].map((back) => {
    const d = addDays(new Date(), -back), k = dayKey(d);
    const n = HABITS.filter((h) => habitInfo(k, h.id)).length;
    return `<span class="${back === 0 ? "today" : ""}" aria-label="${n} de 5"><i style="height:${(n / 5) * 100}%"></i>${WD[d.getDay()]}</span>`;
  }).join("");
  emitEnergy(run, broke, done, Math.min(dayN, 21));
}
function emitEnergy(run, broke, chDone, dayN) {
  const k = HOJE();
  const doneToday = HABITS.filter((h) => habitInfo(k, h.id)).length;
  let week = 0;
  for (let i = 1; i <= 7; i++) if (dayDone(dayKey(addDays(new Date(), -i)))) week++;
  let E = 0.4 * (doneToday / 5) + 0.35 * Math.min(run / 7, 1) + 0.25 * (week / 7);
  if (broke) E *= 0.6;
  const pct = Math.round(E * 100);
  const mood = E >= 0.62 ? "correndo de cabeça erguida" : E >= 0.33 ? "andando firme" : "andando cabisbaixo";
  $("#moodLine").textContent = `${mood} · energia ${pct}%`;
  const missing = HABITS.filter((h) => !habitInfo(k, h.id)).map((h) => h.id);
  $("#moodSub").textContent = broke ? "o desafio zerou hoje. fecha os 5 pra ele levantar a cabeça."
    : missing.length ? `pra ele acelerar: ${missing.join(", ")}` : "os 5 de hoje feitos";
  const tarefasHoje = D.tarefas.filter((t) => t.data === k);
  const row = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`;
  $("#stats").innerHTML = row("energia", `${pct}%`) + row("hoje", `${doneToday} de 5`) +
    row("sequência", `${run} ${run === 1 ? "dia" : "dias"}`) + row("7 dias", `${week} completos`) +
    row("tarefas", tarefasHoje.length ? `${tarefasHoje.filter((t) => t.feito).length} de ${tarefasHoje.length}` : "nenhuma") +
    row("desafio", `dia ${dayN} · ${chDone}/21`);
  const detail = { E, reason: lastReason };
  lastReason = "render";
  window.__energy = detail;
  dispatchEvent(new CustomEvent("pdv:energy", { detail }));
}

function renderAll() {
  if (!D.pronto) return;
  aplicarRegra();
  renderRoom(); renderHabits(); renderGoals(); renderTasks(); renderStreak();
}
let rq = 0;
const later = () => { if (!rq) rq = requestAnimationFrame(() => { rq = 0; renderAll(); }); };

let tt;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 2600); }

/* ---------- a sala e o mergulho no quadro ---------- */
const ROOM_RATIO = 3840 / 2414;
const FRAME = { x: 0.406, y: 0.223, w: 0.184, h: 0.413 };
let W = innerWidth, Hh = innerHeight, roomW, roomH, roomX, roomY;
function layoutRoom() {
  W = innerWidth; Hh = innerHeight;
  roomW = Math.max(W, Hh * ROOM_RATIO);
  roomH = roomW / ROOM_RATIO;
  roomX = (W - roomW) / 2;
  roomY = (Hh - roomH) / 2 + (W < 761 ? 0 : roomH * 0.04);
  $("#room").style.width = roomW + "px";
  $("#room").style.height = roomH + "px";
  measureCards();
}
function setDive(d) {
  const cx = (FRAME.x + FRAME.w / 2) * roomW, cy = (FRAME.y + FRAME.h / 2) * roomH;
  const s1 = Math.max(W / (FRAME.w * roomW), Hh / (FRAME.h * roomH)) * 1.04;
  const s = Math.pow(s1, d);
  const fx = lerp(roomX + cx, W / 2, d), fy = lerp(roomY + cy, Hh / 2, d);
  $("#room").style.transform = `translate3d(${fx - s * cx}px, ${fy - s * cy}px, 0) scale(${s})`;
}
function measureCards() {
  cardInfo = chapEl.map((sec) => [...sec.querySelectorAll(".card, .ruler, .ruler-foot, .room-center")].map((el) => {
    const prev = el.style.transform; el.style.transform = "none";
    const r = el.getBoundingClientRect();
    el.style.transform = prev;
    const side = el.classList.contains("room-left") ? -1 : el.classList.contains("room-right") ? 1 : 0;
    return { el, cx: r.left + r.width / 2, cy: r.top + r.height / 2, isCard: el.classList.contains("card"), side };
  }));
}

/* ---------- navegação: uma rolada = um capítulo ---------- */
let pos = 0, cur = 0, anim = null;
window.__pos = 0;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function go(n) {
  n = Math.max(0, Math.min(LAST, n));
  if (n === cur && !anim) return;
  const from = pos, dist = Math.abs(n - from);
  const dur = reduce ? 1 : (n === 0 || from < 1 ? 1700 : 1100) + Math.max(0, dist - 1) * 250;
  cur = n;
  anim = { from, to: n, t0: performance.now(), dur };
  document.activeElement?.blur?.();
}
function canScrollInside(el, dy) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) {
      if (dy > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0) return true;
    }
  }
  return false;
}
let quietUntil = 0;
addEventListener("wheel", (e) => {
  if (canScrollInside(e.target, e.deltaY)) return;
  e.preventDefault();
  if (!$("#loader").classList.contains("done")) return;
  const now = performance.now();
  // a inércia do touchpad continua mandando eventos: só conta uma rolada nova depois de um respiro
  if (anim || now < quietUntil) { quietUntil = now + 180; return; }
  if (Math.abs(e.deltaY) < 4) return;
  quietUntil = now + 180;
  go(cur + Math.sign(e.deltaY));
}, { passive: false });
let touchY = null;
addEventListener("touchstart", (e) => { touchY = canScrollInside(e.target, 1) || canScrollInside(e.target, -1) ? null : e.touches[0].clientY; }, { passive: true });
addEventListener("touchend", (e) => {
  if (touchY == null) return;
  const dy = touchY - e.changedTouches[0].clientY;
  if (Math.abs(dy) > 40 && !anim) go(cur + Math.sign(dy));
  touchY = null;
});
addEventListener("keydown", (e) => {
  if (e.target.closest("input, select, textarea")) return;
  if (["ArrowDown", "ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); if (!anim) go(cur + 1); }
  if (["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); if (!anim) go(cur - 1); }
  if (e.key === "Home") go(0);
  if (e.key === "End") go(LAST);
});

/* ---------- cada quadro ---------- */
let hudIdx = -1;
function frame(now) {
  if (anim) {
    const k = clamp((now - anim.t0) / anim.dur);
    pos = lerp(anim.from, anim.to, ease(k));
    if (k >= 1) { pos = anim.to; anim = null; quietUntil = now + 180; }
  }
  window.__pos = pos;
  const room = $("#room"), dots = $("#sceneDots");
  if (pos < 1) {
    room.style.visibility = "visible";
    setDive(smooth(0.1, 1, pos));
    room.style.filter = `brightness(${1 - 0.8 * smooth(0.72, 1, pos)})`;
  } else room.style.visibility = "hidden";
  const dOp = smooth(0.74, 1, pos);
  dots.style.opacity = dOp;
  dots.classList.toggle("on", dOp > 0);

  chapEl.forEach((sec, k) => {
    const a = clamp(Math.abs(pos - k) * 2.4);
    const vis = 1 - a;
    sec.classList.toggle("live", vis > 0.01);
    sec.style.opacity = vis;
    sec.inert = vis < 0.6;
    if (vis <= 0.01 || !cardInfo[k]) return;
    const src = k >= 2 && k <= 6 && window.__focusPt ? window.__focusPt : [W / 2, Hh * 0.45];
    const dir = pos > k ? -1 : 1;
    cardInfo[k].forEach(({ el, cx, cy, isCard, side }) => {
      if (side) { el.style.transform = `translate3d(${side * a * 140}px, 0, 0)`; el.style.filter = a > 0.02 ? `blur(${a * 8}px)` : "none"; return; }
      if (!isCard) { el.style.transform = `translateY(${a * 40 * dir}px)`; return; }
      el.style.transform = `translate3d(${(src[0] - cx) * a}px, ${(src[1] - cy) * a}px, 0) scale(${lerp(1, 0.2, a)})`;
      el.style.filter = a > 0.02 ? `blur(${a * 10}px)` : "none";
    });
  });
  $("#railFill").style.width = (pos / LAST) * 100 + "%";
  const idx = Math.round(pos);
  if (idx !== hudIdx) updateHud(idx);
  requestAnimationFrame(frame);
}
const dotsNav = CH.map((c, i) => {
  const li = document.createElement("li");
  li.style.left = (i / LAST) * 100 + "%";
  li.innerHTML = `<button aria-label="Ir para ${c.name}"><span>${c.name}</span></button>`;
  li.firstChild.addEventListener("click", () => go(i));
  $("#timelineDots").append(li);
  return li.firstChild;
});
function updateHud(i) {
  hudIdx = i;
  dotsNav.forEach((d, k) => { d.classList.toggle("active", k === i); d.classList.toggle("passed", k < i); d.setAttribute("aria-current", k === i ? "step" : "false"); });
  $("#chNum").textContent = String(i).padStart(2, "0");
  const prev = CH[i - 1], next = CH[i + 1];
  $("#prev").hidden = !prev; $("#prevName").textContent = prev ? prev.name : "";
  $("#next").hidden = !next; $("#nextName").textContent = next ? next.name : "";
  const box = $("#chapter"), ch = CH[i];
  const swap = () => { $("#chKicker").textContent = ch.kicker || ""; $("#chTitle").innerHTML = ch.title || ""; $("#chDesc").textContent = ch.desc || ""; box.hidden = !ch.title; };
  if (reduce || !box.animate) { swap(); return; }
  box.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-8px)" }], { duration: 160, easing: "ease-in", fill: "forwards" })
    .finished.then(() => {
      swap();
      box.animate([
        { opacity: 0, transform: "translateY(16px)", clipPath: "inset(0 0 100% 0)" },
        { opacity: 1, transform: "none", clipPath: "inset(0 0 0% 0)" },
      ], { duration: 700, easing: "cubic-bezier(.16,1,.3,1)", fill: "forwards" });
    });
}
$(".brand").addEventListener("click", (e) => { e.preventDefault(); go(0); });
$("#prev").addEventListener("click", () => go(cur - 1));
$("#next").addEventListener("click", () => go(cur + 1));

/* ---------- carregando: fotos da sala + teus dados ---------- */
let etapas = 0;
const TOTAL = 3;
function etapa() {
  etapas++;
  $("#pct").textContent = String(Math.round((etapas / TOTAL) * 100)).padStart(2, "0");
  if (etapas >= TOTAL) setTimeout(() => { $("#loader").classList.add("done"); measureCards(); }, 400);
}
[$("#roomPhoto"), $("#paintingPhoto")].forEach((im) => (im.complete && im.naturalWidth ? etapa() : (im.addEventListener("load", etapa, { once: true }), im.addEventListener("error", etapa, { once: true }))));
function portao(msg) {
  $("#gate").hidden = false;
  if (msg) $("#gateMsg").textContent = msg;
  $(".loader-note").hidden = true;
  $(".loader-pct").hidden = true;
}

/* ---------- banco: o mesmo do painel ---------- */
const lista = (snap) => snap.docs.filter((d) => d.exists).map((d) => ({ id: d.id, ...d.data() }));
function ouvir() {
  banco.collection("tarefas").orderBy("data", "desc").limit(600).onSnapshot((s) => { D.tarefas = lista(s).filter((t) => t.data); later(); });
  banco.collection("planos").limit(200).onSnapshot((s) => { D.planos = lista(s); juntarMetas(); later(); });
  banco.collection("metas").limit(100).onSnapshot((s) => { D.metasAnt = lista(s); juntarMetas(); later(); });
  banco.collection("treinos").orderBy("data", "desc").limit(400).onSnapshot((s) => { D.treinos = lista(s).filter((t) => t.data); later(); });
  banco.collection("habitos_feitos").orderBy("data", "desc").limit(120).onSnapshot((s) => { D.feitos = new Map(lista(s).filter((x) => x.data).map((x) => [x.data, x])); later(); });
  banco.collection("habito_fotos").orderBy("data", "desc").limit(60).onSnapshot((s) => { D.fotos = new Map(lista(s).map((x) => [x.id, x])); later(); });
  banco.doc("config/desafio").onSnapshot((s) => { D.desafio = s.exists ? s.data() : null; later(); });
  banco.doc("config/perfil").onSnapshot((s) => { D.perfil = s.exists ? s.data() : null; later(); });
}
async function iniciar() {
  if (DEMO) {
    banco = window.criarBanco(sbDemo(dadosDemo()), "demo");
  } else {
    const cfg = window.PAINEL_CONFIG || {};
    if (!window.supabase || !cfg.url) { portao("não deu para carregar o Supabase. confere a internet e recarrega."); return; }
    const sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { portao(); return; }
    banco = window.criarBanco(sb, session.user.id);
    banco.ouvirMudancas(); // celular e PC ao vivo, igual ao painel
  }
  ouvir();
  try { await banco.carregar(); }
  catch (e) { console.error(e); portao("não deu pra ler teus dados. confere a internet e recarrega."); return; }
  D.pronto = true;
  renderAll();
  etapa();
}

/* ---------- modo exemplo (?demo): nada é gravado ---------- */
function sbDemo(rows) {
  const q = { select: () => q, order: () => q, range: (a, b) => Promise.resolve({ data: rows.slice(a, b + 1), error: null }) };
  const ok = () => Promise.resolve({ error: null });
  return {
    from: () => ({ select: () => q, upsert: ok, delete: () => ({ match: ok }) }),
    channel() { const c = { on: () => c, subscribe: () => c }; return c; },
    removeChannel() {},
  };
}
function dadosDemo() {
  const rows = [];
  const add = (colecao, id, data) => rows.push({ colecao, id, data });
  const k = (n) => dayKey(addDays(new Date(), n));
  add("config", "perfil", { nome: "Leo" });
  add("config", "desafio", { inicio: k(-5), tentativas: [{ inicio: k(-20), falhou: k(-6), dias: 9 }] });
  for (let i = -5; i <= -1; i++) add("habitos_feitos", k(i), { data: k(i), itens: Object.fromEntries(HABITS.map((h) => [h.id, { hora: h.time }])) });
  add("habitos_feitos", k(0), { data: k(0), itens: { planejar: { hora: "06:40" }, ler: { hora: "07:10" } } });
  add("treinos", "tr1", { data: k(-1), nome: "Pernas", exercicios: [] });
  add("tarefas", "t1", { titulo: "mandar a proposta pro cliente", data: k(0), periodo: "Manhã", area: "Cliente", feito: false, criado: 1 });
  add("tarefas", "t2", { titulo: "editar o vídeo 06", data: k(0), periodo: "Tarde", area: "Edição", feito: true, criado: 2 });
  add("tarefas", "t3", { titulo: "abordar 10 leads", data: k(0), periodo: "Tarde", area: "Cliente", feito: false, criado: 3 });
  const mes = k(0).slice(0, 7), ano = k(0).slice(0, 4);
  add("planos", "m1", { titulo: "ler 12 livros", horizonte: "ano", periodo: ano, status: "Ativo", area: "Estudo", atual: 2, alvo: 12, unidade: "livros", passos: [], criado: 1 });
  add("planos", "m2", { titulo: "correr 5 km sem parar", horizonte: "mes", periodo: mes, status: "Ativo", area: "Saúde e corpo", atual: 3, alvo: 5, unidade: "km", passos: [], criado: 2 });
  add("planos", "m3", { titulo: "abordar 30 leads", horizonte: "semana", periodo: segundaDe(k(0)), status: "Ativo", area: "Carreira e negócio", alvo: 30, auto: "abordados", passos: [], criado: 3 });
  add("planos", "m4", { titulo: "meta antiga já concluída", horizonte: "mes", periodo: mes, status: "Concluído", passos: [], criado: 4 });
  add("metas", "m5", { meta: "clientes fechados em novembro", atual: 1, alvo: 3, unidade: "clientes", mes, ordem: 5 });
  return rows.sort((a, b) => (a.colecao + a.id < b.colecao + b.id ? -1 : 1));
}

/* ---------- liga tudo ---------- */
layoutRoom();
addEventListener("resize", layoutRoom);
document.fonts?.ready.then(measureCards);
requestAnimationFrame(frame);
iniciar();
