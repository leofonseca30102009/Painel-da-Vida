// O que chega pelo botão Compartilhar do iPhone (contas puras, sem banco: testadas em tests/receber.test.mjs).
export const LIMITE = 7_000_000; // em base64 vira ~9,3 MB; a API aceita até 10 MB por imagem
export const CATS = { saida: ['Moradia', 'Mercado', 'Transporte', 'Lazer', 'Saúde', 'Educação', 'Assinaturas', 'Outros'], entrada: ['Renda', 'Serviços', 'Presente', 'Outros'] }; // iguais às do app

// o tipo sai dos primeiros bytes: o atalho nem sempre manda o cabeçalho certo
export function tipoDe(b: Uint8Array) {
  const s = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b[0] === 0x89 && s(1, 3) === 'PNG') return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'image/webp';
  if (s(0, 5) === '%PDF-') return 'application/pdf';
  if (s(4, 4) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1|heif)$/.test(s(8, 4))) return 'heic';
  return '';
}

// aceita o corpo como Arquivo (bytes puros) ou como Formulário; devolve null se passar do limite
export async function leArquivo(req: Request): Promise<Uint8Array | null> {
  if (Number(req.headers.get('content-length') || 0) > LIMITE + 100_000) return null;
  if (/multipart\/form-data/i.test(req.headers.get('content-type') || '')) {
    for (const [, v] of await req.formData()) if (typeof v !== 'string') return v.size > LIMITE ? null : new Uint8Array(await v.arrayBuffer());
    return new Uint8Array();
  }
  const partes: Uint8Array[] = []; let n = 0; if (!req.body) return new Uint8Array();
  const r = req.body.getReader();
  for (;;) { const { value, done } = await r.read(); if (done) break; n += value.length; if (n > LIMITE) { await r.cancel(); return null; } partes.push(value); }
  const t = new Uint8Array(n); let i = 0; for (const p of partes) { t.set(p, i); i += p.length; } return t;
}

export function b64(b: Uint8Array) { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }

// sem valores: aparece na tela bloqueada
export function avisoDe(itens: { lancamentos: unknown[]; ideias: unknown[] } | null) {
  if (!itens) return { titulo: 'Não consegui ler o print', corpo: 'Toque para ver o que houve.' };
  const q = (n: number, a: string, b: string) => (n ? `${n} ${n === 1 ? a : b}` : ''), l = [q(itens.lancamentos.length, 'lançamento', 'lançamentos'), q(itens.ideias.length, 'ideia', 'ideias')].filter(Boolean);
  return l.length ? { titulo: 'Print lido', corpo: `${l.join(' e ')} para conferir. Nada foi salvo ainda.` } : { titulo: 'Print lido', corpo: 'Não achei dinheiro nem ideia para anotar. Toque para ver.' };
}
