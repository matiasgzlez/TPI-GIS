import type { Modo } from '../../herramientas';

// Los nombres del profesional, con el vocabulario de un SIG: qué operación es y con qué servicio OGC se hace
// (lo que de verdad pide el visor: ver herramientas.ts y obras.ts).
export const TECNICO: Record<Modo, { corto: string; operacion: string; ayuda: string }> = {
  navegar: { corto: 'Pan · Zoom', operacion: 'Desplazar y escalar la vista', ayuda: 'Pan: arrastrá, o espacio + mouse y botón del medio con cualquier herramienta (como QGIS) · Zoom: rueda, pellizco, Re Pág / Av Pág · clic derecho: identificar' },
  punto: { corto: 'Identificar', operacion: 'Identificar entidades · WMS GetFeatureInfo', ayuda: 'Identificar: clic en el mapa · WMS GetFeatureInfo sobre las capas elegidas (hasta 10 entidades)' },
  rectangulo: { corto: 'Selección BBOX', operacion: 'Selección espacial · WFS GetFeature con filtro BBOX', ayuda: 'Selección BBOX: arrastrá un rectángulo · WFS 1.1.0 GetFeature con ogc:BBOX en EPSG:3857, a la escala actual' },
  distancia: { corto: 'Longitud', operacion: 'Medir longitud geodésica', ayuda: 'Longitud geodésica: clic en cada vértice · doble clic para terminar' },
  area: { corto: 'Área', operacion: 'Medir área geodésica', ayuda: 'Área geodésica: clic en cada vértice · doble clic para cerrar el polígono' },
  alta: { corto: 'Digitalizar', operacion: 'Alta de entidad · WFS-T Insert en obras_rn11', ayuda: 'Digitalizar: clic sobre la traza · la obra se inserta en tpi:obras_rn11 por WFS-T' },
};

// La ayuda de la herramienta elegida, con lo técnico en negrita.
export function AyudaTecnica({ modo }: { modo: Modo }) {
  const [nombre, ...resto] = TECNICO[modo].ayuda.split(': ');
  return <><strong className="font-semibold text-[var(--tinta)]">{nombre}:</strong> {resto.join(': ')}</>;
}
