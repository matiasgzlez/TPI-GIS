-- Parte B, paso 0: la traza de la RN11 dentro de Chaco, como capa propia (esquema analisis).
-- Criterio: en red_vial, nro_ruta = '11' mezcla la ruta NACIONAL 11 con rutas PROVINCIALES 11 de otras
-- provincias; por eso se filtra también administra = 'Nacional', y se recorta con el polígono de Chaco.
create schema if not exists analisis;

drop table if exists analisis.rn11_chaco cascade;
create table analisis.rn11_chaco as
select row_number() over () as id,
       r.gid as gid_red_vial, r.nombre, r.tipo, r.revestimie, r.carriles,
       st_multi(st_collectionextract(st_intersection(r.geom, p.geom), 2))::geometry(MultiLineString, 4326) as geom
from ign.red_vial r
join ign.provincias p on p.provincia = 'Chaco' and st_intersects(r.geom, p.geom)
where r.nro_ruta = '11' and r.administra = 'Nacional';
create index on analisis.rn11_chaco using gist (geom);

-- Las áreas de influencia, como polígonos (para verlas en QGIS y en el mapa de la parte C).
-- Se calculan sobre geography: los 10 y 20 km son metros reales sobre el elipsoide, no grados.
drop table if exists analisis.influencia cascade;
create table analisis.influencia as
with traza as (select st_union(geom) as geom from analisis.rn11_chaco)
select 10 as km, 'hasta 10 km' as franja, st_buffer(geom::geography, 10000)::geometry(Polygon, 4326) as geom from traza
union all
select 20, 'entre 10 y 20 km', st_difference(st_buffer(geom::geography, 20000)::geometry, st_buffer(geom::geography, 10000)::geometry)::geometry(Polygon, 4326) from traza;
