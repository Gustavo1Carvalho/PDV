-- ============================================================================
-- Balcão PDV — correção: salvar as configurações do painel do administrador
--
-- O Supabase recusa UPDATE sem WHERE vindo da API ("UPDATE requires a WHERE
-- clause", extensão safeupdate). A tabela saas_config tem uma linha só e a
-- função antiga atualizava sem WHERE, então "Salvar" sempre falhava no
-- Supabase (no PGlite dos testes não há essa trava).
--
-- Agora: UPDATE com WHERE, e cada campo é conferido com uma mensagem que diz
-- qual campo está errado. O nome do campo do formulário vai no HINT, para a
-- tela destacar o campo certo.
-- ============================================================================

create or replace function public.admin_salvar_config(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin    uuid := public._exigir_saas_admin();
  v_cfg      public.saas_config;
  v_carencia integer;
  v_aviso    integer;
  v_antec    integer;
  v_zap      text := nullif(regexp_replace(coalesce(p ->> 'whatsapp_comercial', ''), '\D', '', 'g'), '');
begin
  select * into v_cfg from public.saas_config where id;
  if not found then
    raise exception 'As configurações do sistema não foram encontradas. Fale com o suporte.' using errcode = 'P0001';
  end if;

  begin
    v_carencia := coalesce((p ->> 'carencia_dias')::integer, v_cfg.carencia_dias);
  exception when others then
    raise exception 'Dias até bloquear: use um número de 1 a 60.' using errcode = 'P0001', hint = 'carenciaDias';
  end;
  if v_carencia not between 1 and 60 then
    raise exception 'Dias até bloquear: use um número de 1 a 60.' using errcode = 'P0001', hint = 'carenciaDias';
  end if;

  begin
    v_aviso := coalesce((p ->> 'aviso_dias')::integer, v_cfg.aviso_dias);
  exception when others then
    raise exception 'Avisar antes: use um número de 0 a 15.' using errcode = 'P0001', hint = 'avisoDias';
  end;
  if v_aviso not between 0 and 15 then
    raise exception 'Avisar antes: use um número de 0 a 15.' using errcode = 'P0001', hint = 'avisoDias';
  end if;

  begin
    v_antec := coalesce((p ->> 'antecedencia_dias')::integer, v_cfg.antecedencia_dias);
  exception when others then
    raise exception 'Gerar a cobrança: use um número de 1 a 30.' using errcode = 'P0001', hint = 'antecedenciaDias';
  end;
  if v_antec not between 1 and 30 then
    raise exception 'Gerar a cobrança: use um número de 1 a 30.' using errcode = 'P0001', hint = 'antecedenciaDias';
  end if;

  -- DDD + número (10 ou 11 dígitos) ganha o 55 do Brasil.
  if v_zap ~ '^[0-9]{10,11}$' then
    v_zap := '55' || v_zap;
  end if;
  if v_zap is not null and v_zap !~ '^55[1-9][0-9][0-9]{8,9}$' then
    raise exception 'WhatsApp comercial: use DDD + número, por exemplo (98) 98489-2566.' using errcode = 'P0001', hint = 'whatsapp';
  end if;

  update public.saas_config
     set carencia_dias = v_carencia,
         aviso_dias = v_aviso,
         antecedencia_dias = v_antec,
         whatsapp_comercial = v_zap,
         updated_at = now(),
         updated_by = v_admin
   where id;
end;
$$;
