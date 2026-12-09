-- VERIFICAR no AN Maintenance depois de APLICAR-167.
-- Só leitura: estrutura, unicidade e acesso do novo comentário.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'finance_close_comments'
order by ordinal_position;

select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.finance_close_comments'::regclass
  and contype in ('u', 'c')
order by conname;

select policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'finance_close_comments'
order by policyname;
