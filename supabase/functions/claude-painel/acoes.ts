// O que o Claude pode fazer no Painel durante a conversa. Aqui só se decide o que muda (testado em tests/acoes.test.mjs);
// quem lê e grava é o index.ts, com o login da própria pessoa.
// Cada linha feita guarda o antes e o depois, para o app mostrar e oferecer "Desfazer".
import { ajustarTarefasCriadas, aplicarRotina, slug } from '../mcp/rotina.ts';
import { CATS } from './receber.ts';

// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;
export type Reg = { id: string; data: Obj };
export type Ler = { um: (colecao: string, id: string) => Promise<Obj | null>; lista: (colecao: string, desde?: string) => Promise<Reg[]> };
export type Mud = { c: string; id: string; antes: Obj | null; depois: Obj | null };
export type Linha = { v: string; t: string; s: string; mud: Mud[] };
export type Feito = { linhas: Linha[]; diz: string; ruim?: boolean };

const AREAS = ['Pessoal', 'Trabalho', 'Estudo', 'Saúde', 'Casa'], PER = ['Manhã', 'Tarde', 'Noite'], VSTAT = ['A fazer', 'Editando', 'Revisão', 'Entregue'], MSTAT = ['Ativo', 'Pausado', 'Concluído'];
const PAREAS = ['Carreira e negócio', 'Dinheiro', 'Saúde e corpo', 'Estudo', 'Pessoal', 'Relacionamentos', 'Experiências'];
const ETAPAS = ['Prospectar', 'Mensagem enviada', 'Respondeu', 'Interessado', 'Proposta enviada', 'Negociando', 'Fechado', 'Perdido'];
const FUNIL = ['abordado', 'respondeu', 'interessado', 'proposta', 'fechado'], ETAPA_KEY: Record<string, string> = { 'Mensagem enviada': 'abordado', Respondeu: 'respondeu', Interessado: 'interessado', 'Proposta enviada': 'proposta', Negociando: 'proposta', Fechado: 'fechado' };
const GRUPOS = ['peito', 'costas', 'ombro', 'trapezio', 'biceps', 'triceps', 'antebraco', 'pernas', 'posterior', 'gluteos', 'panturrilha', 'abdomen', 'cardio'];
// tipo que o Claude usa -> [coleção, nome para a pessoa, campo do título]
const TIPOS: Record<string, [string, string, string]> = { tarefa: ['tarefas', 'Tarefa', 'titulo'], lembrete: ['lembretes', 'Lembrete', 'texto'], lancamento: ['lancamentos', 'Lançamento', 'descricao'], ideia: ['ideias', 'Ideia', 'titulo'], meta: ['planos', 'Meta', 'titulo'], treino: ['treinos', 'Treino', 'nome'], entrega: ['videos', 'Entrega', 'titulo'], lead: ['projetos', 'Lead', 'academia'] };
const MAX = 40;

const tx = { type: 'string' }, nu = { type: 'number' }, bo = { type: 'boolean' }, DATA = { ...tx, description: 'AAAA-MM-DD' }, HORA = { ...tx, description: 'HH:MM' }, HORA_M = { ...tx, description: 'HH:MM; vazio tira o horário' };
const obj = (properties: Obj, required: string[] = []) => ({ type: 'object' as const, additionalProperties: false, properties, required });
const li = (items: Obj) => ({ type: 'array', items });
const DIAS = { type: 'array', items: { type: 'integer' }, description: '0 = domingo ... 6 = sábado' };
export const FERRAMENTAS = [
  { name: 'criar_tarefas', description: 'Cria tarefas. Sem data, vale hoje. O período sai do horário.', input_schema: obj({ tarefas: li(obj({ titulo: tx, data: DATA, hora: HORA, periodo: { ...tx, enum: PER }, area: { ...tx, description: 'Uma das areas_das_tarefas' } }, ['titulo'])) }, ['tarefas']) },
  { name: 'criar_lembretes', description: 'Cria lembretes. Com horário, o celular avisa na hora. Sem data, vale hoje.', input_schema: obj({ lembretes: li(obj({ texto: tx, data: DATA, hora: HORA }, ['texto'])) }, ['lembretes']) },
  { name: 'criar_ideias', description: 'Guarda notas novas em Ideias. Serve para ideias e para pontos soltos da conversa. Para somar pontos a uma nota que já existe, use mudar_ideia.', input_schema: obj({ ideias: li(obj({ titulo: { ...tx, description: 'Curto' }, texto: { ...tx, description: 'Texto simples; pode ter linhas começando com "- "' } }, ['titulo'])) }, ['ideias']) },
  { name: 'criar_meta', description: 'Cria uma meta em Planos, com passos se fizer sentido.', input_schema: obj({ titulo: tx, horizonte: { ...tx, enum: ['semana', 'mes', 'ano', 'longo'] }, quando: { ...DATA, description: 'Qualquer dia da semana, do mês ou do ano da meta; padrão hoje' }, area: { ...tx, enum: PAREAS }, motivo: tx, alvo: { ...nu, description: 'Número para medir, se houver' }, unidade: tx, passos: li(tx) }, ['titulo', 'horizonte']) },
  { name: 'criar_treino', description: 'Cria um treino montado em Treinos.', input_schema: obj({ nome: tx, data: DATA, notas: tx, exercicios: li(obj({ nome: tx, grupo: { ...tx, enum: GRUPOS }, series: nu, reps: nu, carga: { ...nu, description: 'kg' }, minutos: { ...nu, description: 'só cardio' } }, ['nome', 'grupo'])) }, ['nome', 'exercicios']) },
  { name: 'criar_entrega', description: 'Cria uma entrega de trabalho (vídeo, logo, site) em Trabalho.', input_schema: obj({ titulo: tx, cliente: tx, entrega: DATA, status: { ...tx, enum: VSTAT }, quantidade: nu, notas: tx }, ['titulo']) },
  { name: 'cadastrar_lead', description: 'Cadastra um lead na prospecção pessoal. Entra como mensagem enviada hoje, a não ser que abordado seja false.', input_schema: obj({ nome: tx, nicho: { ...tx, description: 'Um dos nichos dos dados' }, segmento: tx, cidade: tx, instagram: tx, telefone: tx, canal: { ...tx, enum: ['Instagram', 'WhatsApp', 'Ligação', 'Pessoalmente'] }, notas: tx, abordado: bo }, ['nome']) },
  { name: 'registrar_dia', description: 'Registra sono, exercício, água e humor de um dia. Só muda o que você passar.', input_schema: obj({ data: DATA, sono_horas: nu, exercicio_min: nu, agua_litros: nu, humor: { ...nu, description: '1 a 5' } }) },
  { name: 'lancar_dinheiro', description: 'Lança entradas e saídas que a pessoa contou na conversa, com o valor que ela disse.', input_schema: obj({ lancamentos: li(obj({ tipo: { ...tx, enum: ['entrada', 'saida'] }, valor: { ...nu, description: 'Em reais, positivo' }, descricao: tx, categoria: tx, data: DATA }, ['tipo', 'valor', 'descricao'])) }, ['lancamentos']) },
  { name: 'mudar_tarefas', description: 'Marca como feita, desmarca, renomeia ou muda o dia e o horário de tarefas. Só muda o que você passar.', input_schema: obj({ tarefas: li(obj({ id: tx, feito: bo, titulo: tx, data: DATA, hora: HORA_M, periodo: { ...tx, enum: PER }, area: tx }, ['id'])) }, ['tarefas']) },
  { name: 'mudar_lembretes', description: 'Marca como feito, muda o texto, o dia ou o horário de lembretes.', input_schema: obj({ lembretes: li(obj({ id: tx, feito: bo, texto: tx, data: DATA, hora: HORA_M }, ['id'])) }, ['lembretes']) },
  { name: 'mudar_ideia', description: 'Muda uma nota de Ideias: acrescenta pontos no fim, troca ou tira um trecho, renomeia, arquiva. Para trocar ou tirar um trecho, leia antes a nota inteira com procurar.', input_schema: obj({ id: tx, acrescentar: { ...tx, description: 'Texto que entra no fim' }, trocar_de: { ...tx, description: 'Trecho exato que existe na nota' }, trocar_para: { ...tx, description: 'O que fica no lugar; vazio tira o trecho' }, titulo: tx, arquivada: bo }, ['id']) },
  { name: 'mudar_meta', description: 'Atualiza uma meta: número atual, alvo, situação, nome e passos.', input_schema: obj({ id: tx, titulo: tx, atual: nu, alvo: nu, status: { ...tx, enum: MSTAT }, novos_passos: li(tx), passos_feitos: { ...li(tx), description: 'ids dos passos' }, passos_a_fazer: { ...li(tx), description: 'ids dos passos para desmarcar' }, tirar_passos: { ...li(tx), description: 'ids dos passos' } }, ['id']) },
  { name: 'mudar_lancamentos', description: 'Corrige lançamentos de dinheiro.', input_schema: obj({ lancamentos: li(obj({ id: tx, valor: nu, descricao: tx, categoria: tx, data: DATA, tipo: { ...tx, enum: ['entrada', 'saida'] } }, ['id'])) }, ['lancamentos']) },
  { name: 'mudar_entrega', description: 'Muda a situação, a data, o cliente, o nome ou as anotações de uma entrega de trabalho.', input_schema: obj({ id: tx, status: { ...tx, enum: VSTAT }, entrega: DATA, titulo: tx, cliente: tx, notas: tx }, ['id']) },
  { name: 'mudar_lead', description: 'Muda a etapa de um lead e/ou acrescenta uma anotação.', input_schema: obj({ id: tx, etapa: { ...tx, enum: ETAPAS }, anotacao: tx }, ['id']) },
  { name: 'mudar_rotina', description: 'Muda a rotina fixa (tarefas que se repetem toda semana) de uma data em diante. Para um dia só, use as tarefas.', input_schema: obj({ a_partir_de: DATA, adicionar: li(obj({ titulo: tx, hora: HORA, dias: DIAS, area: tx }, ['titulo', 'dias'])), remover: { ...li(tx), description: 'Títulos das fixas' }, alterar: li(obj({ titulo: { ...tx, description: 'Título atual' }, novo_titulo: tx, hora: HORA, dias: DIAS, area: tx }, ['titulo'])) }) },
  { name: 'apagar', description: 'Apaga itens pelo id. A pessoa pode desfazer pelo app.', input_schema: obj({ tipo: { ...tx, enum: Object.keys(TIPOS) }, ids: li(tx) }, ['tipo', 'ids']) },
  { name: 'procurar', description: 'Procura no Painel inteiro o que não está nos dados: itens antigos, feitos, arquivados ou o texto completo de uma nota. Devolve os ids.', input_schema: obj({ tipo: { ...tx, enum: Object.keys(TIPOS) }, id: { ...tx, description: 'Para ler um item inteiro' }, texto: tx, de: DATA, ate: DATA }, ['tipo']) },
];
// com print ou PDF na mensagem o Claude só cria e propõe: nada do que está escrito no arquivo consegue mudar ou apagar o que já existe
const COM_ANEXO = new Set(['criar_tarefas', 'criar_lembretes', 'criar_ideias', 'criar_meta', 'criar_treino', 'criar_entrega', 'cadastrar_lead', 'procurar']);
export const ferramentasPara = (anexo: boolean) => (anexo ? FERRAMENTAS.filter((f) => COM_ANEXO.has(f.name)) : FERRAMENTAS);

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const txt = (s: unknown, n: number) => String(s ?? '').trim().slice(0, n);
const okData = (d: unknown) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d ? d : null);
const okHora = (h: unknown) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(h ?? '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? m[1].padStart(2, '0') + ':' + m[2] : null; };
const perDe = (h: string) => (+h.slice(0, 2) < 12 ? 'Manhã' : +h.slice(0, 2) < 18 ? 'Tarde' : 'Noite');
const addDias = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const segunda = (d: string) => addDias(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
const num = (v: unknown, max = 1e9) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
const brl = (v: number) => 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const novoId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);
const lista = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined).slice(0, MAX) : []);
class Erro extends Error {}

export async function agir(nome: string, a: Obj, ler: Ler, hoje: string, em = Date.now()): Promise<Feito> {
  const linhas: Linha[] = [], naoDeu: string[] = [], mexidos = new Map<string, Obj | null>(); let mud: Mud[] = [];
  const pega = async (c: string, id: unknown) => { const k = c + '/' + id; return mexidos.has(k) ? mexidos.get(k)! : typeof id === 'string' && id ? await ler.um(c, id) : null; };
  const poe = (c: string, id: string, antes: Obj | null, depois: Obj | null) => { mexidos.set(c + '/' + id, depois); mud.push({ c, id, antes, depois }); };
  const linha = (v: string, t: string, s: string) => { linhas.push({ v, t: t.slice(0, 160), s, mud }); mud = []; };
  const dia = (d: string) => (d === hoje ? 'hoje' : d === addDias(hoje, 1) ? 'amanhã' : d === addDias(hoje, -1) ? 'ontem' : `${d.slice(8)}/${d.slice(5, 7)}${d.slice(0, 4) === hoje.slice(0, 4) ? '' : '/' + d.slice(0, 4)}`);
  const quando = (d: string, h?: string | null) => dia(d) + (h ? ' às ' + h : '');
  // data ou horário que não dá para entender vira erro, para o Claude corrigir em vez de gravar no dia errado
  const data = (v: unknown, padrao: string) => { if (v === undefined || v === null || v === '') return padrao; const d = okData(v); if (!d) throw new Erro(`data inválida: ${v}`); return d; };
  const hora = (v: unknown) => { if (v === undefined || v === null || v === '') return null; const h = okHora(v); if (!h) throw new Erro(`horário inválido: ${v}`); return h; };
  // um item com problema não derruba os outros
  const cada = async (l: Obj[], f: (x: Obj) => Promise<void> | void) => { for (const x of l) { mud = []; try { await f(x); } catch (e) { mud = []; if (!(e instanceof Erro)) throw e; naoDeu.push(e.message); } } };
  let pf: Obj | null = null; const perfil = async () => (pf ??= (await pega('config', 'perfil')) || {});
  const daLista = (v: unknown, d: string[]) => (Array.isArray(v) && v.length ? (v as string[]) : d), acha = (l: string[], v: unknown) => l.find((x) => norm(x) === norm(v));
  const areas = async () => daLista((await perfil()).areas, AREAS);
  const areaDe = async (v: unknown, titulo: string) => { const l = await areas(); return acha(l, v) || l.find((x) => norm(titulo).includes(norm(x))) || l[0]; };
  const catDe = async (tipo: string, v: unknown) => { const p = await perfil(), l = tipo === 'entrada' ? daLista(p.cats_entrada, CATS.entrada) : daLista(p.cats_saida, CATS.saida); return acha(l, v) || acha(l, 'Outros') || l[l.length - 1]; };
  const falta = (c: string, id: unknown) => new Erro(`não achei ${c} com id "${id}"; use o id dos dados ou procurar`);
  const muda = (c: string, id: string, antes: Obj, novo: Obj) => { const depois = { ...antes, ...novo }; if (igual(antes, depois)) throw new Erro('nada mudou: já estava assim'); poe(c, id, antes, depois); return depois; };
  const passo = (texto: unknown) => ({ id: 'p' + novoId().slice(0, 10), texto: txt(texto, 160), feito: false });

  await cada([a], async () => {
    if (nome === 'criar_tarefas') await cada(lista(a.tarefas), async (x) => {
      const titulo = txt(x.titulo, 160); if (!titulo) throw new Erro('tarefa sem título'); const h = hora(x.hora), d = data(x.data, hoje);
      const doc = { titulo, data: d, hora: h, periodo: h ? perDe(h) : PER.includes(x.periodo) ? x.periodo : 'Manhã', area: await areaDe(x.area, titulo), feito: false, criado: em + linhas.length };
      poe('tarefas', novoId(), null, doc); linha('Tarefa criada', titulo, quando(d, h));
    });
    else if (nome === 'criar_lembretes') await cada(lista(a.lembretes), (x) => {
      const texto = txt(x.texto, 140); if (!texto) throw new Erro('lembrete sem texto'); const h = hora(x.hora), d = data(x.data, hoje);
      poe('lembretes', novoId(), null, { texto, data: d, hora: h, feito: false, criado: em + linhas.length }); linha('Lembrete criado', texto, quando(d, h));
    });
    else if (nome === 'criar_ideias') await cada(lista(a.ideias), (x) => {
      const titulo = txt(x.titulo, 140); if (!titulo) throw new Erro('ideia sem título');
      poe('ideias', novoId(), null, { titulo, texto: txt(x.texto, 12000), area: '', criado: em + linhas.length, atualizado: em + linhas.length }); linha('Ideia guardada', titulo, '');
    });
    else if (nome === 'criar_meta') {
      const titulo = txt(a.titulo, 100); if (!titulo) throw new Erro('meta sem título'); const hz = ['semana', 'mes', 'ano', 'longo'].includes(a.horizonte) ? a.horizonte : 'mes', d = data(a.quando, hoje), alvo = num(a.alvo) || null, passos = lista(a.passos).map(passo).filter((p) => p.texto);
      poe('planos', novoId(), null, { titulo, motivo: txt(a.motivo, 400), area: PAREAS.includes(a.area) ? a.area : 'Pessoal', status: 'Ativo', alvo, atual: 0, unidade: txt(a.unidade, 24), auto: null, criado: em, horizonte: hz, periodo: hz === 'semana' ? segunda(d) : hz === 'mes' ? d.slice(0, 7) : hz === 'ano' ? d.slice(0, 4) : null, passos });
      linha('Meta criada', titulo, [{ semana: 'da semana', mes: 'do mês', ano: 'do ano', longo: 'de longo prazo' }[hz as 'semana'], passos.length ? `${passos.length} ${passos.length === 1 ? 'passo' : 'passos'}` : ''].filter(Boolean).join(', '));
    } else if (nome === 'criar_treino') {
      const exercicios = lista(a.exercicios).slice(0, 20).map((e) => {
        const nm = txt(e.nome, 60), grupo = GRUPOS.includes(e.grupo) ? e.grupo : undefined; if (grupo === 'cardio') return { nome: nm, grupo, tipo: 'cardio', minutos: num(e.minutos, 1440) || null, distancia_km: null, intensidade: 'Moderada' };
        const n = Math.min(8, Math.max(1, Math.round(num(e.series) || 3))), reps = Math.min(50, Math.max(1, Math.round(num(e.reps) || 10))), carga = num(e.carga, 1000) || null; return { nome: nm, grupo, tipo: 'forca', series: Array.from({ length: n }, () => ({ reps, carga })) };
      }).filter((e) => e.nome); if (!exercicios.length) throw new Erro('faltaram os exercícios');
      const d = data(a.data, hoje), t = txt(a.nome, 60) || 'Treino'; poe('treinos', novoId(), null, { nome: t, grupos: GRUPOS.filter((g) => exercicios.some((e) => e.grupo === g)), data: d, duracao_min: null, exercicios, notas: txt(a.notas, 200), criado: em });
      linha('Treino criado', t, `${dia(d)}, ${exercicios.length} ${exercicios.length === 1 ? 'exercício' : 'exercícios'}`);
    } else if (nome === 'criar_entrega') {
      const titulo = txt(a.titulo, 80); if (!titulo) throw new Erro('entrega sem nome'); const d = data(a.entrega, hoje), cliente = await clienteDe(a.cliente);
      poe('videos', novoId(), null, { titulo, qtd: Math.min(999, Math.max(1, Math.round(num(a.quantidade) || 1))), valor: null, pago: null, cliente, entrega: d, status: VSTAT.includes(a.status) ? a.status : 'A fazer', pasta: '', template: '', link: '', notas: txt(a.notas, 2000), criado: em }); linha('Entrega criada', titulo, [cliente, 'para ' + dia(d)].filter(Boolean).join(', '));
    } else if (nome === 'cadastrar_lead') {
      const n = txt(a.nome, 80); if (!n) throw new Erro('lead sem nome'); const ja = (await ler.lista('projetos')).find((x) => norm(x.data.academia) === norm(n)); if (ja) throw new Erro(`"${n}" já está na prospecção (id ${ja.id}); use mudar_lead`);
      const ns: Obj[] = daLista((await perfil()).nichos, []) as unknown as Obj[], nicho = a.nicho ? ns.find((x) => x && (norm(x.id) === norm(a.nicho) || norm(x.nome) === norm(a.nicho))) : null, ab = a.abordado !== false;
      poe('projetos', novoId(), null, { academia: n, nicho: nicho ? nicho.id : null, segmento: txt(a.segmento, 60) || null, cidade: txt(a.cidade, 40), instagram: txt(a.instagram, 60), telefone: txt(a.telefone, 30), canal: txt(a.canal, 20) || 'Instagram', etapa: ab ? 'Mensagem enviada' : 'Prospectar', datas: ab ? { abordado: hoje } : {}, notas: txt(a.notas, 2000), criado: em });
      linha('Lead cadastrado', n, ab ? 'abordado hoje' : 'para prospectar');
    } else if (nome === 'registrar_dia') {
      const d = data(a.data, hoje); if (d > hoje) throw new Erro('não dá para registrar um dia que ainda não chegou'); const v: Obj = {}, diz: string[] = [];
      const le = (k: string, campo: string, max: number, f: (n: number) => string) => { if (a[k] === undefined || a[k] === null) return; const n = num(a[k], max); if (n === null) throw new Erro(`${k} fora do limite (0 a ${max})`); v[campo] = n; diz.push(f(n)); };
      const pt = (n: number) => String(n).replace('.', ','); le('sono_horas', 'sono_h', 24, (n) => pt(n) + ' h de sono'); le('exercicio_min', 'exercicio_min', 1440, (n) => pt(n) + ' min de exercício'); le('agua_litros', 'agua_l', 15, (n) => pt(n) + ' L de água');
      if (a.humor !== undefined && a.humor !== null) { if (![1, 2, 3, 4, 5].includes(a.humor)) throw new Erro('humor vai de 1 a 5'); v.humor = a.humor; diz.push('humor ' + a.humor); }
      if (!diz.length) throw new Erro('faltou o que registrar'); const antes = await pega('dias', d); if (antes) muda('dias', d, antes, v); else poe('dias', d, null, { data: d, sono_h: null, exercicio_min: null, leitura_pag: null, agua_l: null, humor: null, energia: null, ...v }); linha('Dia registrado', diz.join(', '), dia(d));
    } else if (nome === 'lancar_dinheiro') await cada(lista(a.lancamentos), async (x) => {
      const valor = Math.round((num(x.valor) || 0) * 100) / 100; if (!(valor > 0)) throw new Erro('valor precisa ser maior que zero'); const tipo = x.tipo === 'entrada' ? 'entrada' : 'saida', d = data(x.data, hoje), categoria = await catDe(tipo, x.categoria), descricao = txt(x.descricao, 120);
      poe('lancamentos', novoId(), null, { tipo, valor, data: d, categoria, descricao, criado: em + linhas.length }); linha(tipo === 'entrada' ? 'Entrada lançada' : 'Gasto lançado', `${brl(valor)}${descricao ? ', ' + descricao : ''}`, `${categoria}, ${dia(d)}`);
    });
    else if (nome === 'mudar_tarefas') await cada(lista(a.tarefas), async (x) => {
      const t = await pega('tarefas', x.id); if (!t || t.apagada) throw falta('tarefa', x.id); const n: Obj = {};
      if (typeof x.feito === 'boolean') n.feito = x.feito; if (txt(x.titulo, 160)) n.titulo = txt(x.titulo, 160); if (x.data) n.data = data(x.data, hoje); if (x.area) n.area = acha(await areas(), x.area) || t.area;
      if (x.hora !== undefined && x.hora !== null) { n.hora = hora(x.hora); if (n.hora) n.periodo = perDe(n.hora); } if (!n.hora && PER.includes(x.periodo) && !(t.hora && n.hora === undefined)) n.periodo = x.periodo;
      const d = muda('tarefas', x.id, t, n);
      // tarefa que veio de uma meta marca o passo dela junto
      if (!!d.feito !== !!t.feito && t.plano && t.passo) { const g = await pega('planos', t.plano), s = g && lista(g.passos).find((p) => p.id === t.passo); if (g && s && !!s.feito !== !!d.feito) poe('planos', t.plano, g, comPassos(g, g.passos.map((p: Obj) => (p.id === t.passo ? { ...p, feito: !!d.feito } : p)))); }
      const so = Object.keys(n).filter((k) => !igual(n[k], t[k])).join() === 'feito'; linha(so ? (d.feito ? 'Tarefa feita' : 'Tarefa reaberta') : 'Tarefa mudada', d.titulo, quando(d.data, d.hora));
    });
    else if (nome === 'mudar_lembretes') await cada(lista(a.lembretes), async (x) => {
      const r = await pega('lembretes', x.id); if (!r) throw falta('lembrete', x.id); const n: Obj = {}; if (typeof x.feito === 'boolean') n.feito = x.feito; if (txt(x.texto, 140)) n.texto = txt(x.texto, 140); if (x.data) n.data = data(x.data, hoje); if (x.hora !== undefined && x.hora !== null) n.hora = hora(x.hora);
      const d = muda('lembretes', x.id, r, n); linha(n.feito === true ? 'Lembrete feito' : 'Lembrete mudado', d.texto, quando(d.data, d.hora));
    });
    else if (nome === 'mudar_ideia') {
      const i = await pega('ideias', a.id); if (!i) throw falta('ideia', a.id); const n: Obj = {}; let t = String(i.texto || '');
      if (a.trocar_de) { const de = String(a.trocar_de), k = t.split(de).length - 1; if (k !== 1) throw new Erro(k ? `o trecho aparece ${k} vezes na nota; passe um trecho maior` : 'não achei esse trecho na nota; leia a nota inteira com procurar'); t = t.replace(de, () => String(a.trocar_para ?? '')).replace(/\n{3,}/g, '\n\n').trim(); }
      if (txt(a.acrescentar, 8000)) { const novo = txt(a.acrescentar, 8000), base = t.trimEnd(); t = base ? base + (/(^|\n)- [^\n]*$/.test(base) && novo.startsWith('- ') ? '\n' : '\n\n') + novo : novo; }
      if (t.length > 40000) throw new Erro('a nota ficou grande demais; crie outra'); if (t !== String(i.texto || '')) n.texto = t; if (txt(a.titulo, 140)) n.titulo = txt(a.titulo, 140); if (typeof a.arquivada === 'boolean') { n.arquivada = a.arquivada; if (a.arquivada) n.fixada = false; }
      if (!Object.keys(n).some((k) => !igual(n[k], i[k] ?? (typeof n[k] === 'boolean' ? false : i[k])))) throw new Erro('nada mudou: já estava assim');
      const d = muda('ideias', a.id, i, { ...n, atualizado: em }); linha(n.arquivada ? 'Ideia arquivada' : 'Ideia mudada', d.titulo, a.trocar_de ? (a.trocar_para ? 'trecho trocado' : 'trecho tirado') : a.acrescentar ? 'pontos acrescentados' : '');
    } else if (nome === 'mudar_meta') {
      const g = await pega('planos', a.id); if (!g) throw falta('meta', a.id); const n: Obj = {}, diz: string[] = []; if (txt(a.titulo, 100)) n.titulo = txt(a.titulo, 100);
      if (num(a.atual) !== null) { if (g.auto) throw new Erro('esta meta conta sozinha; o número atual não pode ser mudado à mão'); n.atual = a.atual; diz.push(`${String(a.atual).replace('.', ',')}${num(a.alvo) || g.alvo ? ' de ' + String(num(a.alvo) || g.alvo).replace('.', ',') : ''}`); } if (num(a.alvo) !== null) n.alvo = a.alvo || null;
      let ps: Obj[] = lista(g.passos).map((p) => ({ ...p })); const ids = new Set(ps.map((p) => p.id)), todos = [...lista(a.passos_feitos), ...lista(a.passos_a_fazer), ...lista(a.tirar_passos)] as unknown as string[], sem = todos.find((x) => !ids.has(x)); if (sem) throw new Erro(`não achei o passo "${sem}" nesta meta`);
      const tem = (l: unknown, id: string) => (lista(l) as unknown as string[]).includes(id); ps = ps.filter((p) => !tem(a.tirar_passos, p.id)); ps.forEach((p) => { if (tem(a.passos_feitos, p.id)) p.feito = true; if (tem(a.passos_a_fazer, p.id)) p.feito = false; });
      const nv = lista(a.novos_passos).map(passo).filter((p) => p.texto); ps.push(...nv); if (todos.length || nv.length) { Object.assign(n, { passos: ps }); if (lista(a.passos_feitos).length || lista(a.passos_a_fazer).length) n.status = comPassos({ ...g, ...n }, ps).status; diz.push('passos atualizados'); }
      if (MSTAT.includes(a.status)) { n.status = a.status; diz.push(a.status.toLowerCase()); } const d = muda('planos', a.id, g, n); linha('Meta mudada', d.titulo, diz.join(', '));
    } else if (nome === 'mudar_lancamentos') await cada(lista(a.lancamentos), async (x) => {
      const l = await pega('lancamentos', x.id); if (!l) throw falta('lançamento', x.id); const n: Obj = {}; if (x.valor !== undefined && x.valor !== null) { n.valor = Math.round((num(x.valor) || 0) * 100) / 100; if (!(n.valor > 0)) throw new Erro('valor precisa ser maior que zero'); }
      if (x.descricao !== undefined && x.descricao !== null) n.descricao = txt(x.descricao, 120); if (x.data) n.data = data(x.data, hoje); if (x.tipo === 'entrada' || x.tipo === 'saida') n.tipo = x.tipo; if (x.categoria || (n.tipo && n.tipo !== l.tipo)) n.categoria = await catDe(n.tipo || l.tipo, x.categoria);
      const d = muda('lancamentos', x.id, l, n); linha('Lançamento mudado', `${brl(d.valor)}${d.descricao ? ', ' + d.descricao : ''}`, `${d.categoria}, ${dia(d.data)}`);
    });
    else if (nome === 'mudar_entrega') {
      const v = await pega('videos', a.id); if (!v) throw falta('entrega', a.id); const n: Obj = {}; if (VSTAT.includes(a.status)) n.status = a.status; if (a.entrega) n.entrega = data(a.entrega, hoje); if (txt(a.titulo, 80)) n.titulo = txt(a.titulo, 80); if (a.cliente) n.cliente = await clienteDe(a.cliente); if (a.notas !== undefined && a.notas !== null) n.notas = txt(a.notas, 2000);
      const d = muda('videos', a.id, v, n); linha('Entrega mudada', d.titulo, [d.status, d.entrega ? 'para ' + dia(d.entrega) : ''].filter(Boolean).join(', '));
    } else if (nome === 'mudar_lead') {
      const p = await pega('projetos', a.id); if (!p) throw falta('lead', a.id); const n: Obj = {};
      if (ETAPAS.includes(a.etapa)) { n.etapa = a.etapa; const k = ETAPA_KEY[a.etapa]; if (k) { const ds = { ...(p.datas || {}) }; FUNIL.slice(0, FUNIL.indexOf(k) + 1).forEach((x) => { ds[x] ||= hoje; }); n.datas = ds; } if (ETAPAS.indexOf(a.etapa) >= 2 && a.etapa !== 'Perdido') n.respondeu = true; }
      if (txt(a.anotacao, 500)) n.notas = (p.notas ? p.notas + '\n' : '') + `${hoje.slice(8)}/${hoje.slice(5, 7)}: ${txt(a.anotacao, 500)}`; const d = muda('projetos', a.id, p, n); linha('Lead mudado', d.academia, d.etapa || '');
    } else if (nome === 'mudar_rotina') {
      const p = await perfil(), ar = await areas(), ini = data(a.a_partir_de, hoje) < hoje ? hoje : data(a.a_partir_de, hoje), r = aplicarRotina(Array.isArray(p.fixas) ? p.fixas : [], ini, hoje, { adicionar: a.adicionar, remover: a.remover, alterar: a.alterar }, ar); if (r.erro) throw new Erro(r.erro); if (!r.resumo.length) throw new Erro('faltou dizer o que muda');
      poe('config', 'perfil', p, { ...p, fixas: r.fixas }); const ts = await ler.lista('tarefas', ini), porId = new Map(ts.map((t) => [t.id, t.data])); ajustarTarefasCriadas(ts, r.fixas, ini, ar).forEach((t) => poe('tarefas', t.id, porId.get(t.id)!, t.data));
      // fixa nova com o mesmo nome de uma que foi tirada: o app não recria tarefa apagada, então ela volta aqui
      ts.filter((t) => t.data.apagada && t.data.fixa && !t.data.feito).forEach((t) => { const f = r.fixas.find((x) => slug(x.titulo) === slug(t.data.titulo) && lista(a.adicionar).some((y) => slug(y.titulo) === slug(x.titulo)) && x.dias.includes(new Date(t.data.data + 'T12:00:00Z').getUTCDay()) && (!x.de || t.data.data >= x.de)); if (f) poe('tarefas', t.id, t.data, { ...t.data, apagada: false, titulo: f.titulo, hora: f.hora || null, periodo: f.hora ? perDe(f.hora) : 'Manhã' }); });
      linha('Rotina mudada', r.resumo.join(' '), '');
    } else if (nome === 'apagar') {
      const tp = TIPOS[a.tipo]; if (!tp) throw new Erro('tipo desconhecido'); const ids = [...new Set(Array.isArray(a.ids) ? a.ids : [])]; if (ids.length > MAX) throw new Erro(`apague no máximo ${MAX} por vez, com a confirmação da pessoa`);
      await cada(ids.map((id) => ({ id })), async ({ id }) => {
        const d = await pega(tp[0], id); if (!d || d.apagada) throw falta(tp[1].toLowerCase(), id); // tarefa da rotina fica marcada, senão o app cria de novo
        poe(tp[0], id, d, a.tipo === 'tarefa' && d.fixa ? { ...d, apagada: true } : null); linha(`${tp[1]} ${['Tarefa', 'Ideia', 'Meta', 'Entrega'].includes(tp[1]) ? 'apagada' : 'apagado'}`, (a.tipo === 'lancamento' ? brl(Number(d.valor) || 0) + (d.descricao ? ', ' + d.descricao : '') : String(d[tp[2]] || tp[1])), okData(d.data) ? dia(d.data) : '');
      });
    } else throw new Erro('ferramenta desconhecida: ' + nome);
  });
  function comPassos(g: Obj, ps: Obj[]) { const st = g.status || 'Ativo', num_ = typeof g.alvo === 'number' && g.alvo > 0, tudo = ps.length > 0 && ps.every((p) => p.feito); return { ...g, passos: ps, status: !num_ && tudo ? 'Concluído' : !tudo && st === 'Concluído' ? 'Ativo' : st }; }
  async function clienteDe(v: unknown) { const t = txt(v, 80); if (!t) return ''; const l = (await ler.lista('clientes')).map((x) => String(x.data.nome || '')); return l.find((x) => norm(x) === norm(t)) || l.find((x) => norm(x) && (norm(x).includes(norm(t)) || norm(t).includes(norm(x)))) || t; }
  const diz = [...linhas.map((l) => `Feito. ${l.v}: ${l.t}${l.s ? ' (' + l.s + ')' : ''}${l.mud.length && l.mud[0].c !== 'config' && l.mud[0].depois ? ' id ' + l.mud[0].id : ''}`), ...naoDeu.map((e) => 'Não fiz: ' + e)];
  return { linhas, diz: diz.join('\n') || 'Nada a fazer: a lista veio vazia.', ruim: !linhas.length };
}

export async function procurar(a: Obj, ler: Ler): Promise<string> {
  const tp = TIPOS[a.tipo]; if (!tp) return 'Tipo desconhecido.'; if (a.id) { const d = await ler.um(tp[0], String(a.id)); return d ? JSON.stringify({ id: a.id, ...d }).slice(0, 45000) : 'Não achei.'; }
  const q = norm(a.texto).split(/\s+/).filter(Boolean), quando = (d: Obj) => String(d.data || d.entrega || ''), l = (await ler.lista(tp[0])).filter((x) => { if (x.data.apagada) return false; const t = norm(JSON.stringify(x.data)); return q.every((p) => t.includes(p)) && (!a.de || quando(x.data) >= a.de) && (!a.ate || quando(x.data) <= a.ate); });
  l.sort((x, y) => quando(y.data).localeCompare(quando(x.data)) || (y.data.atualizado || y.data.criado || 0) - (x.data.atualizado || x.data.criado || 0));
  const campos = ['titulo', 'texto', 'nome', 'academia', 'descricao', 'data', 'hora', 'entrega', 'feito', 'tipo', 'valor', 'categoria', 'status', 'etapa', 'cliente', 'area', 'arquivada', 'notas'], out: Obj[] = []; let tam = 0;
  for (const x of l) { const o: Obj = { id: x.id }; campos.forEach((k) => { const v = x.data[k]; if (v !== undefined && v !== null && v !== '') o[k] = typeof v === 'string' ? v.slice(0, 240) : v; }); tam += JSON.stringify(o).length; if (tam > 24000) break; out.push(o); }
  const soma = a.tipo === 'lancamento' ? { soma_entradas: som(l, 'entrada'), soma_saidas: som(l, 'saida') } : {}; return JSON.stringify({ total: l.length, mostrando: out.length, ...soma, itens: out });
}
const som = (l: Reg[], t: string) => Math.round(l.filter((x) => x.data.tipo === t).reduce((s, x) => s + (Number(x.data.valor) || 0), 0) * 100) / 100;

// o banco devolve as chaves em outra ordem: compara sem depender dela
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v ?? null);
export const igual = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

// para o app: doc inteiro (atualiza a tela na hora) e só os campos que mudaram (para desfazer)
export function paraApp(l: Linha) {
  return { v: l.v, t: l.t, s: l.s, mud: l.mud.map((m) => { const k = m.antes && m.depois ? Object.keys(m.depois).filter((x) => !igual(m.antes![x], m.depois![x])) : [], so = (o: Obj) => Object.fromEntries(k.map((x) => [x, o[x] ?? null])); return { c: m.c, id: m.id, doc: m.depois, a: m.antes && m.depois ? so(m.antes) : m.antes, d: m.antes && m.depois ? so(m.depois) : m.depois }; }) };
}

// o que volta para a API na próxima rodada: antes da troca de modelo (bloco fallback) só o texto vale
export function devolve<T extends { type: string }>(c: T[]) { const u = c.map((b) => b.type).lastIndexOf('fallback'); return c.filter((b, i) => i >= u || !['tool_use', 'thinking', 'redacted_thinking', 'connector_text'].includes(b.type)); }
