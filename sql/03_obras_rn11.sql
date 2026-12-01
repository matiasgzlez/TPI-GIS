-- Paso 9: capa propia del TPI para cargar intervenciones sobre la RN11 desde el visor web (A.3).

CREATE TABLE IF NOT EXISTS edicion.obras_rn11 (
  gid serial PRIMARY KEY,
  tipo_obra varchar(30) NOT NULL
    CHECK (tipo_obra IN ('bacheo', 'repavimentacion', 'banquina', 'senalizacion', 'puente', 'drenaje', 'otro')),
  prioridad varchar(10) DEFAULT 'media'
    CHECK (prioridad IN ('alta', 'media', 'baja')),
  estado varchar(20) DEFAULT 'relevado'
    CHECK (estado IN ('relevado', 'planificado', 'en_ejecucion', 'finalizado')),
  descripcion text,
  fecha_relevamiento date DEFAULT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date,  -- la base corre en UTC
  geom geometry(Point, 4326) NOT NULL
);

CREATE INDEX IF NOT EXISTS obras_rn11_geom_idx ON edicion.obras_rn11 USING gist (geom);

COMMENT ON TABLE edicion.obras_rn11 IS 'Intervenciones de mantenimiento sobre la RN11 en Chaco, cargadas desde el visor web';
COMMENT ON COLUMN edicion.obras_rn11.tipo_obra IS 'bacheo, repavimentacion, banquina, senalizacion, puente, drenaje u otro';
COMMENT ON COLUMN edicion.obras_rn11.prioridad IS 'alta, media o baja';
COMMENT ON COLUMN edicion.obras_rn11.estado IS 'relevado, planificado, en_ejecucion o finalizado';

-- GeoServer inserta por WFS-T todas las columnas del tipo de entidad: las que el visor no manda
-- llegan como NULL explícito y el DEFAULT no se aplica. El disparador completa estado y fecha.
ALTER TABLE edicion.obras_rn11 ALTER COLUMN fecha_relevamiento SET DEFAULT (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date;

CREATE OR REPLACE FUNCTION edicion.obras_rn11_valores_por_defecto() RETURNS trigger AS $$
BEGIN
  NEW.prioridad := COALESCE(NEW.prioridad, 'media');
  NEW.estado := COALESCE(NEW.estado, 'relevado');
  -- La base corre en UTC: la fecha es la de Argentina (si no, después de las 21 h saldría la de mañana).
  NEW.fecha_relevamiento := COALESCE(NEW.fecha_relevamiento, (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS obras_rn11_valores_por_defecto ON edicion.obras_rn11;
CREATE TRIGGER obras_rn11_valores_por_defecto BEFORE INSERT ON edicion.obras_rn11
  FOR EACH ROW EXECUTE FUNCTION edicion.obras_rn11_valores_por_defecto();

-- Las obras son de la RN11 en Chaco: el punto tiene que estar a menos de 2 km de la traza recortada
-- al límite provincial. El visor lo avisa antes de guardar; esto frena también un pedido WFS-T armado
-- a mano (o una carga desde QGIS) con el punto en cualquier otro lado.
CREATE OR REPLACE FUNCTION edicion.obras_rn11_cerca_de_la_ruta() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM ign.red_vial r
    JOIN ign.provincias p ON p.provincia = 'Chaco' AND ST_Intersects(r.geom, p.geom)
    WHERE r.nro_ruta = '11' AND r.administra = 'Nacional'
      AND ST_DWithin(ST_Intersection(r.geom, p.geom)::geography, NEW.geom::geography, 2000)
  ) THEN
    RAISE EXCEPTION 'La obra tiene que estar a menos de 2 km de la RN11 en Chaco';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS obras_rn11_cerca_de_la_ruta ON edicion.obras_rn11;
CREATE TRIGGER obras_rn11_cerca_de_la_ruta BEFORE INSERT OR UPDATE OF geom ON edicion.obras_rn11
  FOR EACH ROW EXECUTE FUNCTION edicion.obras_rn11_cerca_de_la_ruta();
