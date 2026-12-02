-- Devolução ligada à venda cancelada: se a venda for apagada (limpeza da demo,
-- exclusão da loja), o movimento de caixa continua e só perde a ligação.
alter table public.caixa_movimentos drop constraint caixa_movimentos_venda_fkey;
alter table public.caixa_movimentos
  add constraint caixa_movimentos_venda_fkey foreign key (loja_id, venda_id)
  references public.vendas (loja_id, id) on delete set null (venda_id);
