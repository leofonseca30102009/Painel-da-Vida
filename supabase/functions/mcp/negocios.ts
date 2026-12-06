// CRM do app Negócios (vendas de sites da sociedade): o assistente lê e mexe nos leads compartilhados com o sócio.
// Mesmas regras da aba Vendas do app (Negocios/index.html): etapas, o que fazer hoje, passagem para produção etc.
// A função usa a chave de serviço, então aqui só entram projetos em que a pessoa é membro (neg_membros).

const ETAPAS: [string, string][] = [
  ['site', 'Fazer o site'], ['pronto', 'Site pronto'], ['proposta', 'Proposta enviada'], ['negociando', 'Negociando'], ['fechado', 'Fechado'], ['producao', 'Produção'], ['entregue', 'Entregue'], ['perdido', 'Perdido']
];
const ETQ: Record<string, string> = Object.fromEntries(ETAPAS);
const NOMES = ETAPAS.map((e) => e[1]);
const chaveEtapa = (s?: string) => { if (!s) return null; const t = s.trim().toLowerCase(); const e = ETAPAS.find(([k, n]) => k === t || n.toLowerCase() === t); return e ? e[0] : t === 'fechou' ? 'fechado' : t === 'pronto' || t === 'site feito' ? 'pronto' : null; };
const ABERTAS = ['site', 'pronto', 'proposta', 'negociando'];
const CLIENTES = ['fechado', 'producao', 'entregue'];
const MATERIAL: [string, string][] = [['logo', 'Logo e cores'], ['fotos', '5 a 10 fotos'], ['servicos', 'Serviços e preços'], ['endereco', 'Endereço e horários'], ['contatos', 'WhatsApp e Instagram'], ['dominio', 'Domínio desejado']];
const PACOTES: Record<string, string> = { essencial: 'Essencial', completo: 'Completo', sob: 'Sob medida' };

type Lead = { id: string; autor?: string; criado_em?: string; data: Record<string, any> };
type Ctx = { sb: any; uid: string; H: string; pid: string; nomeProj: string; dono: string; membros: { user_id: string; nome: string }[]; leads: Lead[]; tarefas: Lead[]; cfg: { producao: string; precos: Record<string, number>; prazo: number } };

const addDias = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dias = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const ymAdd = (ym: string, n: number) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const dm = (d?: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
const okData = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
const brl0 = (v: number) => 'R$ ' + Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() && isFinite(+v.replace(',', '.')) ? +v.replace(',', '.') : null);
const novoId = () => Date.now().toString(36) + crypto.randomUUID().replace(/-/g, '').slice(0, 6);
const pago = (x: any) => !!(x && x.em);
// link do site do cliente: aceita sem https:// e só guarda http(s); null = inválido
const linkOk = (u?: string) => { let v = String(u || '').trim(); if (!v) return ''; if (!/^https?:\/\//i.test(v)) v = 'https://' + v; try { const x = new URL(v); return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? x.href : null; } catch { return null; } };
const faltaMaterial = (l: Record<string, any>) => MATERIAL.filter(([k]) => !(l.material || {})[k]);
const aReceber = (l: Record<string, any>) => (CLIENTES.includes(l.etapa) && !pago(l.final) && typeof l.valor === 'number' ? Math.max(0, l.valor - ((l.entrada && l.entrada.valor) || 0)) : 0);
const inicioManut = (l: Record<string, any>) => { const e = l.entregue_em || (l.datas || {}).entregue; return l.manut_desde || (e ? ymAdd(String(e).slice(0, 7), 1) : null); };

// nicho do site de amostra: diz à Biblioteca do app qual modelo usar
const NICHOS: Record<string, string> = { odonto: 'Odonto', estetica: 'Estética', salao: 'Salão', outro: 'Outro' };
const semAcento = (s: string) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nichoDoRamo = (r: string) => { const s = semAcento(r); return /dent|odont|orto|sorriso|implant/.test(s) ? 'odonto' : /estet|harmoniz|pele|derma|botox|depil|spa\b/.test(s) ? 'estetica' : /salao|cabel|beleza|unha|manicure|barb|maqui|sobrancel|cilio/.test(s) ? 'salao' : ''; };
const NICHO_DESC = 'Nicho do site de amostra (decide o modelo na Biblioteca do app): odonto = dentista/clínica odontológica; estetica = clínica de estética; salao = salão de beleza, manicure, barbearia; outro = qualquer outro ramo';

export const TOOLS_CRM = [
  { name: 'crm_hoje', description: 'Vendas de sites da sociedade (CRM do app Negócios, compartilhado com o sócio): o que precisa ser feito hoje, com o motivo e o id do lead. Não lembra de mandar mensagens. Inclui sites de amostra para fazer (quem faz os sites), sites prontos para mostrar ao cliente (quem vende), material que falta, sites para finalizar com prazo, cobrança dos 50% finais, mensalidades e preços de pedidos extras. Por padrão mostra só o que está com quem pergunta.', inputSchema: { type: 'object', properties: { todos: { type: 'boolean', description: 'true para ver também o que está com o sócio' } } } },
  { name: 'crm_ver_leads', description: 'Lista os leads e clientes do CRM da sociedade (id, nome, ramo, cidade, WhatsApp, etapa, quem cuida, pacote, valor, próximo passo, pagamentos, material, pedido extra, anotações e histórico recente), mais um resumo de dinheiro. Filtre por etapa ou busque por nome, ramo ou cidade.', inputSchema: { type: 'object', properties: { etapa: { type: 'string', enum: NOMES }, busca: { type: 'string' } } } },
  { name: 'crm_cadastrar_lead', description: 'Cadastra um cliente interessado no CRM da sociedade; o sócio vê na hora no app. Entra em "Fazer o site": quem faz os sites recebe para fazer o site de amostra. Em notas, escreva o que o cliente quer no site. Não cadastre repetido: confira com crm_ver_leads se tiver dúvida.', inputSchema: { type: 'object', required: ['nome', 'nicho'], properties: { nome: { type: 'string', description: 'Nome do negócio' }, ramo: { type: 'string', description: 'Ex.: Nutricionista, Barbearia' }, nicho: { type: 'string', enum: Object.keys(NICHOS), description: NICHO_DESC }, cidade: { type: 'string' }, whatsapp: { type: 'string' }, instagram: { type: 'string' }, site: { type: 'string', description: 'Link do site do cliente' }, etapa: { type: 'string', enum: NOMES }, quem: { type: 'string', enum: ['eu', 'socio', 'os dois'], description: 'Quem mostra o site ao cliente (padrão: quem vende)' }, notas: { type: 'string', description: 'O que o cliente quer no site' }, proximo_passo: { type: 'string' }, quando: { type: 'string', description: 'AAAA-MM-DD' } } } },
  { name: 'crm_atualizar_lead', description: 'Atualiza um lead do CRM da sociedade (id de crm_hoje ou crm_ver_leads). Segue as regras do app: "Site pronto" exige o link do site (site) e o print do site, que só pode ser posto pelo app; depois de mostrar o site ao cliente, passe para "Proposta enviada"; "Fechado" exige a entrada (entrada_valor); com a entrada paga e o material completo o lead vai para Produção e vira a tarefa "Site de…" para quem faz os sites; "Entregue" fecha essa tarefa e a mensalidade começa no mês seguinte; um pedido fora do pacote sem preço vira a tarefa "Dar preço" para quem faz os sites.', inputSchema: { type: 'object', required: ['id'], properties: {
    id: { type: 'string' }, nicho: { type: 'string', enum: Object.keys(NICHOS), description: NICHO_DESC }, site: { type: 'string', description: 'Link do site do cliente (texto vazio apaga)' }, etapa: { type: 'string', enum: NOMES }, follow_up_feito: { type: 'boolean', description: 'Registra que o follow-up (ou o último toque) foi mandado hoje' },
    proximo_passo: { type: 'string', description: 'Texto vazio limpa o próximo passo' }, quando: { type: 'string', description: 'AAAA-MM-DD do próximo passo (padrão hoje)' }, quem: { type: 'string', enum: ['eu', 'socio', 'os dois'] },
    pacote: { type: 'string', enum: ['essencial', 'completo', 'sob medida'] }, valor: { type: 'number', description: 'Valor total do site em R$' }, manutencao: { type: 'boolean' },
    entrada_valor: { type: 'number' }, entrada_data: { type: 'string' }, final_valor: { type: 'number' }, final_data: { type: 'string' },
    material: { type: 'array', items: { type: 'string', enum: ['logo', 'fotos', 'servicos', 'endereco', 'contatos', 'dominio', 'tudo'] }, description: 'Itens do material que chegaram' },
    pedido_extra: { type: 'string', description: 'Pedido fora do pacote' }, preco_extra: { type: 'number', description: 'Preço do pedido extra (quem faz os sites responde)' }, extra_passado: { type: 'boolean', description: 'O preço do extra já foi passado ao cliente' },
    mensalidade_paga: { type: 'string', description: 'AAAA-MM da mensalidade recebida (padrão o mês atual)' }, anotacao: { type: 'string' }
  } } }
];

async function contexto(sb: any, uid: string, H: string): Promise<Ctx | string> {
  const { data: ms, error } = await sb.from('neg_membros').select('projeto_id').eq('user_id', uid); if (error) throw error;
  const ids = (ms || []).map((m: any) => m.projeto_id); if (!ids.length) return 'Você não está em nenhum projeto do app Negócios.';
  const { data: cs } = await sb.from('neg_docs').select('projeto_id,data').in('projeto_id', ids).eq('colecao', 'config').eq('id', 'secoes');
  const pid = ((cs || []).find((c: any) => c.data && c.data.vendas) || {}).projeto_id;
  if (!pid) return 'Nenhum projeto do Negócios está com a aba Vendas ligada. No app: abra o projeto > Editar projeto > Abas > Vendas.';
  const [p, mb, ds] = await Promise.all([
    sb.from('neg_projetos').select('id,nome,dono').eq('id', pid).single(),
    sb.from('neg_membros').select('user_id,nome').eq('projeto_id', pid),
    sb.from('neg_docs').select('colecao,id,data,autor,criado_em').eq('projeto_id', pid).in('colecao', ['leads', 'tarefas', 'config']).limit(5000)
  ]);
  if (p.error) throw p.error; if (ds.error) throw ds.error;
  const vivos = (c: string) => (ds.data || []).filter((d: any) => d.colecao === c && !(d.data && d.data.apagado));
  const cv = (vivos('config').find((d: any) => d.id === 'vendas') || { data: {} }).data;
  return { sb, uid, H, pid, nomeProj: p.data.nome, dono: p.data.dono, membros: mb.data || [], leads: vivos('leads'), tarefas: vivos('tarefas'),
    cfg: { producao: cv.producao || p.data.dono, precos: { essencial: 600, completo: 1000, manut: 80, ...(cv.precos || {}) }, prazo: typeof cv.prazo === 'number' ? cv.prazo : 2 } };
}
const nomeDe = (c: Ctx, u?: string) => (!u || u === 'todos' ? 'os dois' : u === c.uid ? 'você' : (c.membros.find((m) => m.user_id === u) || { nome: 'sócio' }).nome);
const nomeHist = (c: Ctx, u: string) => (c.membros.find((m) => m.user_id === u) || { nome: 'sócio' }).nome;
const socio = (c: Ctx) => (c.membros.find((m) => m.user_id !== c.uid) || { user_id: c.uid }).user_id;
const quemId = (c: Ctx, q?: string) => (q === 'socio' ? socio(c) : q === 'os dois' ? 'todos' : q === 'eu' ? c.uid : null);
const praMim = (c: Ctx, u?: string) => !u || u === 'todos' || u === c.uid;

async function grava(c: Ctx, colecao: string, id: string, data: Record<string, unknown>) {
  const { error } = await c.sb.from('neg_docs').upsert({ projeto_id: c.pid, colecao, id, data, autor: c.uid }, { onConflict: 'projeto_id,colecao,id' }); if (error) throw error;
}
const resumoPassagem = (l: Record<string, any>) => [`Pacote: ${PACOTES[l.pacote] || '—'}${typeof l.valor === 'number' ? ' · ' + brl0(l.valor) : ''}`, `Manutenção mensal: ${l.manut ? 'sim' : 'não'}`, l.whats ? 'WhatsApp: ' + l.whats : '', l.insta ? 'Instagram: ' + l.insta : '', l.site ? 'Site: ' + l.site : '', (l.anexos || []).length ? `Fotos e arquivos: ${(l.anexos || []).length} na ficha do cliente` : '', l.cidade ? 'Cidade: ' + l.cidade : '', l.extra && l.extra.pedido ? 'Extra: ' + l.extra.pedido : '', l.notas ? 'Notas: ' + l.notas : ''].filter(Boolean).join('\n');

// mesmas regras da lista "Hoje" do app
function hojeCrm(c: Ctx) {
  const H = c.H; const out: { id: string; cliente: string; fazer: string; motivo: string; atrasado: boolean; quem: string; etapa: string; whatsapp?: string }[] = [];
  c.leads.forEach(({ id, data: l, criado_em }) => {
    const add = (quem: string, fazer: string, motivo: string, atras = false, interno = false) => out.push({ id, cliente: l.nome, fazer, motivo, atrasado: atras, quem: quem || 'todos', etapa: ETQ[l.etapa] || l.etapa, ...(interno || !l.whats ? {} : { whatsapp: l.whats }) });
    const resp = l.resp || 'todos'; const ds = (l.datas && l.datas[l.etapa]) || String(criado_em || '').slice(0, 10) || H; const n = Math.max(0, dias(ds, H)); const ex = l.extra || {};
    if (ex.pedido && ex.status === 'aguardando') add(c.cfg.producao, 'Dar o preço do pedido extra', ex.pedido, dias(ex.em || H, H) >= 1, true);
    if (ex.pedido && ex.status === 'respondido') add(resp, `Passar o preço do extra ao cliente (${brl0(ex.preco || 0)})`, ex.pedido);
    if (l.prox && l.prox_data && l.prox_data <= H) add(resp, l.prox, l.prox_data < H ? `combinado para ${dm(l.prox_data)}` : 'combinado para hoje', l.prox_data < H);
    if (['pronto', 'proposta', 'negociando'].includes(l.etapa) && l.prox && l.prox_data) return;
    const fu = (l.fu || []).filter((d: string) => d >= ds);
    switch (l.etapa) {
      case 'site': { const pz = addDias(ds, c.cfg.prazo); const d = dias(H, pz); add(c.cfg.producao, 'Fazer o site de amostra', d < 0 ? `atrasado ${-d} dia(s)` : d === 0 ? 'prazo hoje' : `pronto até ${dm(pz)}`, d < 0, true); break; }
      case 'pronto': add(resp, 'Mostrar o site ao cliente' + (l.site ? ' (' + l.site + ')' : ''), n ? `pronto há ${n} dia(s)` : 'ficou pronto hoje', n >= 1); break;
      case 'fechado': if (!pago(l.entrada)) add(resp, 'Confirmar se a entrada caiu', 'sem entrada registrada', true); if (faltaMaterial(l).length) add(resp, 'Pedir o material que falta', faltaMaterial(l).map((x) => x[1]).join(', '), n >= 2); break;
      case 'producao': { const pz = l.prazo_site || addDias(ds, c.cfg.prazo); const d = dias(H, pz); add(c.cfg.producao, 'Finalizar o site', d < 0 ? `atrasado ${-d} dia(s)` : d === 0 ? 'entrega hoje' : `entrega até ${dm(pz)}`, d < 0, true); break; }
      case 'entregue': {
        if (aReceber(l) > 0) add(resp, `Cobrar os 50% finais (${brl0(aReceber(l))})`, n ? `entregue há ${n} dia(s)` : 'entregue hoje', n >= 3);
        const im = inicioManut(l); const ym = H.slice(0, 7);
        if (l.manut && im && im <= ym && !(l.manut_pagos || []).includes(ym)) add(resp, `Cobrar a mensalidade do mês (${brl0(c.cfg.precos.manut)})`, 'manutenção', +H.slice(8) > 10);
        break;
      }
    }
  });
  return out.sort((a, b) => Number(b.atrasado) - Number(a.atrasado));
}

// automações iguais às do app: produção + tarefa do site, entrega, pedido de preço
function aplicaRegras(c: Ctx, antes: Record<string, any> | null, d: Record<string, any>, add: (t: string) => void) {
  const H = c.H; const ef: (() => Promise<void>)[] = [];
  const fechaTarefa = (tid?: string) => { const t = tid && c.tarefas.find((x) => x.id === tid); if (t && t.data.status !== 'feito') ef.push(() => grava(c, 'tarefas', t.id, { ...t.data, status: 'feito', feito_em: H, feito_por: c.uid })); };
  const novaTarefa = (campo: string, titulo: string, resp: string, prazo: string, notas: string) => { const tid = novoId(); d[campo] = tid; ef.push(() => grava(c, 'tarefas', tid, { titulo, status: 'afazer', resp: resp || 'todos', prazo, notas, lista: [] })); };
  if (d.etapa === 'site' && !d.tarefa_amostra) novaTarefa('tarefa_amostra', `Site de amostra: ${d.nome}`, c.cfg.producao, addDias(H, c.cfg.prazo), [d.notas ? 'O cliente quer: ' + d.notas : '', [d.segmento, d.cidade].filter(Boolean).join(' · '), (d.anexos || []).length ? `Fotos e logo: ${(d.anexos || []).length} na ficha do cliente` : '', 'Quando terminar: Vendas > abrir o cliente > Site pronto (link e print do site inteiro).'].filter(Boolean).join('\n'));
  if (d.etapa !== 'site') fechaTarefa(d.tarefa_amostra);
  if (d.etapa === 'pronto' && !d.tarefa_mostrar) novaTarefa('tarefa_mostrar', `Mostrar o site: ${d.nome}`, d.resp, H, [d.site ? 'Site: ' + d.site : '', d.whats ? 'WhatsApp: ' + d.whats : '', 'Depois de mostrar: Vendas > abrir o cliente > Mostrei.'].filter(Boolean).join('\n'));
  if (d.etapa !== 'pronto') fechaTarefa(d.tarefa_mostrar);
  if (['proposta', 'negociando'].includes(d.etapa) && pago(d.entrada)) { d.etapa = 'fechado'; d.datas = { ...(d.datas || {}), fechado: H }; add('Entrada caiu → Fechado'); }
  if (d.etapa === 'fechado' && pago(d.entrada) && !faltaMaterial(d).length) { d.etapa = 'producao'; d.datas = { ...(d.datas || {}), producao: H }; add('Entrada e material completos → Produção'); }
  if (d.etapa === 'producao' && !d.tarefa_id) {
    d.prazo_site = addDias(H, c.cfg.prazo); const tid = novoId(); d.tarefa_id = tid;
    ef.push(() => grava(c, 'tarefas', tid, { titulo: `Site de ${d.nome}`, status: 'afazer', resp: c.cfg.producao, prazo: d.prazo_site, notas: resumoPassagem(d), lista: [] }));
    add(`Tarefa "Site de ${d.nome}" para ${nomeHist(c, c.cfg.producao)}, até ${dm(d.prazo_site)}`);
  }
  if (d.etapa === 'entregue') { fechaTarefa(d.tarefa_id); if (!d.entregue_em) d.entregue_em = H; if (d.manut && !d.manut_desde) d.manut_desde = ymAdd(H.slice(0, 7), 1); }
  if (d.etapa === 'entregue' && aReceber(d) > 0 && !d.tarefa_cobrar) novaTarefa('tarefa_cobrar', `Cobrar os 50% finais: ${d.nome} (${brl0(aReceber(d))})`, d.resp, addDias(H, 1), [d.whats ? 'WhatsApp: ' + d.whats : '', 'Quando cair: Vendas > abrir o cliente > pagamento final.'].filter(Boolean).join('\n'));
  if (pago(d.final)) fechaTarefa(d.tarefa_cobrar);
  const ex = d.extra; const exA = antes && antes.extra;
  if (ex && ex.status === 'aguardando' && !ex.tarefa_id) {
    const tid = novoId(); ex.tarefa_id = tid; add(`Pediu preço a ${nomeHist(c, c.cfg.producao)}: ${String(ex.pedido).slice(0, 60)}`);
    ef.push(() => grava(c, 'tarefas', tid, { titulo: `Dar preço: extra de ${d.nome}`, status: 'afazer', resp: c.cfg.producao, prazo: addDias(H, 1), notas: ex.pedido, lista: [] }));
  }
  if (ex && ex.status === 'respondido' && (!exA || exA.status === 'aguardando')) { add(`Preço do extra: ${brl0(ex.preco)}`); fechaTarefa(ex.tarefa_id); }
  return ef;
}

const visao = (c: Ctx, { id, data: l }: Lead) => ({ id, nome: l.nome, ramo: l.segmento || null, nicho_do_site: NICHOS[l.nicho || nichoDoRamo(l.segmento)] || null, cidade: l.cidade || null, whatsapp: l.whats || null, instagram: l.insta || null, site: l.site || null, print_do_site: l.print ? 'sim' : undefined, fotos_e_arquivos: (l.anexos || []).length || undefined, etapa: ETQ[l.etapa] || l.etapa, quem_cuida: nomeDe(c, l.resp),
  desde: (l.datas || {})[l.etapa] || null, pacote: PACOTES[l.pacote] || null, valor: l.valor ?? null, manutencao: !!l.manut, proximo_passo: l.prox ? `${l.prox}${l.prox_data ? ' (' + l.prox_data + ')' : ''}` : null,
  entrada: pago(l.entrada) ? `${brl0(l.entrada.valor || 0)} em ${l.entrada.em}` : null, final: pago(l.final) ? `${brl0(l.final.valor || 0)} em ${l.final.em}` : null, falta_receber: aReceber(l) || null,
  material_falta: CLIENTES.includes(l.etapa) ? faltaMaterial(l).map((x) => x[1]) : undefined, extra: l.extra && l.extra.pedido ? { pedido: l.extra.pedido, status: l.extra.status, preco: l.extra.preco ?? null } : undefined,
  follow_ups: (l.fu || []).length || undefined, notas: l.notas || '', historico: (l.hist || []).slice(-5).map((h: any) => `${String(h.em).slice(0, 10)} ${h.t}`) });

export async function chamarCrm(sb: any, uid: string, nome: string, a: Record<string, any>, H: string): Promise<string> {
  const c = await contexto(sb, uid, H); if (typeof c === 'string') return c;
  const hist = (l: Record<string, any>, t: string) => { l.hist = [...(l.hist || []), { em: new Date().toISOString(), por: uid, t: t + ' (pelo Claude)' }].slice(-80); };

  if (nome === 'crm_hoje') {
    const l = hojeCrm(c).filter((x) => a.todos || praMim(c, x.quem)).map((x) => ({ ...x, quem: nomeDe(c, x.quem) }));
    return JSON.stringify({ projeto: c.nomeProj, hoje: H, total: l.length, itens: l }, null, 1);
  }
  if (nome === 'crm_ver_leads') {
    const k = chaveEtapa(a.etapa); const b = String(a.busca || '').toLowerCase();
    const l = c.leads.filter(({ data: x }) => (!k || x.etapa === k) && (!b || `${x.nome} ${x.segmento || ''} ${x.cidade || ''} ${x.insta || ''}`.toLowerCase().includes(b))).slice(0, 150);
    const ym = H.slice(0, 7); const L = c.leads.map((x) => x.data);
    const entrou = L.reduce((s, x) => s + (x.entrada && String(x.entrada.em || '').startsWith(ym) ? x.entrada.valor || 0 : 0) + (x.final && String(x.final.em || '').startsWith(ym) ? x.final.valor || 0 : 0) + ((x.manut_pagos || []).includes(ym) ? c.cfg.precos.manut : 0), 0);
    return JSON.stringify({ projeto: c.nomeProj, precos: c.cfg.precos, prazo_dias: c.cfg.prazo, quem_faz_os_sites: nomeDe(c, c.cfg.producao),
      dinheiro: { entrou_no_mes: brl0(entrou), a_receber: brl0(L.reduce((s, x) => s + aReceber(x), 0)), em_proposta: brl0(L.filter((x) => x.etapa === 'proposta' || x.etapa === 'negociando').reduce((s, x) => s + (x.valor || 0), 0)) },
      total: l.length, leads: l.map((x) => visao(c, x)) }, null, 1);
  }
  if (nome === 'crm_cadastrar_lead') {
    const n = String(a.nome || '').trim().slice(0, 80); if (!n) return 'Faltou o nome do negócio.';
    if (c.leads.some((x) => String(x.data.nome || '').trim().toLowerCase() === n.toLowerCase())) return `"${n}" já está no CRM. Use crm_atualizar_lead.`;
    const site = linkOk(a.site); if (site === null) return 'Esse link do site não parece certo. Mande algo como clinica.com.br.';
    const etapa = 'site'; const prox = String(a.proximo_passo || '').trim().slice(0, 120);
    const nicho = NICHOS[a.nicho] ? a.nicho : nichoDoRamo(a.ramo) || 'outro';
    const d: Record<string, any> = { nome: n, segmento: String(a.ramo || '').slice(0, 60), nicho, cidade: String(a.cidade || '').slice(0, 60), whats: String(a.whatsapp || '').slice(0, 30), insta: String(a.instagram || '').slice(0, 60), site, etapa, resp: quemId(c, a.quem) || (uid !== c.cfg.producao ? uid : socio(c)),
      prox, prox_data: prox ? okData(a.quando) || H : null, pacote: '', valor: null, manut: false, material: {}, datas: { [etapa]: H }, notas: String(a.notas || '').slice(0, 3000) };
    hist(d, 'Lead cadastrado: fazer o site de amostra');
    const ef = aplicaRegras(c, null, d, () => {});
    await grava(c, 'leads', novoId(), d); for (const f of ef) await f();
    return `"${n}" entrou no CRM. ${nomeDe(c, c.cfg.producao) === 'você' ? 'Você recebe' : nomeHist(c, c.cfg.producao) + ' recebe'} a tarefa de fazer o site de amostra em até ${c.cfg.prazo} dia(s); depois ${nomeDe(c, d.resp)} mostra ao cliente.`;
  }
  if (nome === 'crm_atualizar_lead') {
    const ld = c.leads.find((x) => x.id === String(a.id || '')); if (!ld) return 'Não achei esse lead no CRM. Use crm_ver_leads ou crm_hoje para pegar o id.';
    const antes = ld.data; const d: Record<string, any> = JSON.parse(JSON.stringify(antes)); const feito: string[] = []; const add = (t: string) => { hist(d, t); feito.push(t); };
    if (a.entrada_valor !== undefined || a.entrada_data) { const v = num(a.entrada_valor); d.entrada = { valor: v ?? (d.entrada || {}).valor ?? null, em: okData(a.entrada_data) || H }; add(`Entrada recebida${v !== null ? ' (' + brl0(v) + ')' : ''}`); }
    if (a.final_valor !== undefined || a.final_data) { const v = num(a.final_valor) ?? aReceber(d); d.final = { valor: v, em: okData(a.final_data) || H }; add(`Pagamento final recebido (${brl0(v)})`); }
    if (a.pacote) { d.pacote = a.pacote === 'sob medida' ? 'sob' : a.pacote; if (a.valor === undefined && c.cfg.precos[d.pacote]) d.valor = c.cfg.precos[d.pacote]; }
    if (a.valor !== undefined) d.valor = num(a.valor);
    if (typeof a.manutencao === 'boolean') d.manut = a.manutencao;
    if (a.nicho !== undefined) { if (!NICHOS[a.nicho]) return 'Nicho inválido. Use odonto, estetica, salao ou outro.'; if (a.nicho !== d.nicho) { d.nicho = a.nicho; add('Nicho do site: ' + NICHOS[a.nicho]); } }
    if (a.site !== undefined) { const sl = linkOk(a.site); if (sl === null) return 'Esse link do site não parece certo. Mande algo como clinica.com.br.'; d.site = sl; add(sl ? 'Link do site: ' + sl : 'Link do site apagado'); }
    if (a.quem) { const q = quemId(c, a.quem); if (q) { d.resp = q; add(`Agora com ${q === 'todos' ? 'os dois' : nomeHist(c, q)}`); } }
    if (a.proximo_passo !== undefined) { d.prox = String(a.proximo_passo).trim().slice(0, 120); d.prox_data = d.prox ? okData(a.quando) || H : null; add(d.prox ? `Próximo passo: ${d.prox} (${dm(d.prox_data)})` : 'Próximo passo concluído'); }
    if (Array.isArray(a.material) && a.material.length) { d.material = { ...(d.material || {}) }; (a.material.includes('tudo') ? MATERIAL.map((m) => m[0]) : a.material).forEach((k: string) => { if (MATERIAL.some((m) => m[0] === k)) d.material[k] = true; }); add('Material recebido: ' + (a.material.includes('tudo') ? 'tudo' : a.material.join(', '))); }
    if (a.pedido_extra) { const p = String(a.pedido_extra).trim().slice(0, 600); const pr = num(a.preco_extra); if (!d.extra || d.extra.pedido !== p) d.extra = { pedido: p, em: H, preco: pr, status: pr !== null ? 'respondido' : 'aguardando' }; }
    if (a.preco_extra !== undefined && d.extra && !a.pedido_extra) { const pr = num(a.preco_extra); if (pr !== null) d.extra = { ...d.extra, preco: pr, status: d.extra.status === 'passado' ? 'passado' : 'respondido' }; }
    if (a.extra_passado && d.extra) { d.extra = { ...d.extra, status: 'passado' }; add('Preço do extra passado ao cliente'); }
    if (a.follow_up_feito) { d.fu = [...(d.fu || []), H]; add('Follow-up feito'); }
    if (a.mensalidade_paga !== undefined) { const ym = /^\d{4}-\d{2}$/.test(a.mensalidade_paga || '') ? a.mensalidade_paga : H.slice(0, 7); const pg = [...(d.manut_pagos || [])]; if (!pg.includes(ym)) pg.push(ym); d.manut_pagos = pg; add(`Mensalidade de ${ym} recebida`); }
    if (a.anotacao) d.notas = (d.notas ? d.notas + '\n' : '') + `${dm(H)}: ${String(a.anotacao).slice(0, 500)}`;
    const k = chaveEtapa(a.etapa);
    if (k && k !== antes.etapa) {
      if (k === 'pronto' && !d.site) return 'Para marcar "Site pronto", mande o link do site (site).';
      if (k === 'pronto' && !d.print) return 'Falta o print do site inteiro: ele só pode ser posto pelo app (abrir o cliente > Site pronto).';
      if (k === 'fechado' && !pago(d.entrada)) return 'Para marcar como Fechado, informe a entrada (entrada_valor). Só conta como fechado quando a entrada cai.';
      d.etapa = k; d.datas = { ...(d.datas || {}), [k]: H }; if (ABERTAS.includes(antes.etapa) && !a.proximo_passo) { d.prox = ''; d.prox_data = null; }
      if (k === 'producao') d.material = Object.fromEntries(MATERIAL.map(([m]) => [m, true]));
      add(`${ETQ[antes.etapa] || antes.etapa} → ${ETQ[k]}`);
    }
    const ef = aplicaRegras(c, antes, d, add);
    await grava(c, 'leads', ld.id, d); for (const f of ef) await f();
    return `"${d.nome}" atualizado (${ETQ[d.etapa]}).` + (feito.length ? '\n- ' + feito.join('\n- ') : '');
  }
  throw new Error('Ferramenta desconhecida: ' + nome);
}
