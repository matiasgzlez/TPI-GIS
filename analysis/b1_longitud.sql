-- B.1 ¿Cuántos km tiene la traza de la RN11 en Chaco?
-- Longitud geodésica (sobre el elipsoide WGS 84, con geography) y, para contrastar, la longitud
-- plana en POSGAR 2007 / Argentina faja 5 (EPSG:5347), la proyección oficial que cubre Chaco.
select count(*)                                                      as tramos,
       round((sum(st_length(geom::geography)) / 1000)::numeric, 2)   as km_geodesicos,
       round((sum(st_length(st_transform(geom, 5347))) / 1000)::numeric, 2) as km_posgar_faja5
from analisis.rn11_chaco;
