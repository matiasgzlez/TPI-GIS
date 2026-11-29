// Explorador de resultados: cuando una consulta por rectángulo encuentra miles de entidades (el panel
// muestra las primeras 50 por capa), acá se recorren todas. Nada se baja entero: GeoServer pagina
// (startIndex + maxFeatures), ordena (sortBy), busca (ogc:PropertyIsLike) y cuenta por clase (se pide
// solo esa columna, sin geometría). Siempre con el mismo filtro OGC de la consulta (BBOX y lo que se
// dibuja a esa escala), así los totales coinciden con los del panel.
import { URL_WFS, WORKSPACE } from './config';
import { ABRE_FILTRO, conTope, type PedidoOgc } from './herramientas';
import type { Columna } from './tabla';

export const POR_PAGINA = 50;
// Para contar por clase se piden hasta 100.000 valores de una columna (las 96.056 "otras edificaciones" entran).
const TOPE_CONTEO = 100_000;

export interface Pedido {
  capa: string;
  // El filtro OGC de la consulta (sin <ogc:Filter>): BBOX y reglas de escala.
  filtro: string;
  busqueda: string;
  // Solo las de una clase (por ejemplo tipo = "Laguna").
  clase: { columna: string; valor: string | null } | null;
  orden: { columna: string; descendente: boolean } | null;
}

const escapar = (v: string) => v.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
const sinTildes = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '');

// El filtro completo: el de la consulta, más la búsqueda (en todas las columnas de texto, sin tildes ni
// mayúsculas) y la clase elegida.
export function filtroOgc(p: Pedido, columnas: Columna[]) {
  const partes = [p.filtro];
  const texto = sinTildes(p.busqueda.trim()).replace(/[*.!]/g, '');
  if (texto) {
    const textuales = columnas.filter(c => c.tipo === 'texto');
    // Sin tildes, "ñ" se volvería "n" (y "ñ" sola traería toda la capa): si la búsqueda tiene eñes, además
    // se exige que estén en su lugar (cualquier letra en las demás posiciones, con o sin tilde).
    const original = p.busqueda.trim().replace(/[*.!]/g, '');
    const conEnie = /ñ/i.test(original) && original.length === texto.length;
    const conEnies = conEnie ? [...original].map(l => (/ñ/i.test(l) ? l : '.')).join('') : '';
    const como = textuales.map(c => {
      const sinAcentos = '<ogc:PropertyIsLike wildCard="*" singleChar="." escapeChar="!" matchCase="false">'
        + `<ogc:Function name="strStripAccents"><ogc:PropertyName>${c.nombre}</ogc:PropertyName></ogc:Function>`
        + `<ogc:Literal>*${escapar(texto)}*</ogc:Literal></ogc:PropertyIsLike>`;
      if (!conEnie) return sinAcentos;
      const enies = '<ogc:PropertyIsLike wildCard="*" singleChar="." escapeChar="!" matchCase="false">'
        + `<ogc:PropertyName>${c.nombre}</ogc:PropertyName><ogc:Literal>*${escapar(conEnies)}*</ogc:Literal></ogc:PropertyIsLike>`;
      return `<ogc:And>${sinAcentos}${enies}</ogc:And>`;
    });
    if (como.length) partes.push(como.length > 1 ? `<ogc:Or>${como.join('')}</ogc:Or>` : como[0]);
  }
  if (p.clase) {
    partes.push(p.clase.valor === null
      ? `<ogc:PropertyIsNull><ogc:PropertyName>${p.clase.columna}</ogc:PropertyName></ogc:PropertyIsNull>`
      : `<ogc:PropertyIsEqualTo matchCase="true"><ogc:PropertyName>${p.clase.columna}</ogc:PropertyName><ogc:Literal>${escapar(p.clase.valor)}</ogc:Literal></ogc:PropertyIsEqualTo>`);
  }
  return `${ABRE_FILTRO}${partes.length > 1 ? `<ogc:And>${partes.join('')}</ogc:And>` : partes[0]}</ogc:Filter>`;
}

function parametros(p: Pedido, columnas: Columna[], extra: Record<string, string>) {
  return {
    service: 'WFS', version: '1.1.0', request: 'GetFeature', typeName: `${WORKSPACE}:${p.capa}`,
    outputFormat: 'application/json', srsName: 'EPSG:3857', FILTER: filtroOgc(p, columnas), ...extra,
  };
}

async function pedirWfs(params: Record<string, string>, señal?: AbortSignal) {
  const r = await fetch(URL_WFS, { method: 'POST', body: new URLSearchParams(params), signal: conTope(señal, 60_000) });
  const texto = await r.text();
  if (r.status === 502 || r.status === 504) throw new Error('El servidor de mapas (GeoServer) no está respondiendo. Probá de nuevo en un momento.');
  if (!r.ok || texto.startsWith('<')) throw new Error('GeoServer no pudo responder.');
  return JSON.parse(texto) as { features: { id: string; geometry: unknown; properties: Record<string, unknown> }[]; numberMatched?: number; totalFeatures?: number };
}

export const pedidoOgc = (params: Record<string, string>, capa: string): PedidoOgc =>
  ({ servicio: 'WFS', operacion: 'GetFeature', metodo: 'POST', url: new URL(URL_WFS, location.origin).toString(), parametros: params, capa });

export interface Pagina {
  filas: { id: string; valores: Record<string, unknown> }[];
  total: number;
  pedido: PedidoOgc;
}

// Una página (50 entidades), sin geometría: la tabla no la necesita y así pesa poco.
export async function pedirPagina(p: Pedido, columnas: Columna[], pagina: number, señal?: AbortSignal): Promise<Pagina> {
  const extra: Record<string, string> = {
    maxFeatures: String(POR_PAGINA), startIndex: String(pagina * POR_PAGINA),
    propertyName: columnas.map(c => c.nombre).join(','),
  };
  if (p.orden) extra.sortBy = `${p.orden.columna} ${p.orden.descendente ? 'D' : 'A'}`;
  const params = parametros(p, columnas, extra);
  const totalDe = (d: Awaited<ReturnType<typeof pedirWfs>>) => Number(d.numberMatched ?? d.totalFeatures ?? d.features.length);
  let datos = await pedirWfs(params, señal);
  // Recién levantado, GeoServer a veces informa numberMatched 0 aunque devuelva entidades (si el pedido coincide
  // con el conteo por clase). Un total menor que lo ya visto no puede ser: se pide otra vez, y si sigue, se toma
  // como mínimo lo que se ve (así nunca queda "0 resultados" con filas en la tabla).
  const minimo = pagina * POR_PAGINA + datos.features.length;
  if (totalDe(datos) < minimo) datos = await pedirWfs(params, señal);
  return {
    filas: datos.features.map(f => ({ id: f.id, valores: f.properties })),
    total: Math.max(totalDe(datos), pagina * POR_PAGINA + datos.features.length),
    pedido: pedidoOgc(params, p.capa),
  };
}

export interface Clase { valor: string | null; cantidad: number }

// Cuántas hay de cada clase (los valores de una columna) entre TODAS las que cumplen el filtro.
export async function contarPorClase(p: Pedido, columnas: Columna[], columna: string, señal?: AbortSignal): Promise<{ clases: Clase[]; contadas: number; total: number }> {
  const params = parametros({ ...p, clase: null }, columnas, { maxFeatures: String(TOPE_CONTEO), propertyName: columna });
  const datos = await pedirWfs(params, señal);
  const cuenta = new Map<string | null, number>();
  for (const f of datos.features) {
    const v = f.properties[columna];
    const clave = v === null || v === undefined || v === '' ? null : String(v);
    cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1);
  }
  const clases = [...cuenta].map(([valor, cantidad]) => ({ valor, cantidad })).sort((a, b) => b.cantidad - a.cantidad);
  return { clases, contadas: datos.features.length, total: Number(datos.numberMatched ?? datos.totalFeatures ?? datos.features.length) };
}

// La entidad entera (con geometría), para resaltarla y volar hasta ella.
export async function entidad(capa: string, id: string, señal?: AbortSignal) {
  const datos = await pedirWfs({
    service: 'WFS', version: '1.1.0', request: 'GetFeature', typeName: `${WORKSPACE}:${capa}`,
    outputFormat: 'application/json', srsName: 'EPSG:3857', featureID: id,
  }, señal);
  return datos;
}

// Todo lo filtrado, en CSV (con la geometría en WKT, en WGS 84): QGIS y Excel lo abren directo.
export async function exportarCsv(p: Pedido, columnas: Columna[], señal?: AbortSignal) {
  const params = { ...parametros(p, columnas, { maxFeatures: String(TOPE_CONTEO), propertyName: ['geom', ...columnas.map(c => c.nombre)].join(',') }), outputFormat: 'csv', srsName: 'EPSG:4326' };
  const r = await fetch(URL_WFS, { method: 'POST', body: new URLSearchParams(params), signal: conTope(señal, 60_000) });
  const blob = await r.blob();
  if (!r.ok || (await blob.slice(0, 64).text()).includes('ExceptionReport')) throw new Error('GeoServer no pudo exportar.');
  return new Blob(['﻿', blob], { type: 'text/csv;charset=utf-8' });
}

// La columna para agrupar que más dice de cada capa: "tipo" si la tiene; si no, la primera de texto que no
// sea el nombre.
export function columnaParaAgrupar(columnas: Columna[]) {
  return columnas.find(c => c.nombre === 'tipo')?.nombre
    ?? columnas.find(c => c.tipo === 'texto' && !['nombre', 'precision', 'escala', 'fuente'].includes(c.nombre))?.nombre
    ?? null;
}
