-- B.2 ¿A cuánta población afecta la obra? Dos franjas EXCLUYENTES:
--   franja 1: localidades hasta 10 km de la ruta;
--   franja 2: localidades a más de 10 y hasta 20 km (no se vuelven a contar las de la franja 1).
-- Distancia geodésica (geography, en metros) desde cada localidad de Chaco a la traza recortada.
-- Las localidades sin canthab (sin dato de habitantes en el IGN) se cuentan aparte.
-- Criterio espacial: "de Chaco" = el punto cae dentro del polígono de Chaco (no el atributo provincia).
-- Así entra General Lucio V. Mansilla (2.337 hab.), que el IGN rotula Formosa pero está del lado chaqueño
-- del límite digitalizado (río Bermejo). Es el mismo criterio que usa el visor web.
drop table if exists analisis.localidades_franja;
create table analisis.localidades_franja as
with traza as (select st_union(geom) as geom from analisis.rn11_chaco),
     cerca as (
       select l.gid, l.nombre, l.departamen, l.tipo, l.canthab, l.geom,
              st_distance(l.geom::geography, t.geom::geography) as distancia_m
       from ign.localidades l, traza t, ign.provincias p
       where p.provincia = 'Chaco' and st_intersects(l.geom, p.geom) and st_dwithin(l.geom::geography, t.geom::geography, 20000))
select *, case when distancia_m <= 10000 then 1 else 2 end as franja from cerca;

-- Resumen por franja.
select franja,
       case franja when 1 then 'hasta 10 km' else 'más de 10 y hasta 20 km' end as categoria,
       count(*)                                         as localidades,
       coalesce(sum(canthab), 0)                         as habitantes,
       count(*) filter (where canthab is null or canthab = 0) as sin_dato
from analisis.localidades_franja
group by franja order by franja;

-- El detalle, de la más cercana a la más lejana.
select franja, nombre, departamen as departamento, canthab as habitantes, round((distancia_m / 1000)::numeric, 2) as km_a_la_ruta
from analisis.localidades_franja order by distancia_m;

-- Contraste: localidades a menos de 20 km de la traza que quedan FUERA de Chaco (Formosa, Santa Fe,
-- Corrientes). No se suman porque la consigna pide la obra en Chaco, pero se informan.
select l.nombre, l.provincia, l.canthab as habitantes,
       round((st_distance(l.geom::geography, t.geom::geography) / 1000)::numeric, 2) as km_a_la_ruta
from ign.localidades l, (select st_union(geom) as geom from analisis.rn11_chaco) t, ign.provincias p
where p.provincia = 'Chaco' and not st_intersects(l.geom, p.geom)
  and st_dwithin(l.geom::geography, t.geom::geography, 20000)
order by 4;
