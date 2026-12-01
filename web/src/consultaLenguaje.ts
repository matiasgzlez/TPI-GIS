import GeoJSON from 'ol/format/GeoJSON';
import { toLonLat } from 'ol/proj';
import { getCenter } from 'ol/extent';
import { URL_WFS, WORKSPACE } from './config';
import { normalizar } from './comandos';
import { gmlLineas, gmlPoligonos, pedir, provincia, trazaRn11 } from './analisisRuta';
import { distanciaALineas, type Linea, type LonLat, type Poligono } from './geodesia';
import { armarResultado, mostrar, type Consulta } from './herramientas';
import { describir, geometriaDeCapa, valoresDeTipo, type Interpretacion, type Lugar } from './lenguaje';
import type { Visor } from './visor';

const MAXIMO = 1000;

// "lagunas": las de tipo intermitente o perenne (un Or si son varios valores).
function filtroDeTipo(valores: string[], campo = 'tipo') {
  const igual = (v: string) => `<fes:PropertyIsEqualTo><fes:ValueReference>${campo}</fes:ValueReference><fes:Literal>${v.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</fes:Literal></fes:PropertyIsEqualTo>`;
  return valores.length > 1 ? `<fes:Or>${valores.map(igual).join('')}</fes:Or>` : valores.length ? igual(valores[0]) : '';
}

// El lugar como geometría: la traza o una localidad (líneas, para medir distancias) o una provincia.
async function geometriaDe(lugar: Lugar): Promise<{ lineas?: Linea[]; poligonos?: Poligono[]; punto?: LonLat; recorte?: Poligono[]; nombre: string }> {
  // La RN11 se analiza en Chaco, como en la parte B: los resultados se recortan a la provincia.
  if (lugar.tipo === 'rn11') {
    const { lineas, recorte } = await trazaRn11();
    return { lineas, recorte, nombre: 'la RN11' };
  }
  if (lugar.tipo === 'provincia') return { poligonos: await provincia(lugar.nombre), nombre: lugar.nombre };
  // Lo escrito llega sin tildes ("saenz pena"); en la base están ("Sáenz Peña"): cada vocal y la n van
  // como comodín de una letra.
  const patron = normalizar(lugar.nombre).replaceAll("'", "''").replace(/[aeioun]/g, '_');
  // El visor es del Chaco: primero se busca ahí ("sáenz peña" es Presidencia Roque Sáenz Peña, no el barrio
  // de Tres de Febrero), el nombre exacto y después parecido; si no, en todo el país.
  const buscarLocalidad = (filtro: string) => pedir(`${URL_WFS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=${WORKSPACE}:localidades&outputFormat=application/json&srsName=CRS:84&count=1&sortBy=canthab+D&propertyName=geom,nombre&CQL_FILTER=${encodeURIComponent(filtro)}`);
  const enChaco = "provincia ILIKE 'chaco' AND ";
  let encontrada;
  for (const filtro of [`${enChaco}nombre ILIKE '${patron}'`, `${enChaco}nombre ILIKE '%${patron}%'`, `nombre ILIKE '${patron}'`, `nombre ILIKE '%${patron}%'`]) {
    encontrada = (await buscarLocalidad(filtro)).features[0];
    if (encontrada) break;
  }
  if (!encontrada) throw new Error(`No encontré la localidad "${lugar.nombre}".`);
  const p = encontrada.geometry.coordinates as LonLat;
  return { lineas: [[p, p]], punto: p, nombre: String(encontrada.properties.nombre) };
}

export async function ejecutar(visor: Visor, i: Interpretacion): Promise<Consulta> {
  const lugar = await geometriaDe(i.lugar);
  const margen = i.relacion.hasta * 0.03 + 200;
  // Una localidad va como punto GML: una línea de largo cero GeoServer la descarta.
  const referencia = lugar.punto
    ? `<gml:Point srsName="urn:ogc:def:crs:EPSG::4326"><gml:pos>${lugar.punto[1]} ${lugar.punto[0]}</gml:pos></gml:Point>`
    : lugar.lineas ? gmlLineas(lugar.lineas) : '';
  const condiciones = [
    lugar.poligonos
      ? `<fes:Intersects><fes:ValueReference>geom</fes:ValueReference>${gmlPoligonos(lugar.poligonos)}</fes:Intersects>`
      : `<fes:DWithin><fes:ValueReference>geom</fes:ValueReference>${referencia}<fes:Distance uom="m">${i.relacion.hasta + margen}</fes:Distance></fes:DWithin>`,
    lugar.recorte ? `<fes:Intersects><fes:ValueReference>geom</fes:ValueReference>${gmlPoligonos(lugar.recorte)}</fes:Intersects>` : '',
    // "cerros": solo las alturas topográficas de ese tipo.
    filtroDeTipo(valoresDeTipo(i.tipo), i.campo),
  ].filter(Boolean);
  const filtro = condiciones.length > 1 ? `<fes:And>${condiciones.join('')}</fes:And>` : condiciones[0];
  const cuerpo = `<wfs:GetFeature service="WFS" version="2.0.0" outputFormat="application/json" count="${MAXIMO}"
    xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:fes="http://www.opengis.net/fes/2.0" xmlns:gml="http://www.opengis.net/gml/3.2">
    <wfs:Query typeNames="${WORKSPACE}:${i.capa}" srsName="EPSG:3857"><fes:Filter>${filtro}</fes:Filter></wfs:Query></wfs:GetFeature>`;
  const datos = await pedir(URL_WFS, cuerpo) as unknown as { features: { id: string; properties: Record<string, unknown> }[]; numberMatched?: number };

  // Distancia exacta (geodésica) al lugar, para los puntos; las líneas y polígonos quedan con el
  // filtro de GeoServer, que alcanza a esa escala.
  let features = datos.features;
  // Más de MAXIMO: se muestran las primeras y el total es el que informa GeoServer (numberMatched), así el
  // panel dice "1.000 de 87.419" en vez de dar 1.000 como si fuera todo.
  let total = Math.max(datos.numberMatched ?? 0, features.length);
  if (lugar.lineas && geometriaDeCapa(i.capa) === 'punto') {
    const ol = new GeoJSON().readFeatures(datos, { dataProjection: 'EPSG:3857' });
    features = features
      .map((f, n) => {
        const d = distanciaALineas(toLonLat(getCenter(ol[n].getGeometry()!.getExtent())) as LonLat, lugar.lineas!);
        return { ...f, properties: { distancia: `${(d / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km`, ...f.properties }, d };
      })
      .filter(f => f.d >= i.relacion.desde && f.d <= i.relacion.hasta)
      .sort((a, b) => a.d - b.d)
      .map(({ d: _d, ...f }) => f);
    // La franja exacta se filtra acá: el total es lo que quedó (numberMatched cuenta también lo de afuera).
    total = features.length;
  }
  const resultado = armarResultado(i.capa, total, { type: 'FeatureCollection', features } as never);
  return { origen: 'lenguaje', titulo: describir(i), capas: mostrar(visor, resultado.total ? [resultado] : []) };
}
