// A função do chat inteira, com Claude e banco de mentira. Rode: node --experimental-strip-types tests/conversa.test.mjs
import assert from 'node:assert/strict'; import { registerHooks } from 'node:module';
const UID = 'a0be0e09-0107-4b7f-83f6-4a68788d6886'; const G = (globalThis.__t = { docs: { 'tarefas/t1': { titulo: 'Velha', data: '2026-12-25', feito: false } }, pedidos: [], roteiro: [], falha: false, tokens: [] });
globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'http://x', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'chefe', ANTHROPIC_API_KEY: 'k' })[k] }, serve: (f) => { G.serve = f; } };
const SDK = `class E extends Error{} export default class A{constructor(){this.beta={messages:{stream:(p)=>{const G=globalThis.__t;G.pedidos.push(structuredClone(p));const r=G.roteiro.shift();if(r instanceof Error)throw r;return{async *[Symbol.asyncIterator](){for(const b of r.content){yield{type:'content_block_start',content_block:b};if(b.type==='text')yield{type:'content_block_delta',delta:{type:'text_delta',text:b.text}}}},finalMessage:async()=>r,abort(){G.abortou=true}}}}}}}; for(const n of ['APIError','APIUserAbortError','AuthenticationError','PermissionDeniedError','RateLimitError','BadRequestError'])A[n]=class extends E{};`;
const SB = `export const createClient=(u,chave,o)=>({auth:{getUser:async(t)=>({data:{user:t==='bom'?{id:'${UID}'}:null},error:t==='bom'?null:{}})},from:()=>{const G=globalThis.__t,f={};let op='select',v;const roda=()=>{G.tokens.push([chave,o.global?.headers?.Authorization]);if(G.falha&&op!=='select')return{error:{message:'caiu'}};const l=Object.entries(G.docs).filter(([k])=>(!f.colecao||k.startsWith(f.colecao+'/'))&&(!f.id||k.endsWith('/'+f.id))&&(!f.ids||f.ids.includes(k.split('/')[1])));if(op==='upsert')v.forEach(x=>{if(x.user_id!=='${UID}')throw 1;G.docs[x.colecao+'/'+x.id]=x.data});if(op==='delete')l.forEach(([k])=>delete G.docs[k]);return{data:l.map(([k,data])=>({id:k.split('/')[1],data})),error:null}};const b={select:()=>b,match:(m)=>(Object.assign(f,m),b),gte:()=>b,order:()=>b,range:()=>b,in:(_,ids)=>(f.ids=ids,b),upsert:(x)=>(op='upsert',v=x,b),delete:()=>(op='delete',b),maybeSingle:async()=>{const r=roda();return{...r,data:r.data?.[0]||null}},then:(a,n)=>Promise.resolve().then(roda).then(a,n)};return b}});`;
registerHooks({ resolve: (s, c, n) => (s.startsWith('npm:') ? { url: 'data:text/javascript,' + encodeURIComponent(s.includes('anthropic') ? SDK : SB), shortCircuit: true } : n(s, c)) });
await import('../supabase/functions/claude-painel/index.ts');
const usa = (name, input, id = 'u' + Math.random()) => ({ type: 'tool_use', id, name, input }), diz = (text) => ({ type: 'text', text });
const pede = async (mensagens, token = 'bom') => { const r = await G.serve(new Request('http://x/', { method: 'POST', headers: { authorization: 'Bearer ' + token }, body: JSON.stringify({ contexto: '{}', mensagens }) })); return { st: r.status, l: (await r.text()).trim().split('\n').map((x) => JSON.parse(x)) }; };
const zera = (...r) => { G.pedidos = []; G.roteiro = r; G.tokens = []; };

// faz, recebe a confirmação e fecha com texto
zera({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, usa('criar_tarefas', { tarefas: [{ titulo: 'Nova' }] }, 'u1'), usa('apagar', { tipo: 'tarefa', ids: ['t1'] }, 'u2')] }, { stop_reason: 'end_turn', content: [diz('Pronto.')] });
let r = await pede([{ de: 'eu', texto: 'troca a velha pela nova' }]);
assert.deepEqual(r.l.map((x) => Object.keys(x)[0]), ['faz', 'faz', 'fez', 'fez', 't', 'fim']); assert.ok(!G.docs['tarefas/t1']); assert.equal(Object.values(G.docs)[0].titulo, 'Nova');
const v = G.pedidos[1].messages; assert.equal(v.length, 3); assert.equal(v[1].content[0].type, 'thinking'); assert.deepEqual(v[2].content.map((x) => x.tool_use_id), ['u1', 'u2']); assert.match(v[2].content[0].content, /Feito/);
assert.deepEqual(G.pedidos[0].messages[0], G.pedidos[1].messages[0]); assert.ok(G.tokens.every(([k, a]) => k === 'anon' && a === 'Bearer bom'), 'grava sempre com o login da pessoa');
// banco fora do ar: avisa o Claude e não conta como feito
G.falha = true; zera({ stop_reason: 'tool_use', content: [usa('criar_tarefas', { tarefas: [{ titulo: 'Outra' }] })] }, { stop_reason: 'end_turn', content: [diz('Não consegui.')] }); r = await pede([{ de: 'eu', texto: 'cria' }]); G.falha = false;
assert.ok(!r.l.some((x) => x.fez)); assert.equal(G.pedidos[1].messages[2].content[0].is_error, true);
// com print: só propõe o dinheiro; mudar e apagar nem estão disponíveis, mesmo se pedir
G.docs['tarefas/t2'] = { titulo: 'Fica' }; zera({ stop_reason: 'tool_use', content: [usa('propor_itens', { lancamentos: [{ valor: 5 }], ideias: [] }), usa('apagar', { tipo: 'tarefa', ids: ['t2'] })] }, { stop_reason: 'end_turn', content: [diz('Li 1 gasto.')] });
r = await pede([{ de: 'eu', texto: 'anota', anexos: [{ tipo: 'image/png', dados: 'AA' }] }]); assert.ok(G.docs['tarefas/t2']); assert.ok(!G.pedidos[0].tools.some((t) => t.name === 'apagar')); assert.equal(r.l.find((x) => x.itens).itens.lancamentos.length, 1); assert.ok(!r.l.some((x) => x.fez));
// resposta cortada no meio de uma ação: nada é gravado
const n = Object.keys(G.docs).length; zera({ stop_reason: 'max_tokens', content: [usa('criar_tarefas', { tarefas: [{ titulo: 'Meia' }] })] }); r = await pede([{ de: 'eu', texto: 'cria' }]); assert.equal(Object.keys(G.docs).length, n); assert.ok(r.l.some((x) => x.erro === 'cortou'));
// não fica rodando para sempre
zera(...Array.from({ length: 30 }, () => ({ stop_reason: 'tool_use', content: [usa('procurar', { tipo: 'tarefa' })] }))); r = await pede([{ de: 'eu', texto: 'x' }]); assert.equal(G.pedidos.length, 10); assert.ok(r.l.some((x) => x.erro === 'muitas_acoes'));
// texto em duas rodadas vira dois parágrafos
zera({ stop_reason: 'tool_use', content: [diz('Vou ver.'), usa('procurar', { tipo: 'tarefa' })] }, { stop_reason: 'end_turn', content: [diz('Achei.')] }); r = await pede([{ de: 'eu', texto: 'x' }]); assert.equal(r.l.map((x) => x.t || '').join(''), 'Vou ver.\n\nAchei.');
zera(); assert.equal((await pede([{ de: 'eu', texto: 'x' }], 'ruim')).st, 401); assert.equal(G.pedidos.length, 0);
console.log('conversa: tudo certo');
