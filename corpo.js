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
//   config/habitos             {itens: {ler: {name, sub, time, lugar}, ...}}  ← os 5 hábitos como o Leo editou
//   config/desafio             {inicio, tentativas: [], quebra}
// ?demo abre com dados de exemplo, sem conta e sem gravar nada.
const $ = (s, el = document) => el.querySelector(s);
const ICON = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  seta: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  lapis: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.2L16.2 4.6a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.2 19z"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.3" r="3.4"/></svg>',
};
const DEMO = new URLSearchParams(location.search).has("demo");
// dentro da aba Corpo do painel (iframe): sem o link de volta, links abrem fora da moldura
const EMBED = new URLSearchParams(location.search).has("embed") || window.top !== window.self;
if (EMBED) {
  document.documentElement.classList.add("embed");
  document.querySelectorAll(".gate a, #toPanel").forEach((a) => (a.target = "_top"));
}

/* ---------- os 5 hábitos (o Leo edita na própria aba; aqui ficam só os valores de fábrica) ---------- */
const PADRAO = [
  { id: "planejar", name: "planejar o dia", sub: "3 prioridades no papel, antes do celular", time: "06:30", lugar: "maos" },
  { id: "treinar", name: "treinar 45 min", sub: "academia, corrida ou casa", time: "07:00", lugar: "pernas" },
  { id: "comer", name: "comer limpo", sub: "comida de verdade, zero açúcar", time: "12:00", lugar: "barriga" },
  { id: "ler", name: "ler 10 páginas", sub: "livro de papel, sem tela", time: "21:30", lugar: "cabeca" },
  { id: "dormir", name: "dormir até as 23h", sub: "celular fora do quarto", time: "23:00", lugar: "peito" },
];
const HABITS = PADRAO.map((h) => ({ ...h }));
const H = Object.fromEntries(HABITS.map((h) => [h.id, h]));
// partes do corpo que a câmera sabe visitar (mesmas chaves do VIEWS no corpo-avatar.js)
const LUGARES = { cabeca: "cabeça", peito: "peito", barriga: "barriga", maos: "mãos", pernas: "pernas" };
function aplicarHabitos(itens) {
  HABITS.forEach((h, i) => {
    const x = (itens || {})[h.id] || {}, p = PADRAO[i];
    h.name = x.name || p.name;
    h.sub = x.sub != null ? x.sub : p.sub;
    h.time = /^\d\d:\d\d$/.test(x.time || "") ? x.time : p.time;
    h.lugar = LUGARES[x.lugar] ? x.lugar : p.lugar;
  });
  window.__lugar = Object.fromEntries(PARTS.map((p) => [p.key, H[p.habit].lugar]));
}
// nome curto para a linha do tempo e os botões: "treinar 45 min" → "treinar"
const curto = (h) => { const w = h.name.trim().split(/\s+/); return h.name.length <= 9 ? h.name : w[0].length >= 3 && !/^não$/i.test(w[0]) ? w[0] : w.slice(0, 2).join(" "); };
// um capítulo por hábito, na ordem dos SHOTS do corpo-avatar.js. `key` é o que fica gravado nas metas (campo `corpo`)
const PARTS = [
  { key: "mente", label: "mente", habit: "ler" },
  { key: "folego", label: "fôlego", habit: "treinar" },
  { key: "energia", label: "energia", habit: "comer" },
  { key: "maos", label: "mãos", habit: "planejar" },
  { key: "recuperacao", label: "recuperação", habit: "dormir" },
];
const P = Object.fromEntries(PARTS.map((p) => [p.key, p]));
aplicarHabitos();

const dayKey = (d = new Date()) => d.toLocaleDateString("sv-SE");
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const HOJE = () => dayKey();

/* ---------- dados (vêm do banco do painel) ---------- */
let banco = null;
const D = { tarefas: [], planos: [], metasAnt: [], metas: [], treinos: [], fechados: new Set(), feitos: new Map(), fotos: new Map(), desafio: undefined, perfil: null, pronto: false };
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
  if (id === "treinar" && /trein|academ|muscul|corr/i.test(H.treinar.name) && treinoNo(k)) return { hora: "treino registrado", viaTreino: true, foto: D.fotos.get(`${k}_${id}`)?.foto || null };
  return null;
}
const dayDone = (k) => HABITS.every((h) => habitInfo(k, h.id));

async function write(fn, ok) {
  try { await fn(banco); if (ok) toast(ok); return true; }
  catch (e) { console.error(e); toast(e && e.code === "sessao" ? "a sessão expirou. entra de novo no painel." : "não salvou. confere a internet."); return false; }
}

/* ---------- capítulos ---------- */
const CH = [
  { name: "início" },
  { name: "você" },
  ...PARTS.map((p) => ({ get name() { return curto(H[p.habit]); } })),
  { name: "desafio" },
];
const LAST = CH.length - 1;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

$("#partChaps").innerHTML = PARTS.map((p, i) => {
  const id = p.habit;
  return `<section class="chap" data-ch="${i + 2}" aria-labelledby="t-${p.key}">
    <div class="card card-part" data-part="${p.key}">
      <div class="ver">
        <p class="card-top"><span class="micro lugar"></span><span class="hora"></span><button class="edit" data-act="edit" data-id="${id}">${ICON.lapis}</button></p>
        <h2 class="habit-name" id="t-${p.key}"></h2>
        <p class="habit-state"></p>
        <div class="habit-actions">
          <button class="btn" data-act="toggle" data-id="${id}"></button>
          <button class="btn ghost snap" data-act="photo" data-id="${id}" hidden>${ICON.camera}</button>
        </div>
        <p class="sub-label"><span>últimos 7 dias</span><span class="week-n"></span></p>
        <div class="week"></div>
        <button class="sub-label abre-metas" data-metas aria-expanded="false"><span class="metas-n"></span>${ICON.seta}</button>
        <div class="metas"><ul class="part-goals goals"></ul><button class="link" data-planos>criar ou mudar na aba Planos</button></div>
      </div>
      <form class="editar" data-id="${id}" hidden>
        <p class="card-top"><span class="micro">editar hábito</span></p>
        <label>o que fazer<input name="name" maxlength="40" required autocomplete="off"></label>
        <label>detalhe<input name="sub" maxlength="60" autocomplete="off"></label>
        <div class="dupla">
          <label>horário<input name="time" type="time" required></label>
          <label>parte do corpo<select name="lugar">${Object.entries(LUGARES).map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label>
        </div>
        <div class="habit-actions"><button class="btn" type="submit">salvar</button><button class="btn ghost" type="button" data-cancelar>cancelar</button></div>
      </form>
    </div>
  </section>`;
}).join("");

/* ---------- editar um hábito ---------- */
function fecharEdicao() {
  document.querySelectorAll(".editar:not([hidden])").forEach((f) => { f.hidden = true; f.previousElementSibling.hidden = false; });
  afterRender();
}
document.addEventListener("click", (e) => {
  const ed = e.target.closest('[data-act="edit"]');
  if (ed) {
    const h = H[ed.dataset.id], f = $(`.editar[data-id="${h.id}"]`);
    ["name", "sub", "time", "lugar"].forEach((c) => (f.elements[c].value = h[c]));
    f.hidden = false; f.previousElementSibling.hidden = true;
    f.closest(".card").scrollTop = 0;
    afterRender();
  } else if (e.target.closest("[data-metas]")) {
    const b = e.target.closest("[data-metas]"), on = b.getAttribute("aria-expanded") !== "true";
    b.setAttribute("aria-expanded", on);
    afterRender();
    if (on) { const c = b.closest(".card"); c.scrollTop = c.scrollHeight; }
  } else if (e.target.closest("[data-cancelar]")) fecharEdicao();
  else if (e.target.closest("[data-planos]")) {
    // dentro do painel troca de aba; em tela cheia abre o painel já em Planos
    const aba = EMBED && window.parent !== window ? window.parent.document.getElementById("tab-planos") : null;
    if (aba) aba.click(); else location.href = "index.html#planos";
  }
});
document.addEventListener("submit", (e) => {
  const f = e.target.closest(".editar");
  if (!f) return;
  e.preventDefault();
  const v = (c) => f.elements[c].value.trim();
  if (!v("name")) { toast("escreve o que fazer"); return; }
  if (!D.pronto) return;
  const itens = { ...((D.habitos || {}).itens || {}), [f.dataset.id]: { name: v("name"), sub: v("sub"), time: v("time"), lugar: v("lugar") } };
  D.habitos = { itens };
  aplicarHabitos(itens);
  document.activeElement?.blur?.();
  fecharEdicao();
  renderAll(); afterRender(); updateHud(hudIdx);
  write((db) => db.doc("config/habitos").set({ itens }), "hábito salvo");
});

const chapEl = [...document.querySelectorAll(".chap")].sort((a, b) => a.dataset.ch - b.dataset.ch);
let cardInfo = [];

/* ---------- abertura ---------- */
function renderRoom() {
  const now = new Date(), h = now.getHours();
  const nome = (D.perfil && D.perfil.nome) || "Leo";
  $("#greet").textContent = (h < 5 ? "boa madrugada" : h < 12 ? "bom dia" : h < 18 ? "boa tarde" : "boa noite");
  $(".room-sub").lastChild.textContent = `, ${nome}.${DEMO ? " (exemplo)" : ""}`;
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
  PARTS.forEach((p) => {
    const list = $(`.card-part[data-part="${p.key}"] .part-goals`);
    const mine = lista.filter((g) => areaDe(g) === p.key);
    list.innerHTML = mine.length ? mine.map((g) => goalLi(g, false)).join("") : `<li class="empty">nenhuma meta ligada a este hábito.</li>`;
    fillGoalText(list);
    $(`.card-part[data-part="${p.key}"] .metas-n`).textContent = mine.length === 1 ? "1 meta ligada" : mine.length ? `${mine.length} metas ligadas` : "metas ligadas";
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
});

/* ---------- o que move o boneco: tarefas cumpridas e dias fechados no painel ---------- */
const tarefasDo = (k) => D.tarefas.filter((t) => t.data === k);
const fechadoEm = (k) => D.fechados.has(k);
// nota do dia (0 a 1): 70% tarefas cumpridas, 30% ter fechado o dia
function notaDia(k) {
  const l = tarefasDo(k);
  const t = l.length ? l.filter((x) => x.feito).length / l.length : 0;
  return 0.7 * t + 0.3 * (fechadoEm(k) ? 1 : 0);
}

/* ---------- hábitos: régua, cards das partes, semana ---------- */
let lastReason = "init";
const WD = ["d", "s", "t", "q", "q", "s", "s"];
function renderHabits() {
  const k = HOJE();
  $("#ruler").innerHTML = HABITS.map((h) => {
    const c = habitInfo(k, h.id);
    return `<li class="${c ? "done" : ""}"><button data-act="toggle" data-id="${h.id}" aria-pressed="${!!c}"><span class="pt">${ICON.check}</span><span class="lab"></span></button></li>`;
  }).join("");
  $("#ruler").querySelectorAll("button").forEach((b, i) => { // texto do usuário entra como texto puro
    const h = HABITS[i];
    b.querySelector(".lab").textContent = curto(h);
    b.setAttribute("aria-label", `${b.getAttribute("aria-pressed") === "true" ? "Desfazer" : "Marcar feito"}: ${h.name}`);
  });
  const partDone = {};
  PARTS.forEach((p) => {
    const h = H[p.habit], c = habitInfo(k, h.id);
    partDone[p.key] = !!c;
    const card = $(`.card-part[data-part="${p.key}"]`);
    card.querySelector(".lugar").textContent = LUGARES[h.lugar];
    card.querySelector(".hora").textContent = h.time;
    card.querySelector(".habit-name").textContent = h.name;
    card.querySelector(".edit").setAttribute("aria-label", `Editar: ${h.name}`);
    card.querySelector(".habit-state").textContent = c ? (c.viaTreino ? "feito pelo treino do painel" : `feito às ${c.hora}`) : h.sub;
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
    card.querySelector(".week-n").textContent = `${n} de 7`;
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
  const best = Math.max(0, ...(des.tentativas || []).map((a) => a.dias));
  const broke = des.quebra && des.quebra.em === hoje ? des.quebra : null;
  const fmtD = (k) => new Date(k + "T12:00:00").toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
  $("#streakFoot").innerHTML = broke
    ? `<span class="broke">quebrou no dia ${broke.dia} (${fmtD(broke.falhou)}). regra é regra: recomeçou hoje.</span>${best ? `melhor tentativa: ${best} dias.` : ""}`
    : dayN > 21 ? "<b>21 dias seguidos.</b> desafio concluído."
    : `hoje é o <b>dia ${dayN}</b>. faltam ${21 - dayN}.${best ? ` recorde: ${best} dias.` : ""}`;
  $("#weekBars").innerHTML = [6, 5, 4, 3, 2, 1, 0].map((back) => {
    const d = addDays(new Date(), -back), k = dayKey(d);
    const n = HABITS.filter((h) => habitInfo(k, h.id)).length;
    return `<span class="${back === 0 ? "today" : ""}" aria-label="${n} de 5"><i style="height:${(n / 5) * 100}%"></i>${WD[d.getDay()]}</span>`;
  }).join("");
  emitEnergy();
}
function emitEnergy() {
  // energia = 40% o dia de hoje + 60% os 7 dias anteriores (tarefas cumpridas e dias fechados no painel)
  const k = HOJE();
  const hojeL = tarefasDo(k), feitasHoje = hojeL.filter((t) => t.feito).length;
  let soma = 0, fechou7 = 0, feitas7 = 0, total7 = 0;
  for (let i = 1; i <= 7; i++) {
    const d = dayKey(addDays(new Date(), -i)), l = tarefasDo(d);
    soma += notaDia(d); if (fechadoEm(d)) fechou7++;
    total7 += l.length; feitas7 += l.filter((t) => t.feito).length;
  }
  const E = clamp(0.4 * notaDia(k) + 0.6 * (soma / 7));
  const pct = Math.round(E * 100);
  const mood = E >= 0.62 ? "correndo de cabeça erguida" : E >= 0.33 ? "andando firme" : "andando cabisbaixo";
  $("#moodLine").textContent = mood;
  const falta = hojeL.length - feitasHoje;
  $("#moodSub").textContent = falta > 0 ? `${falta === 1 ? "falta 1 tarefa" : `faltam ${falta} tarefas`} de hoje${fechadoEm(k) ? "" : " e fechar o dia"}`
    : !hojeL.length ? "nenhuma tarefa hoje no painel. anota o que importa lá."
    : fechadoEm(k) ? "tarefas feitas e dia fechado" : "tarefas feitas. falta fechar o dia no painel";
  const row = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`;
  $("#stats").innerHTML = row("energia", `${pct}%`) +
    row("tarefas hoje", hojeL.length ? `${feitasHoje} de ${hojeL.length}` : "nenhuma") +
    row("em 7 dias", total7 ? `${feitas7} de ${total7}` : "nenhuma") +
    row("dias fechados", `${fechou7} de 7`);
  const detail = { E, reason: lastReason };
  lastReason = "render";
  window.__energy = detail;
  dispatchEvent(new CustomEvent("pdv:energy", { detail }));
}

function renderAll() {
  if (!D.pronto) return;
  aplicarRegra();
  renderRoom(); renderHabits(); renderGoals(); renderStreak();
}
let alturas = "";
function afterRender() { const a = [...document.querySelectorAll(".card")].map((c) => c.offsetHeight).join(); if (a !== alturas) { alturas = a; layout(); } }
let rq = 0;
const later = () => { if (!rq) rq = requestAnimationFrame(() => { rq = 0; renderAll(); afterRender(); }); };

let tt;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 2600); }

/* ---------- tela ---------- */
let W = innerWidth, Hh = innerHeight;
function layout() {
  W = innerWidth; Hh = innerHeight;
  measureCards();
  // celular: o espaço livre entre a linha do tempo e o texto de cada capítulo; o boneco é enquadrado dentro dele
  const topo = $(".hud").offsetHeight;
  window.__livre = cardInfo.map((c) => [(topo + 8) / Hh, c.length ? (Math.min(...c.map((x) => x.top)) - 8) / Hh : 0.6]);
}
function measureCards() {
  cardInfo = chapEl.map((sec) => [...sec.querySelectorAll(".card, .room-center")].map((el) => {
    const prev = el.style.transform; el.style.transform = "none";
    const r = el.getBoundingClientRect();
    el.style.transform = prev;
    return { el, top: r.top, cx: r.left + r.width / 2, cy: r.top + r.height / 2, isCard: el.classList.contains("card") };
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
  const dur = reduce ? 1 : 1100 + Math.max(0, dist - 1) * 250;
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
// dedo na tela: pro lado sempre troca de capítulo (mesmo em cima do card) e o boneco gira junto com o dedo;
// pra cima e pra baixo também troca, menos quando o card ainda tem o que rolar
let tq = null;
addEventListener("touchstart", (e) => {
  if (tq?.eixo === "x") soltar(0);
  tq = null;
  if (e.target.closest("input, select") || e.touches.length > 1 || anim || !$("#loader").classList.contains("done")) return;
  const t = e.touches[0];
  tq = { x: t.clientX, y: t.clientY, dx: 0, t0: performance.now(), eixo: null, sobe: canScrollInside(e.target, -1), desce: canScrollInside(e.target, 1) };
}, { passive: true });
addEventListener("touchmove", (e) => {
  // tela parada: o dedo só rola algo quando começou em cima de um card com conteúdo sobrando
  if (e.cancelable && !(tq && (tq.sobe || tq.desce)) && !e.target.closest("input, select")) e.preventDefault();
  if (!tq) return;
  const t = e.touches[0], dx = t.clientX - tq.x, dy = t.clientY - tq.y;
  if (!tq.eixo && Math.hypot(dx, dy) > 10) tq.eixo = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
  if (tq.eixo !== "x") return;
  if (e.cancelable) e.preventDefault();
  tq.dx = dx;
  if (!reduce) pos = clamp(cur - clamp(dx / W, -1, 1) * 0.6, 0, LAST);
}, { passive: false });
function soltar(passo) {
  const alvo = Math.max(0, Math.min(LAST, cur + passo));
  cur = alvo;
  if (pos !== alvo) anim = { from: pos, to: alvo, t0: performance.now(), dur: reduce ? 1 : 300 + Math.abs(alvo - pos) * 600, solto: true };
}
addEventListener("touchend", (e) => {
  const q = tq; tq = null;
  if (!q || !q.eixo) return;
  if (q.eixo === "x") {
    const rapido = performance.now() - q.t0 < 300;
    soltar(Math.abs(q.dx) > (rapido ? 30 : W * 0.18) ? -Math.sign(q.dx) : 0);
    return;
  }
  const dy = q.y - e.changedTouches[0].clientY;
  if (Math.abs(dy) > 40 && !(dy > 0 ? q.desce : q.sobe)) go(cur + Math.sign(dy));
});
addEventListener("touchcancel", () => { if (tq?.eixo === "x") soltar(0); tq = null; });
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
    pos = lerp(anim.from, anim.to, anim.solto ? 1 - Math.pow(1 - k, 3) : ease(k)); // solto pelo dedo: já vem em movimento
    if (k >= 1) { pos = anim.to; anim = null; quietUntil = now + 180; }
  }
  window.__pos = pos;

  chapEl.forEach((sec, k) => {
    const a = clamp(Math.abs(pos - k) * 2.4);
    const vis = 1 - a;
    sec.classList.toggle("live", vis > 0.01);
    sec.style.opacity = vis;
    sec.inert = vis < 0.6;
    if (vis <= 0.01 || !cardInfo[k]) return;
    const src = k >= 2 && k <= 6 && window.__focusPt ? window.__focusPt : [W / 2, Hh * 0.45];
    const dir = pos > k ? -1 : 1;
    cardInfo[k].forEach(({ el, cx, cy, isCard }) => {
      if (!isCard) { el.style.transform = `translateY(${a * 40 * dir}px)`; return; }
      el.style.transform = `translate3d(${(src[0] - cx) * a}px, ${(src[1] - cy) * a}px, 0) scale(${lerp(1, 0.2, a)})`;
      el.style.filter = a > 0.02 ? `blur(${a * 10}px)` : "none";
    });
  });
  $("#railFill").style.width = (pos / LAST) * 100 + "%";
  const idx = Math.round(pos);
  if (idx !== hudIdx) { fecharEdicao(); updateHud(idx); }
  requestAnimationFrame(frame);
}
const dotsNav = CH.map((c, i) => {
  const li = document.createElement("li");
  li.style.left = (i / LAST) * 100 + "%";
  li.innerHTML = "<button><span></span></button>";
  li.firstChild.addEventListener("click", () => go(i));
  $("#timelineDots").append(li);
  return li.firstChild;
});
function updateHud(i) {
  hudIdx = i;
  dotsNav.forEach((d, k) => { d.firstChild.textContent = CH[k].name; d.setAttribute("aria-label", `Ir para ${CH[k].name}`); d.classList.toggle("active", k === i); d.classList.toggle("passed", k < i); d.setAttribute("aria-current", k === i ? "step" : "false"); });
  $("#chNum").textContent = String(i).padStart(2, "0");
  const prev = CH[i - 1], next = CH[i + 1];
  $("#prev").hidden = !prev; $("#prevName").textContent = prev ? prev.name : "";
  $("#next .micro").textContent = next ? "próximo" : "voltar ao"; $("#nextName").textContent = next ? next.name : CH[0].name;
}
$(".brand").addEventListener("click", (e) => { e.preventDefault(); go(0); });
$("#prev").addEventListener("click", () => go(cur - 1));
$("#next").addEventListener("click", () => go(cur === LAST ? 0 : cur + 1));

/* ---------- carregando: teus dados + o boneco 3D ---------- */
// o número anda sozinho até perto da próxima etapa (nunca fica parado) e fecha em 100 quando tudo chegou
const ETAPAS = { dados: "lendo teus dias", boneco: "montando o boneco" };
const feito = new Set();
let shown = 0, loaderOff = false;
function etapa(nome) {
  if (feito.has(nome)) return;
  feito.add(nome);
  const falta = Object.keys(ETAPAS).find((k) => !feito.has(k));
  $("#ldStep").textContent = falta ? ETAPAS[falta] : "pronto";
}
const ldTimer = setInterval(() => {
  const n = Object.keys(ETAPAS).length, k = feito.size;
  const teto = k >= n ? 100 : ((k + 0.9) / n) * 100;
  shown = Math.min(teto, shown + Math.max(0.4, (teto - shown) * 0.08));
  $("#pct").textContent = String(Math.floor(shown)).padStart(2, "0");
  $("#ldFill").style.clipPath = `inset(${100 - shown}% 0 0 0)`;
  if (shown >= 100 && !loaderOff) {
    loaderOff = true; clearInterval(ldTimer);
    setTimeout(() => {
      $("#loader").classList.add("done"); measureCards();
      const cap = +new URLSearchParams(location.search).get("cap"); // atalho: corpo.html?cap=3 abre no capítulo 3
      if (cap > 0) go(cap);
    }, 250);
  }
}, 40);
addEventListener("pdv:avatar", () => etapa("boneco"));
if (window.__avatarPronto) etapa("boneco");
setTimeout(() => etapa("boneco"), 15000); // sem WebGL ou internet lenta: a página abre mesmo assim
function portao(msg) {
  $("#gate").hidden = false;
  if (msg) $("#gateMsg").textContent = msg;
  clearInterval(ldTimer);
  $(".loader-note").hidden = true;
  $(".loader-pct").hidden = true;
  $(".ld-pulse").hidden = true;
}

/* ---------- banco: o mesmo do painel ---------- */
const lista = (snap) => snap.docs.filter((d) => d.exists).map((d) => ({ id: d.id, ...d.data() }));
function ouvir() {
  banco.collection("tarefas").orderBy("data", "desc").limit(600).onSnapshot((s) => { D.tarefas = lista(s).filter((t) => t.data); later(); });
  banco.collection("planos").limit(200).onSnapshot((s) => { D.planos = lista(s); juntarMetas(); later(); });
  banco.collection("metas").limit(100).onSnapshot((s) => { D.metasAnt = lista(s); juntarMetas(); later(); });
  banco.collection("fechamentos").orderBy("data", "desc").limit(60).onSnapshot((s) => { D.fechados = new Set(lista(s).map((x) => x.id)); later(); });
  banco.collection("treinos").orderBy("data", "desc").limit(400).onSnapshot((s) => { D.treinos = lista(s).filter((t) => t.data); later(); });
  banco.collection("habitos_feitos").orderBy("data", "desc").limit(120).onSnapshot((s) => { D.feitos = new Map(lista(s).filter((x) => x.data).map((x) => [x.data, x])); later(); });
  banco.collection("habito_fotos").orderBy("data", "desc").limit(60).onSnapshot((s) => { D.fotos = new Map(lista(s).map((x) => [x.id, x])); later(); });
  banco.doc("config/desafio").onSnapshot((s) => { D.desafio = s.exists ? s.data() : null; later(); });
  banco.doc("config/habitos").onSnapshot((s) => { D.habitos = s.exists ? s.data() : null; aplicarHabitos((D.habitos || {}).itens); if (hudIdx >= 0) updateHud(hudIdx); later(); });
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
  renderAll(); afterRender();
  etapa("dados");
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
  for (let i = -6; i <= -1; i++) {
    if (i !== -4) add("fechamentos", k(i), { data: k(i), bem: "", travou: "" });
    add("tarefas", "p" + i + "a", { titulo: "tarefa", data: k(i), feito: true, criado: 1 });
    add("tarefas", "p" + i + "b", { titulo: "tarefa", data: k(i), feito: i > -3, criado: 2 });
  }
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
layout();
addEventListener("resize", layout);
document.fonts?.ready.then(measureCards);
requestAnimationFrame(frame);
iniciar();
