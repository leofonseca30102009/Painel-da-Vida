Manual da empresa (aplicada no Supabase em 30/11/2026):
- empresa_docs_colecao_check passou a aceitar também 'manual' (seções de texto: titulo, texto, ordem) e 'msgs' (mensagens prontas: grupo, titulo, texto, ordem)
- RLS sem mudança: os dois sócios leem e editam (só o mural é restrito ao autor)

```sql
alter table public.empresa_docs drop constraint empresa_docs_colecao_check;
alter table public.empresa_docs add constraint empresa_docs_colecao_check check (colecao = any (array['mural','tarefas','metas','metricas','manual','msgs']));
```
