// O que entra no resumo da manhã vindo do Painel (contas puras, sem banco: testadas em tests/pauta.test.mjs).
export type Item = { projeto: string; fazer: string; quando: string };
export type DocP = { colecao: string; id: string; data: Record<string, any> };

export const somaDias = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const quandoE = (d: string, hoje: string) => (d < hoje ? 'atrasado desde ' + d.slice(8) + '/' + d.slice(5, 7) : d === hoje ? 'hoje' : 'amanhã');
const peso = (q: string) => (q.startsWith('atrasado') ? 0 : q === 'hoje' ? 1 : q === 'amanhã' ? 2 : 3);
export const ordena = (l: Item[]) => l.slice().sort((a, b) => peso(a.quando) - peso(b.quando));
const diaNoMes = (ym: string, dia: number) => { const [a, m] = ym.split('-').map(Number); return `${ym}-${String(Math.min(Math.max(1, dia), new Date(Date.UTC(a, m, 0)).getUTCDate())).padStart(2, '0')}`; };

export function configManha(perfil: Record<string, any> | null | undefined, padrao: string) {
  const m = perfil?.manha || {};
  return { on: m.on !== false, hora: /^([01]\d|2[0-3]):[0-5]\d$/.test(m.hora || '') ? String(m.hora) : padrao };
}

// Sem valores em dinheiro: o aviso aparece na tela bloqueada.
export function pautaPainel(docs: DocP[], hoje: string): Item[] {
  const amanha = somaDias(hoje, 1), out: Item[] = [], ym = hoje.slice(0, 7), leads: string[] = [];
  const por = (projeto: string, fazer: string, quando: string) => out.push({ projeto, fazer: fazer.slice(0, 160), quando });
  for (const { colecao, data: x } of docs) {
    if (!x || x.apagada) continue;
    // tarefa fixa não acumula atraso: ela já volta no próximo dia
    if (colecao === 'tarefas' && !x.feito && x.titulo && !x.fixa && x.data < hoje && x.data >= somaDias(hoje, -7)) por('Tarefas', String(x.titulo), quandoE(x.data, hoje));
    if (colecao === 'lembretes' && !x.feito && x.texto && x.data <= hoje && x.data >= somaDias(hoje, -7)) por('Lembretes', String(x.texto) + (x.hora && x.data === hoje ? ` às ${x.hora}` : ''), quandoE(x.data, hoje));
    if (colecao === 'videos' && x.status !== 'Entregue' && x.titulo && x.entrega && x.entrega <= amanha) por('Entregas', `Entregar: ${x.titulo}${x.cliente ? ` (${x.cliente})` : ''}`, quandoE(x.entrega, hoje));
    if (colecao === 'clientes' && x.nome) {
      const venc = diaNoMes(ym, x.dia_venc || 10);
      if (x.mensalidade > 0 && (x.status || 'Ativo') === 'Ativo' && String(x.inicio || '').slice(0, 7) <= ym && !(x.pagamentos || {})[ym]?.pago && venc <= amanha) por('Cobranças', `Cobrar a mensalidade de ${x.nome}`, quandoE(venc, hoje));
      const vp = x.projeto_venc || x.inicio;
      if (x.valor_projeto > 0 && !x.projeto_pg?.pago && vp && vp <= amanha) por('Cobranças', `Cobrar o projeto de ${x.nome}`, quandoE(vp, hoje));
    }
    if (colecao === 'fixos' && x.nome && x.ativo !== false && x.tipo !== 'entrada') for (const d of [hoje, amanha]) {
      const m = d.slice(0, 7); if (diaNoMes(m, x.dia || 1) === d && (!x.desde || x.desde <= m) && (!x.ate || m <= x.ate)) por('Contas', `Conta do mês: ${x.nome}`, quandoE(d, hoje));
    }
    // mesma regra de follow-up da aba Prospecção
    if (colecao === 'projetos' && x.etapa === 'Mensagem enviada' && x.datas?.abordado) {
      const n = Math.round((Date.parse(hoje) - Date.parse(x.datas.abordado)) / 864e5), fu = x.fu || [];
      if ((n >= 2 && n <= 4 && !fu.includes('f1')) || (n >= 5 && n <= 8 && !fu.includes('f2'))) leads.push(String(x.academia || 'lead'));
    }
  }
  if (leads.length) por('Prospecção', `Fazer follow-up com ${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}: ${leads.slice(0, 4).join(', ')}`, 'hoje');
  return ordena(out);
}
