-- Receitas (moto como fonte de renda). Valor novo do enum em migração separada:
-- o Postgres não deixa usar um valor de enum na mesma transação em que ele foi criado.
alter type public.entry_kind add value if not exists 'income';
