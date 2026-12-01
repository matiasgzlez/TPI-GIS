-- Tipos de cada capa del IGN para web/src/tipos.ts (el buscador los usa como vocabulario).
-- Correr con psql y pegar el JSON resultante en TIPOS.
SELECT json_object_agg(t, tipos)
FROM (
  SELECT c.table_name AS t,
         (xpath('/row/j/text()', query_to_xml(format(
           'SELECT json_agg(tipo ORDER BY n DESC)::text AS j FROM (SELECT tipo, count(*) n FROM ign.%I WHERE tipo IS NOT NULL GROUP BY tipo) x',
           c.table_name), false, true, '')))[1]::text::json AS tipos
  FROM information_schema.columns c
  WHERE c.table_schema = 'ign' AND c.column_name = 'tipo'
  ORDER BY 1
) y;
