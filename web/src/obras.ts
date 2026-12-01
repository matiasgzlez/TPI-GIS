import Feature from 'ol/Feature';
import WFS from 'ol/format/WFS';
import type Point from 'ol/geom/Point';
import { toLonLat } from 'ol/proj';
import { NAMESPACE, URL_WFST, WORKSPACE } from './config';
import { trazaRn11 } from './analisisRuta';
import { distanciaALineas, recortar, type LonLat } from './geodesia';

export interface DatosObra {
  tipo_obra: string;
  prioridad: string;
  descripcion: string;
}

// Las obras son de la RN11 en Chaco: el punto tiene que estar a menos de 2 km de la traza (recortada al
// límite provincial). El visor lo chequea antes de abrir el formulario y la base lo vuelve a exigir
// (sql/03_obras_rn11.sql), así un pedido armado a mano tampoco puede cargar una obra en otro lado.
export const DISTANCIA_MAXIMA_OBRA = 2000;

export async function distanciaARn11(punto: Point): Promise<number> {
  const { lineas, recorte } = await trazaRn11();
  return distanciaALineas(toLonLat(punto.getCoordinates()) as LonLat, recortar(lineas, recorte));
}

// WFS-T Insert sobre obras_rn11. Devuelve el id que asignó GeoServer.
export async function guardarObra(punto: Point, datos: DatosObra): Promise<string> {
  const obra = new Feature({ geom: punto.clone(), ...datos, descripcion: datos.descripcion || null });
  obra.setGeometryName('geom');

  const formato = new WFS();
  const xml = formato.writeTransaction([obra], [], [], {
    featureNS: NAMESPACE, featurePrefix: WORKSPACE, featureType: 'obras_rn11', srsName: 'EPSG:3857', nativeElements: [],
  });
  const respuesta = await fetch(URL_WFST, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml' },
    body: new XMLSerializer().serializeToString(xml),
  });
  const texto = await respuesta.text();
  const resultado = respuesta.ok && !texto.includes('Exception') ? formato.readTransactionResponse(texto) : undefined;
  if (resultado?.transactionSummary.totalInserted !== 1) throw new Error(texto);
  return resultado.insertIds[0];
}
