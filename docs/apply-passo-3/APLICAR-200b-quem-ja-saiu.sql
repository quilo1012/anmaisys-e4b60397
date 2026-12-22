-- BLOCO 200b — Revogar o acesso de quem JÁ estava marcado como Employee Left.
-- Só depois do BLOCO 200, e só com a aprovação do owner (22/12/2026: Miguel Pereira,
-- Jeanini Spagolla). Não apaga nem muda nenhum registo de funcionário, presença, horas
-- extra, salários ou mensagens: termina as sessões, bloqueia o login, tira dos grupos.
-- Corre as vezes que quiser: quem já está revogado não muda.

select e.full_name, e.left_on, 'access revoked' as done
  from public.employees e
  cross join lateral (select public.login_revoke(e.user_id, 'employee_left', e.id)) r
 where not e.active and e.user_id is not null
   and public.login_is_active(e.user_id);
