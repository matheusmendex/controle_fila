-- Execute no Supabase SQL Editor depois do schema.sql.
-- Habilita emissão pública de senhas pelo link/QR do autoatendimento.

alter table public.senhas drop constraint if exists senhas_origem_check;
alter table public.senhas add constraint senhas_origem_check
  check (origem in ('totem','app_teste','autoatendimento'));

create table if not exists public.solicitacoes_publicas (
  request_id uuid primary key,
  senha_id bigint not null references public.senhas(id),
  criado_em timestamptz not null default now()
);

alter table public.solicitacoes_publicas enable row level security;
revoke all on public.solicitacoes_publicas from anon, authenticated;
grant all on public.solicitacoes_publicas to service_role;

create or replace function public.emitir_senha_publica(p_request_id uuid, p_tipo varchar)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing public.senhas%rowtype;
  v_fila public.filas%rowtype;
  v_numero int;
  v_prefixo varchar(5);
  v_ticket public.senhas%rowtype;
begin
  if p_request_id is null or p_tipo not in ('comum','prioritaria') then raise exception 'EVENT_INVALID'; end if;
  perform pg_advisory_xact_lock(hashtextextended('public:' || p_request_id::text, 0));
  select s.* into v_existing from public.solicitacoes_publicas r
  join public.senhas s on s.id=r.senha_id where r.request_id=p_request_id;
  if found then
    return jsonb_build_object('id',v_existing.id,'codigo',v_existing.codigo,'tipo',v_existing.tipo,'status',v_existing.status,'emitida_em',v_existing.emitida_em,'origem','autoatendimento','duplicada',true);
  end if;

  select * into v_fila from public.filas where ativa order by id limit 1 for update;
  if not found then raise exception 'NO_ACTIVE_QUEUE'; end if;
  perform pg_advisory_xact_lock(hashtextextended('counter:' || v_fila.id::text || ':' || p_tipo || ':' || current_date::text, 0));
  insert into public.contadores_senhas (fila_id,tipo,dia,ultimo_numero) values (v_fila.id,p_tipo,current_date,0)
  on conflict (fila_id,tipo,dia) do nothing;
  update public.contadores_senhas set ultimo_numero=ultimo_numero+1
   where fila_id=v_fila.id and tipo=p_tipo and dia=current_date returning ultimo_numero into v_numero;
  v_prefixo := case when p_tipo='prioritaria' then v_fila.prefixo_prioritaria else v_fila.prefixo_comum end;
  insert into public.senhas (fila_id,codigo,tipo,origem)
  values (v_fila.id,v_prefixo || '-' || lpad(v_numero::text,3,'0'),p_tipo,'autoatendimento') returning * into v_ticket;
  insert into public.solicitacoes_publicas (request_id,senha_id) values (p_request_id,v_ticket.id);
  return jsonb_build_object('id',v_ticket.id,'codigo',v_ticket.codigo,'tipo',v_ticket.tipo,'status',v_ticket.status,'emitida_em',v_ticket.emitida_em,'origem','autoatendimento','duplicada',false);
end;
$$;

revoke execute on function public.emitir_senha_publica(uuid,varchar) from public, anon, authenticated;
grant execute on function public.emitir_senha_publica(uuid,varchar) to service_role;
