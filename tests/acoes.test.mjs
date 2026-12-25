// O que o chat pode fazer no Painel. Rode: node --experimental-strip-types tests/acoes.test.mjs
import assert from 'node:assert/strict';
import { agir, devolve, FERRAMENTAS, ferramentasPara, igual, paraApp, procurar } from '../supabase/functions/claude-painel/acoes.ts';
const H = '2026-12-25'; // sexta
const novo = () => ({
  config: { perfil: { areas: ['Pessoal', 'Edição'], cats_saida: ['Mercado', 'Outros'], cats_entrada: ['Renda', 'Outros'], nichos: [{ id: 'n1', nome: 'Beleza' }], fixas: [{ titulo: 'Academia', hora: '17:30', dias: [1, 5], area: 'Pessoal' }] } },
  tarefas: { t1: { titulo: 'Editar Reels', data: '2026-12-24', hora: null, periodo: 'Tarde', area: 'Edição', feito: false, plano: 'p1', passo: 'a' }, fx: { titulo: 'Academia', data: H, hora: '17:30', periodo: 'Tarde', area: 'Pessoal', feito: false, fixa: true } },
  lembretes: { l1: { texto: 'Pagar boleto', data: H, hora: '18:00', feito: false } },
  ideias: { i1: { titulo: 'Reels', texto: 'Pontos:\n- um\n- dois', criado: 1, atualizado: 1 } },
  planos: { p1: { titulo: 'Postar', horizonte: 'mes', periodo: '2026-12', status: 'Ativo', passos: [{ id: 'a', texto: 'Editar', feito: false }] }, p2: { titulo: 'Leads', alvo: 50, atual: 3, auto: 'abordados', status: 'Ativo', passos: [] } },
  lancamentos: { d1: { tipo: 'saida', valor: 30, data: H, categoria: 'Mercado', descricao: 'Pão' }, d2: { tipo: 'saida', valor: 12.5, data: '2026-10-02', categoria: 'Outros', descricao: 'Café' } },
  projetos: { x1: { academia: 'Studio Bella', etapa: 'Mensagem enviada', datas: { abordado: '2026-12-20' }, notas: '' } }, clientes: { c1: { nome: 'Padaria do João' } }, dias: {}, videos: {}, treinos: {},
});
let B = novo(); const ler = { um: async (c, id) => structuredClone((B[c] || {})[id] ?? null), lista: async (c, desde) => Object.entries(B[c] || {}).filter(([, d]) => !desde || d.data >= desde).map(([id, data]) => ({ id, data: structuredClone(data) })) };
const faz = async (n, a) => { const r = await agir(n, a, ler, H, 1000); for (const l of r.linhas) for (const m of l.mud) { if (m.depois) B[m.c][m.id] = m.depois; else delete B[m.c][m.id]; } return r; };
// desfaz como o app faz
const desfaz = (r) => { for (const l of r.linhas.map(paraApp).reverse()) for (const m of l.mud.slice().reverse()) { if (!m.a) delete B[m.c][m.id]; else if (!m.d) B[m.c][m.id] = m.a; else Object.assign(B[m.c][m.id], m.a); } };
const so = (o) => Object.values(o);

// cada ação, desfeita, devolve o banco como estava
for (const [n, a, confere] of [
  ['criar_tarefas', { tarefas: [{ titulo: 'Ligar para o Pedro', data: '2026-12-26', hora: '9:00' }, { titulo: 'Revisar edição' }] }, (r) => { const l = so(B.tarefas), p = l.find((x) => x.titulo === 'Ligar para o Pedro'); assert.deepEqual([p.data, p.hora, p.periodo, p.area, p.feito], ['2026-12-26', '09:00', 'Manhã', 'Pessoal', false]); assert.equal(l.find((x) => x.titulo === 'Revisar edição').area, 'Edição'); assert.equal(r.linhas[0].s, 'amanhã às 09:00'); }],
  ['criar_lembretes', { lembretes: [{ texto: 'Comprar café', hora: '20:00' }] }, () => assert.equal(so(B.lembretes).length, 2)],
  ['criar_ideias', { ideias: [{ titulo: 'Nova', texto: '- ponto' }] }, () => assert.equal(so(B.ideias)[1].texto, '- ponto')],
  ['criar_meta', { titulo: 'Fechar 4 sites', horizonte: 'semana', alvo: 4, passos: ['Listar', 'Ligar'] }, () => { const g = so(B.planos).at(-1); assert.equal(g.periodo, '2026-12-21'); assert.equal(g.passos.length, 2); }],
  ['criar_treino', { nome: 'Perna', exercicios: [{ nome: 'Agachamento', grupo: 'pernas', series: 4, reps: 8, carga: 60 }, { nome: 'Esteira', grupo: 'cardio', minutos: 20 }] }, () => { const t = so(B.treinos)[0]; assert.equal(t.exercicios[0].series.length, 4); assert.deepEqual(t.grupos, ['pernas', 'cardio']); }],
  ['criar_entrega', { titulo: 'Reels', cliente: 'padaria', entrega: '2026-12-28' }, () => assert.equal(so(B.videos)[0].cliente, 'Padaria do João')],
  ['cadastrar_lead', { nome: 'Barbearia Zé', nicho: 'beleza' }, () => assert.equal(so(B.projetos)[1].nicho, 'n1')],
  ['registrar_dia', { sono_horas: 7.5, humor: 4 }, () => assert.equal(B.dias[H].sono_h, 7.5)],
  ['lancar_dinheiro', { lancamentos: [{ tipo: 'saida', valor: 1234.567, descricao: 'Extra', categoria: 'mercado' }] }, (r) => { const x = so(B.lancamentos).at(-1); assert.deepEqual([x.valor, x.categoria, x.data], [1234.57, 'Mercado', H]); assert.equal(r.linhas[0].t, 'R$ 1.234,57, Extra'); }],
  ['mudar_tarefas', { tarefas: [{ id: 't1', feito: true }] }, (r) => { assert.equal(B.tarefas.t1.feito, true); assert.equal(B.planos.p1.passos[0].feito, true); assert.equal(B.planos.p1.status, 'Concluído'); assert.equal(r.linhas[0].v, 'Tarefa feita'); }],
  ['mudar_tarefas', { tarefas: [{ id: 't1', data: H, hora: '20:00' }, { id: 'fx', hora: '' }] }, () => { assert.equal(B.tarefas.t1.periodo, 'Noite'); assert.equal(B.tarefas.fx.hora, null); }],
  ['mudar_lembretes', { lembretes: [{ id: 'l1', feito: true }] }, () => assert.equal(B.lembretes.l1.feito, true)],
  ['mudar_ideia', { id: 'i1', acrescentar: '- três' }, () => assert.equal(B.ideias.i1.texto, 'Pontos:\n- um\n- dois\n- três')],
  ['mudar_ideia', { id: 'i1', trocar_de: '- um\n', trocar_para: '' }, () => assert.equal(B.ideias.i1.texto, 'Pontos:\n- dois')],
  ['mudar_ideia', { id: 'i1', arquivada: true }, () => assert.equal(B.ideias.i1.arquivada, true)],
  ['mudar_meta', { id: 'p1', novos_passos: ['Postar'], passos_feitos: ['a'] }, () => { assert.equal(B.planos.p1.passos.length, 2); assert.equal(B.planos.p1.status, 'Ativo'); }],
  ['mudar_lancamentos', { lancamentos: [{ id: 'd1', valor: 35 }] }, () => assert.equal(B.lancamentos.d1.valor, 35)],
  ['mudar_lead', { id: 'x1', etapa: 'Interessado', anotacao: 'Quer agenda' }, () => { assert.deepEqual(B.projetos.x1.datas, { abordado: '2026-12-20', respondeu: H, interessado: H }); assert.match(B.projetos.x1.notas, /^25\/12: Quer/); }],
  ['mudar_rotina', { remover: ['academia'], adicionar: [{ titulo: 'Inglês', dias: [2], hora: '19:00' }] }, () => { assert.deepEqual(B.config.perfil.fixas.map((f) => f.titulo), ['Inglês']); assert.equal(B.tarefas.fx.apagada, true); }],
  ['apagar', { tipo: 'tarefa', ids: ['t1', 'fx'] }, () => { assert.ok(!B.tarefas.t1); assert.equal(B.tarefas.fx.apagada, true); }],
  ['apagar', { tipo: 'ideia', ids: ['i1'] }, (r) => { assert.ok(!B.ideias.i1); assert.equal(r.linhas[0].v, 'Ideia apagada'); }],
  ['apagar', { tipo: 'lancamento', ids: ['d1'] }, (r) => assert.equal(r.linhas[0].t, 'R$ 30,00, Pão')],
]) { B = novo(); const r = await faz(n, a); assert.ok(r.linhas.length && !r.ruim, n + ': ' + r.diz); confere(r); desfaz(r); const base = novo(); for (const c of Object.keys(base)) for (const id of new Set([...Object.keys(base[c]), ...Object.keys(B[c])])) for (const k of Object.keys({ ...base[c][id], ...B[c][id] })) assert.ok(igual((base[c][id] || {})[k], B[c][id] && B[c][id][k]), `${n} não voltou: ${c}/${id}.${k}`); }

// erros não gravam nada, e um item ruim não derruba os outros
B = novo(); const intacto = structuredClone(B);
for (const [n, a, msg] of [['mudar_tarefas', { tarefas: [{ id: 'zz', feito: true }] }, /não achei/], ['criar_tarefas', { tarefas: [{ titulo: 'X', data: '2026-02-30' }] }, /data inválida/], ['criar_tarefas', { tarefas: [{ titulo: 'X', hora: '25:00' }] }, /horário inválido/], ['lancar_dinheiro', { lancamentos: [{ tipo: 'saida', valor: 0, descricao: 'x' }] }, /maior que zero/], ['mudar_ideia', { id: 'i1', trocar_de: '- ', trocar_para: '' }, /aparece 2 vezes/], ['mudar_meta', { id: 'p2', atual: 9 }, /conta sozinha/], ['cadastrar_lead', { nome: 'studio bella' }, /já está/], ['mudar_rotina', { remover: ['Natação'] }, /Não achei/], ['registrar_dia', { sono_horas: 30 }, /limite/], ['mudar_tarefas', { tarefas: [{ id: 't1', feito: false }] }, /nada mudou/], ['apagar', { tipo: 'tarefa', ids: Array.from({ length: 41 }, (_, i) => 'k' + i) }, /no máximo/], ['criar_tarefas', {}, /vazia/], ['apagar', { tipo: 'config', ids: ['perfil'] }, /desconhecido/], ['inventada', {}, /desconhecida/]]) { const r = await faz(n, a); assert.ok(r.ruim, n); assert.match(r.diz, msg); assert.deepEqual(B, intacto, n); }
const misto = await faz('apagar', { tipo: 'tarefa', ids: ['t1', 'zz'] }); assert.equal(misto.linhas.length, 1); assert.match(misto.diz, /Feito[\s\S]*Não fiz/);

// procurar acha o que é antigo e soma
B = novo(); const p = JSON.parse(await procurar({ tipo: 'lancamento', texto: 'cafe', ate: '2026-10-31' }, ler)); assert.deepEqual([p.total, p.soma_saidas, p.itens[0].id], [1, 12.5, 'd2']); assert.match(await procurar({ tipo: 'ideia', id: 'i1' }, ler), /dois/);
// com anexo não dá para mudar, apagar nem lançar direto
const an = ferramentasPara(true).map((f) => f.name); assert.ok(!an.some((n) => /^(mudar|apagar|lancar|registrar)/.test(n)) && an.includes('criar_tarefas')); assert.equal(ferramentasPara(false).length, FERRAMENTAS.length);
// depois de uma troca de modelo no meio, o pensamento e as ferramentas de antes não voltam
assert.deepEqual(devolve([{ type: 'thinking' }, { type: 'text' }, { type: 'tool_use' }, { type: 'fallback' }, { type: 'thinking' }, { type: 'tool_use' }]).map((b) => b.type), ['text', 'fallback', 'thinking', 'tool_use']); assert.equal(devolve([{ type: 'thinking' }, { type: 'tool_use' }]).length, 2);
console.log('acoes: tudo certo');
