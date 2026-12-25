import assert from 'node:assert/strict';
import { pautaPainel, configManha, ordena } from '../supabase/functions/avisos/pauta.ts';
const H = '2026-12-31', d = (colecao, data) => ({ colecao, id: 'x', data });
const f = (...l) => pautaPainel(l, H).map((i) => `${i.quando} | ${i.fazer}`);
// tarefas: atrasada entra; feita, fixa, apagada, antiga e a de hoje (que vai na rotina) não
assert.deepEqual(f(d('tarefas', { titulo: 'A', data: '2026-12-29' }), d('tarefas', { titulo: 'B', data: '2026-12-29', feito: true }), d('tarefas', { titulo: 'C', data: '2026-12-29', fixa: 'k' }), d('tarefas', { titulo: 'D', data: '2026-12-29', apagada: true }), d('tarefas', { titulo: 'E', data: '2026-12-01' }), d('tarefas', { titulo: 'F', data: H })), ['atrasado desde 29/12 | A']);
assert.deepEqual(f(d('lembretes', { texto: 'Ligar', data: H, hora: '09:00' }), d('lembretes', { texto: 'Depois', data: '2027-01-01' })), ['hoje | Ligar às 09:00']);
assert.deepEqual(f(d('videos', { titulo: 'V', cliente: 'Z', entrega: '2027-01-01', status: 'Editando' }), d('videos', { titulo: 'W', entrega: H, status: 'Entregue' }), d('videos', { titulo: 'Y', entrega: '2027-01-02' })), ['amanhã | Entregar: V (Z)']);
// dia 31 em mês curto cai no último dia; mensalidade paga não cobra
assert.deepEqual(pautaPainel([d('clientes', { nome: 'K', mensalidade: 100, dia_venc: 31, inicio: '2026-01-01' })], '2026-02-28').map((i) => i.quando), ['hoje']);
assert.deepEqual(f(d('clientes', { nome: 'K', mensalidade: 100, dia_venc: 5, inicio: '2026-01-01', pagamentos: { '2026-12': { pago: true } } })), []);
assert.deepEqual(f(d('clientes', { nome: 'K', valor_projeto: 900, projeto_venc: '2026-12-30' })), ['atrasado desde 30/12 | Cobrar o projeto de K']);
// conta de amanhã já no mês seguinte
assert.deepEqual(f(d('fixos', { nome: 'Internet', dia: 1, valor: 100 }), d('fixos', { nome: 'Velha', dia: 1, ate: '2026-12' }), d('fixos', { nome: 'Salário', dia: 1, tipo: 'entrada' })), ['amanhã | Conta do mês: Internet']);
const lead = (n, x) => d('projetos', { academia: n, etapa: 'Mensagem enviada', ...x });
assert.deepEqual(f(lead('L1', { datas: { abordado: '2026-12-28' } }), lead('L2', { datas: { abordado: '2026-12-28' }, fu: ['f1'] }), lead('L3', { datas: { abordado: '2026-12-25' }, fu: ['f1'] }), lead('L4', { datas: { abordado: '2026-12-31' } })), ['hoje | Fazer follow-up com 2 leads: L1, L3']);
assert.deepEqual(ordena([{ quando: 'amanhã' }, { quando: 'sem data' }, { quando: 'atrasado desde 01/12' }, { quando: 'hoje' }]).map((i) => i.quando), ['atrasado desde 01/12', 'hoje', 'amanhã', 'sem data']);
assert.deepEqual([configManha(null, '08:00'), configManha({ manha: { on: false, hora: '06:30' } }, '08:00'), configManha({ manha: { hora: '25:00' } }, '08:00')], [{ on: true, hora: '08:00' }, { on: false, hora: '06:30' }, { on: true, hora: '08:00' }]);
console.log('pauta.test: ok');
