-- B.3 ¿Cuántos y cuáles puentes cruzan la traza de la RN11 en Chaco?
-- Los puentes del IGN son puntos y casi nunca caen exactamente sobre la línea de la ruta (las dos capas
-- se digitalizaron por separado). Criterio: puentes a menos de 100 m de la traza. Se revisó en QGIS
-- que con 50 m se pierden puentes que sí están sobre la ruta, y que con 100 m no entra ninguno de otra
-- ruta. Para cada puente se busca además el curso de agua que cruza (el más cercano, hasta 300 m).
drop table if exists analisis.puentes_rn11;
create table analisis.puentes_rn11 as
with traza as (select st_union(geom) as geom from analisis.rn11_chaco)
select p.gid, p.nombre, p.tipo, p.geom,
       round(st_distance(p.geom::geography, t.geom::geography)::numeric, 1) as distancia_m,
       (select c.nombre from ign.curso_de_agua_hid c
         where st_dwithin(c.geom::geography, p.geom::geography, 300)
         order by st_distance(c.geom::geography, p.geom::geography) limit 1) as cruza
from ign.puente_red_vial_puntos p, traza t
where st_dwithin(p.geom::geography, t.geom::geography, 100);

select count(*) as puentes from analisis.puentes_rn11;
select row_number() over (order by st_y(geom) desc) as n, nombre, tipo, cruza, distancia_m
from analisis.puentes_rn11 order by st_y(geom) desc;
