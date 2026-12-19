-- Extend the existing open index and search routines without changing ownership,
-- grants, or the public download policy. Keep the old CA and GB coordinate checks.
do $migration$
declare
  t text;
  routine regprocedure;
  original text;
  expanded text;
begin
  foreach t in array array['discovery_open_places', 'discovery_public_events'] loop
    execute format('alter table public.%1$I
      drop constraint %1$s_country_check,
      drop constraint %1$s_lat_check,
      drop constraint %1$s_lng_check,
      add constraint %1$s_country_check check (country in (''CA'',''GB'',''US'')),
      add constraint %1$s_lat_check check (
        case when country = ''US'' then lat between -15 and 72 else lat between 41 and 84 end),
      add constraint %1$s_lng_check check (
        case when country = ''US'' then lng between -180 and 180 else lng between -142 and 3 end)', t);
  end loop;
  -- Scope the replacement to the three existing overloads and fail on schema drift.
  foreach routine in array array[
    'public.calendar_city(text,text,timestamptz,timestamptz)'::regprocedure,
    'public.record_outing_visit(uuid,uuid,integer,text,text,uuid,text,text,text,text,integer)'::regprocedure,
    'public.search_discovery_owned_entities_v3(text,text,text,text,text[],text[],float8,float8,integer,text,text,text,integer,numeric,uuid)'::regprocedure
  ] loop
    original := pg_get_functiondef(routine);
    expanded := regexp_replace(original, '(p_country (not )?in )\(''CA'', ?''GB''\)', '\1(''CA'',''GB'',''US'')');
    if original = expanded then raise exception 'Unexpected market check in %', routine; end if;
    execute expanded;
  end loop;
end;
$migration$;
notify pgrst,'reload schema';
