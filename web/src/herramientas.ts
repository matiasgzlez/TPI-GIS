import type Feature from 'ol/Feature';
import type MapBrowserEvent from 'ol/MapBrowserEvent';
import Overlay from 'ol/Overlay';
import type Point from 'ol/geom/Point';
import type { Geometry, LineString, Polygon } from 'ol/geom';
import DragBox from 'ol/interaction/DragBox';
import Draw from 'ol/interaction/Draw';
import GeoJSON from 'ol/format/GeoJSON';
import { getArea, getLength } from 'ol/sphere';
import { unByKey } from 'ol/Observable';
import type { EventsKey } from 'ol/events';
import { useSyncExternalStore } from 'react';
import { URL_WFS, WORKSPACE, tituloDeCapa } from './config';
import { cambiarCapas, capasDerecha, capasEn, capasVisibles, consultarPuntoWms, corteEnCoordenada, denominadorWms, estiloDibujo, urlGetFeatureInfo, type Visor } from './visor';
import { filtroVisible } from './estilos';

export type Modo = 'navegar' | 'punto' | 'rectangulo' | 'distancia' | 'area' | 'alta';

export const HERRAMIENTAS: Record<Modo, { titulo: string; corto: string; ayuda: string; tecla: string }> = {
  navegar: { titulo: 'Navegar', corto: 'Navegar', ayuda: 'Arrastrá para moverte (o espacio + mouse, como en QGIS) · rueda o pellizco para acercar', tecla: '1' },
  punto: { titulo: 'Consulta por punto', corto: 'Punto', ayuda: 'Hacé clic sobre el mapa para ver qué hay en ese lugar', tecla: '2' },
  rectangulo: { titulo: 'Consulta por rectángulo', corto: 'Rectángulo', ayuda: 'Arrastrá un rectángulo: se consultan todas las capas visibles', tecla: '3' },
  distancia: { titulo: 'Medir distancia', corto: 'Distancia', ayuda: 'Clic en cada vértice · doble clic para terminar', tecla: '4' },
  area: { titulo: 'Medir área', corto: 'Área', ayuda: 'Clic en cada vértice · doble clic para cerrar el polígono', tecla: '5' },
  alta: { titulo: 'Nueva obra', corto: 'Nueva obra', ayuda: 'Hacé clic sobre la traza donde va la obra', tecla: '6' },
};

export interface Entidad {
  id: string;
  atributos: [string, string][];
  feature: Feature<Geometry>;
}

export interface ResultadoCapa {
  capa: string;
  titulo: string;
  total: number;
  entidades: Entidad[];
  // Consulta por rectángulo: el filtro OGC con el que se pidió (BBOX y lo que se dibuja a esa escala). Con él,
  // el explorador pide todas las entidades (no solo las primeras 50) de a páginas.
  filtro?: string;
}

// Un pedido a GeoServer, tal como sale del navegador (lo que se ve en F12 → Red). Sirve para explicar qué
// servicio OGC responde cada cosa.
export interface PedidoOgc {
  servicio: 'WMS' | 'WFS' | 'WFS-T';
  operacion: string;
  metodo: 'GET' | 'POST';
  url: string;
  // Lo que va en el cuerpo del POST (formulario), si lo hay.
  parametros?: Record<string, string>;
  capa?: string;
}

export interface Consulta {
  origen: 'punto' | 'rectangulo' | 'lenguaje';
  capas: ResultadoCapa[];
  // Consultas en lenguaje natural: la pregunta como la entendió el visor.
  titulo?: string;
  // Lo que se le pidió a GeoServer para armarla.
  pedidos?: PedidoOgc[];
  // La consulta se hizo sobre una sola capa (elegida en "Qué consultar").
  soloCapa?: string;
}

// --- Qué capa consultar (como el "modo" de la herramienta Identificar de QGIS) ---
// null: todas las capas prendidas. Un nombre: solo esa capa (se prende si estaba apagada).
let soloCapa: string | null = null;
const oyentesCapa = new Set<() => void>();
export const capaAConsultar = () => soloCapa;
export function elegirCapaAConsultar(capa: string | null) {
  soloCapa = capa;
  oyentesCapa.forEach(f => f());
}
const suscribirCapaAConsultar = (f: () => void) => { oyentesCapa.add(f); return () => { oyentesCapa.delete(f); }; };
export const useCapaAConsultar = () => useSyncExternalStore(suscribirCapaAConsultar, capaAConsultar);

// Cada consulta tiene un turno: si llega la respuesta de una vieja (dos clics rápidos, o se cambió de
// herramienta mientras GeoServer contestaba), se descarta y no pisa la nueva.
let turno = 0;
export const nuevoTurno = () => ++turno;
export const vigente = (t: number) => t === turno;

export interface Medicion {
  tipo: 'distancia' | 'area';
  texto: string;
  terminada: boolean;
}

export interface Avisos {
  // `zona`: lo que se consultó (el punto o el rectángulo, como extensión), para que la isla del simple no lo tape.
  consultando: (origen: Consulta['origen'], zona?: number[]) => void;
  consulta: (consulta: Consulta) => void;
  error: (mensaje: string) => void;
  medicion: (medicion: Medicion | null) => void;
  nuevaObra: (punto: Point) => void;
}

const LIMITE_POR_CAPA = 500;

// Activa la herramienta y devuelve la función que la desactiva (la usa el useEffect de App).
export function activarHerramienta(visor: Visor, modo: Modo, avisos: Avisos): () => void {
  const { mapa, dibujo } = visor;
  dibujo.clear();

  if (modo === 'punto') {
    const alHacerClic = (e: MapBrowserEvent) => consultarAqui(visor, e.coordinate, avisos);
    mapa.on('singleclick', alHacerClic);
    return () => { nuevoTurno(); mapa.un('singleclick', alHacerClic); };
  }

  if (modo === 'rectangulo') {
    // Solo con el botón principal: el del medio (o la barra espaciadora) mueve el mapa, como en QGIS.
    const caja = new DragBox({ condition: e => (e.originalEvent as PointerEvent).button === 0 && !e.originalEvent.shiftKey, className: 'caja-consulta' });
    caja.on('boxend', () => {
      const extension = caja.getGeometry().getExtent();
      // Un clic sin arrastrar no es un rectángulo.
      const [x1, y1, x2, y2] = extension;
      const res = mapa.getView().getResolution() ?? 1;
      if ((x2 - x1) / res < 4 && (y2 - y1) / res < 4) return;
      const t = nuevoTurno();
      avisos.consultando('rectangulo', extension);
      consultarRectangulo(visor, extension).then(c => vigente(t) && avisos.consulta(c), e => vigente(t) && avisos.error(mensajeError(e)));
    });
    mapa.addInteraction(caja);
    return () => { nuevoTurno(); mapa.removeInteraction(caja); };
  }

  if (modo === 'distancia' || modo === 'area') return activarMedicion(visor, modo, avisos);

  if (modo === 'alta') {
    const dibujar = new Draw({ source: dibujo, type: 'Point', style: estiloDibujo });
    dibujar.on('drawstart', () => dibujo.clear());
    dibujar.on('drawend', e => avisos.nuevaObra(e.feature.getGeometry() as Point));
    mapa.addInteraction(dibujar);
    return () => {
      mapa.removeInteraction(dibujar);
      dibujo.clear();
    };
  }

  return () => {};
}

// Medición geodésica (ni en grados ni en metros de Mercator), con una etiqueta que sigue al dibujo.
function activarMedicion(visor: Visor, tipo: 'distancia' | 'area', avisos: Avisos) {
  const { mapa, dibujo } = visor;
  const etiqueta = document.createElement('div');
  etiqueta.className = 'etiqueta-medida';
  const overlay = new Overlay({ element: etiqueta, offset: [14, -14], positioning: 'bottom-left', stopEvent: false });
  mapa.addOverlay(overlay);

  const dibujar = new Draw({ source: dibujo, type: tipo === 'distancia' ? 'LineString' : 'Polygon', style: estiloDibujo });
  let escucha: EventsKey | undefined;

  const medir = (geometria: Geometry, terminada: boolean) => {
    const texto = tipo === 'distancia' ? formatoDistancia(getLength(geometria)) : formatoArea(getArea(geometria));
    etiqueta.textContent = texto;
    etiqueta.classList.toggle('terminada', terminada);
    const punto = tipo === 'distancia'
      ? (geometria as LineString).getLastCoordinate()
      : (geometria as Polygon).getInteriorPoint().getCoordinates();
    overlay.setPosition(punto);
    avisos.medicion({ tipo, texto, terminada });
  };

  dibujar.on('drawstart', e => {
    dibujo.clear();
    const geometria = e.feature.getGeometry()!;
    escucha = geometria.on('change', () => medir(geometria, false));
  });
  dibujar.on('drawend', e => {
    if (escucha) unByKey(escucha);
    medir(e.feature.getGeometry()!, true);
  });
  mapa.addInteraction(dibujar);

  return () => {
    if (escucha) unByKey(escucha);
    mapa.removeInteraction(dibujar);
    mapa.removeOverlay(overlay);
    dibujo.clear();
    avisos.medicion(null);
  };
}

export function formatoDistancia(metros: number) {
  return metros < 1000
    ? `${Math.round(metros).toLocaleString('es-AR')} m`
    : `${(metros / 1000).toLocaleString('es-AR', { maximumFractionDigits: 2, minimumFractionDigits: 2 })} km`;
}

export function formatoArea(m2: number) {
  if (m2 < 10_000) return `${Math.round(m2).toLocaleString('es-AR')} m²`;
  if (m2 < 1_000_000) return `${(m2 / 10_000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} ha`;
  return `${(m2 / 1_000_000).toLocaleString('es-AR', { maximumFractionDigits: 2, minimumFractionDigits: 2 })} km²`;
}

interface FeatureGeoJSON {
  id: string;
  properties: Record<string, unknown>;
}

// Ningún pedido a GeoServer queda colgado: a los 20 s se corta y se avisa.
export const conTope = (señal?: AbortSignal, ms = 20_000) => (señal ? AbortSignal.any([señal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms));

// Los errores, en castellano: sin conexión (GeoServer apagado) el navegador dice "Failed to fetch".
export function mensajeError(e: unknown) {
  if (e instanceof DOMException && e.name === 'TimeoutError') return 'El servidor de mapas (GeoServer) no respondió a tiempo. Probá de nuevo en un momento.';
  const texto = e instanceof Error ? e.message : String(e);
  if (/failed to fetch|networkerror|load failed/i.test(texto)) return 'No hay conexión con el servidor de mapas (GeoServer).';
  return texto.replace(/^Error:\s*/, '');
}

// "¿Qué hay acá?": la consulta por punto en una coordenada. La usan la herramienta y el clic derecho.
export function consultarAqui(visor: Visor, coordenada: number[], avisos: Pick<Avisos, 'consultando' | 'consulta' | 'error'>) {
  const t = nuevoTurno();
  avisos.consultando('punto', [...coordenada, ...coordenada]);
  consultarPunto(visor, coordenada).then(c => vigente(t) && avisos.consulta(c), e => vigente(t) && avisos.error(mensajeError(e)));
}

// La capa elegida en "Qué consultar", prendida si estaba apagada (si no, no se vería lo que se encontró).
function capaElegida(visor: Visor) {
  if (!soloCapa) return null;
  if (!visor.visibles.has(soloCapa)) cambiarCapas(visor, [soloCapa], true);
  return soloCapa;
}

const absoluta = (url: string) => new URL(url, location.origin).toString();

// WMS GetFeatureInfo sobre todas las capas visibles; GeoServer devuelve hasta 10 entidades. Con la
// cortina (T6), las que se ven de ese lado.
async function consultarPunto(visor: Visor, coordenada: number[]): Promise<Consulta> {
  const elegida = capaElegida(visor);
  const { nombres, derecha } = elegida ? { nombres: [elegida], derecha: false } : capasEn(visor, visor.mapa.getPixelFromCoordinate(coordenada));
  if (!nombres.length) return { origen: 'punto', capas: [], soloCapa: elegida ?? undefined };
  const pedido: PedidoOgc = { servicio: 'WMS', operacion: 'GetFeatureInfo', metodo: 'POST', url: absoluta(urlGetFeatureInfo(visor, coordenada, nombres, 10)), parametros: { SLD_BODY: '(estilo de las capas, en SLD)' } };
  const datos = await consultarPuntoWms(visor, coordenada, nombres, 10, undefined, derecha);
  const porCapa = new Map<string, FeatureGeoJSON[]>();
  for (const f of datos.features as FeatureGeoJSON[]) {
    const capa = f.id.split('.')[0];
    porCapa.set(capa, [...(porCapa.get(capa) ?? []), f]);
  }
  // Mismo orden que el panel de capas: la de más arriba primero.
  const orden = [...nombres].reverse();
  const capasConResultado = [...porCapa.entries()]
    .sort(([a], [b]) => orden.indexOf(a) - orden.indexOf(b))
    .map(([capa, features]) => armarResultado(capa, features.length, { ...datos, features }));
  return { origen: 'punto', capas: mostrar(visor, capasConResultado), pedidos: [pedido], soloCapa: elegida ?? undefined };
}

// WFS GetFeature dentro de un rectángulo, solo con lo que el estilo dibuja a la escala actual (el mismo
// criterio que el mapa y la consulta por punto). Va por POST en WFS 1.1.0: el filtro OGC de las
// reglas (hasta unos KB) lleva el BBOX adentro, y en 2.0.0 GeoServer no acepta filtros ogc:.
// Devuelve null si la capa no se dibuja a esta escala.
async function consultarCapaVisible(visor: Visor, capa: string, extension: number[], pedidos?: PedidoOgc[]): Promise<ResultadoCapa | null> {
  // Una capa en calor se ve como mancha a cualquier escala: se consulta sin el filtro de escala de sus puntos.
  const reglas = visor.calor.has(capa) ? '' : filtroVisible(capa, denominadorWms(visor));
  if (reglas === false) return null;
  const [x1, y1, x2, y2] = extension;
  const caja = '<ogc:BBOX><ogc:PropertyName>geom</ogc:PropertyName><gml:Envelope srsName="EPSG:3857">'
    + `<gml:lowerCorner>${x1} ${y1}</gml:lowerCorner><gml:upperCorner>${x2} ${y2}</gml:upperCorner></gml:Envelope></ogc:BBOX>`;
  const condicion = reglas ? `<ogc:And>${caja}${reglas}</ogc:And>` : caja;
  const filtro = `${ABRE_FILTRO}${condicion}</ogc:Filter>`;
  const parametros = {
    service: 'WFS', version: '1.1.0', request: 'GetFeature', typeName: `${WORKSPACE}:${capa}`,
    outputFormat: 'application/json', srsName: 'EPSG:3857', maxFeatures: String(LIMITE_POR_CAPA), FILTER: filtro,
  };
  pedidos?.push({ servicio: 'WFS', operacion: 'GetFeature', metodo: 'POST', url: absoluta(URL_WFS), parametros, capa });
  const respuesta = await fetch(URL_WFS, { method: 'POST', body: new URLSearchParams(parametros), signal: conTope() });
  const texto = await respuesta.text();
  if (respuesta.status === 502 || respuesta.status === 504) throw new Error('El servidor de mapas (GeoServer) no está respondiendo. Probá de nuevo en un momento.');
  if (!respuesta.ok || texto.startsWith('<')) throw new Error('GeoServer no pudo responder la consulta.');
  const datos = JSON.parse(texto);
  return { ...armarResultado(capa, datos.numberMatched ?? datos.totalFeatures ?? datos.features.length, datos), filtro: condicion };
}

export const ABRE_FILTRO = '<ogc:Filter xmlns:ogc="http://www.opengis.net/ogc" xmlns:gml="http://www.opengis.net/gml">';

// Una consulta por cada capa visible, con un límite de entidades por capa. Con la cortina (T6), cada capa
// se consulta solo en la parte del rectángulo donde se ve: las de un solo lado, hasta el corte.
async function consultarRectangulo(visor: Visor, extension: number[]): Promise<Consulta> {
  const elegida = capaElegida(visor);
  const izquierda = elegida ? [elegida] : [...capasVisibles(visor)].reverse();
  const derecha = elegida ? [] : [...capasDerecha(visor)].reverse();
  const corte = elegida ? null : corteEnCoordenada(visor);
  const nombres = [...new Set([...izquierda, ...derecha])];
  const parte = (capa: string) => {
    if (corte === null) return extension;
    const [x1, y1, x2, y2] = extension;
    const enIzquierda = izquierda.includes(capa);
    const enDerecha = derecha.includes(capa);
    if (enIzquierda && enDerecha) return extension;
    const recorte = enIzquierda ? [x1, y1, Math.min(x2, corte), y2] : [Math.max(x1, corte), y1, x2, y2];
    return recorte[2] > recorte[0] ? recorte : null;
  };
  const pedidos: PedidoOgc[] = [];
  const resultados = await Promise.all(nombres.map(capa => {
    const zona = parte(capa);
    return zona ? consultarCapaVisible(visor, capa, zona, pedidos) : null;
  }));
  // Sin resaltado: con muchas entidades el contorno tapaba el mapa. Los resultados quedan en el panel.
  mostrar(visor, []);
  return { origen: 'rectangulo', capas: resultados.filter((r): r is ResultadoCapa => !!r && r.total > 0), pedidos, soloCapa: elegida ?? undefined };
}

// Una capa dentro de una extensión (la vista actual): lo usan las consultas predichas.
export async function consultarCapaEnExtension(visor: Visor, capa: string, extension: number[]): Promise<Consulta> {
  const pedidos: PedidoOgc[] = [];
  const resultado = await consultarCapaVisible(visor, capa, extension, pedidos);
  if (!resultado) return { origen: 'rectangulo', titulo: `${tituloDeCapa(capa)} no se dibuja a esta escala: acercate para verla`, capas: mostrar(visor, []) };
  return { origen: 'rectangulo', titulo: `${tituloDeCapa(capa)} en esta vista`, capas: mostrar(visor, resultado.total ? [resultado] : []), pedidos };
}


// Campos técnicos del IGN (identificadores, metadatos de carga, símbolos de MicroStation) que no le
// dicen nada a quien consulta el mapa.
export const OCULTOS = new Set([
  'gid', 'id', 'fid', 'objectid', 'cell_name', 'group', 'rotation', 'shape_leng', 'shape_area', 'length',
  'signo', 'operador', 'responsabl', 'cargo', 'dataset', 'fclass', 'sp', 'datum', 'ac', 't_act', 'coord', 'progreso', 'actualizac',
]);

export function armarResultado(capa: string, total: number, datos: { features: FeatureGeoJSON[] }): ResultadoCapa {
  const features = new GeoJSON().readFeatures(datos, { dataProjection: 'EPSG:3857' });
  return {
    capa,
    titulo: tituloDeCapa(capa),
    total,
    entidades: datos.features.map((f, i) => ({
      id: f.id,
      feature: features[i],
      atributos: Object.entries(f.properties)
        .filter(([k, v]) => v !== null && v !== '' && !OCULTOS.has(k) && !k.startsWith('igds_'))
        .map(([k, v]) => [k, typeof v === 'number' ? v.toLocaleString('es-AR') : String(v)]),
    })),
  };
}

// Las capas que cubren todo (provincias, países) se listan pero no se resaltan: su contorno taparía
// lo que de verdad se consultó.
const SIN_RESALTAR = new Set(['provincias', 'pais_lim']);

export function mostrar(visor: Visor, capas: ResultadoCapa[]) {
  visor.resaltado.clear();
  visor.foco.clear();
  visor.resaltado.addFeatures(capas.filter(c => !SIN_RESALTAR.has(c.capa)).flatMap(c => c.entidades.map(e => e.feature)));
  return capas;
}
