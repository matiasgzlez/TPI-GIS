// Moverse por el mapa como en QGIS, con cualquier herramienta elegida (no solo con "Mover"):
//   · barra espaciadora apretada + mover el mouse → desplaza (en QGIS, igual);
//   · botón del medio (o la rueda apretada) + arrastrar → desplaza;
//   · flechas → desplazan un cuarto de pantalla; Re Pág / Av Pág → acercan y alejan;
//   · rueda o dos dedos → acercan donde está el cursor (lo hace OpenLayers: MouseWheelZoom);
//   · Shift + arrastrar → zoom a un rectángulo (DragZoom de OpenLayers, como la lupa de QGIS).
// Opcional (Configuración): dos dedos en el trackpad mueven el mapa y el pellizco acerca, como en las
// apps de mapas de la Mac. En el trackpad, el pellizco llega como rueda con Ctrl apretado.
import type Map from 'ol/Map';
import MouseWheelZoom from 'ol/interaction/MouseWheelZoom';
import KeyboardPan from 'ol/interaction/KeyboardPan';
import KeyboardZoom from 'ol/interaction/KeyboardZoom';
import { escribiendoEn, hayDialogoModal } from './interfaz';

// El último botón tocado con el mouse (o el dedo). Se olvida al moverse con Tab.
let tocadoConPuntero: Element | null = null;
const alTocar = (e: PointerEvent) => { tocadoConPuntero = e.target instanceof Element ? e.target.closest('button') : null; };
const alTabular = (e: KeyboardEvent) => { if (e.key === 'Tab') tocadoConPuntero = null; };

// Las teclas valen cuando el foco no está en un control (una lista, un campo de texto). Un botón que quedó con
// foco porque se lo tocó con el mouse (elegir una herramienta y después moverse con espacio, como en QGIS) no
// cuenta; si se llegó con el teclado (Tab), Espacio sigue apretando el botón.
// (No sirve :focus-visible: Chrome lo prende apenas se aprieta una tecla, justo el espacio.)
function focoLibre(mapa: Map) {
  const activo = document.activeElement;
  if (!activo || activo === document.body || mapa.getViewport()?.contains(activo)) return true;
  return activo instanceof HTMLButtonElement && activo === tocadoConPuntero;
}

export function activarNavegacionQgis(mapa: Map, { dosDedosMueven }: { dosDedosMueven: boolean }): () => void {
  const viewport = mapa.getViewport()!;
  const vista = mapa.getView();
  const desplazar = (dx: number, dy: number) => {
    const res = vista.getResolution();
    if (!res) return;
    vista.adjustCenter([-dx * res, dy * res]);
  };

  // Las de teclado de OpenLayers se apagan: estas las reemplazan (y no se duplica el desplazamiento).
  const propias = mapa.getInteractions().getArray().filter(i => i instanceof KeyboardPan || i instanceof KeyboardZoom);
  propias.forEach(i => i.setActive(false));

  // --- Barra espaciadora ---
  let espacio = false;
  let ultimo: [number, number] | null = null;
  const alApretar = (e: KeyboardEvent) => {
    // Mientras se mantiene apretada, las repeticiones tampoco llegan a los botones.
    if (e.code === 'Space' && e.repeat && espacio) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.code !== 'Space' || e.repeat || hayDialogoModal() || escribiendoEn(e.target) || !focoLibre(mapa)) return;
    e.preventDefault();
    // Los botones de HeroUI (React Aria) toman el espacio para apretarse: acá se lo queda el mapa.
    e.stopPropagation();
    espacio = true;
    ultimo = null;
    viewport.classList.add('arrastrando-espacio');
  };
  const alSoltar = (e: KeyboardEvent) => {
    if (e.code !== 'Space' || !espacio) return;
    // Si el foco quedó en un botón, soltar el espacio lo apretaría (los botones se activan al soltar).
    e.preventDefault();
    e.stopPropagation();
    espacio = false;
    viewport.classList.remove('arrastrando-espacio');
  };
  const alMover = (e: PointerEvent) => {
    if (!espacio) return;
    if (ultimo) desplazar(e.clientX - ultimo[0], e.clientY - ultimo[1]);
    ultimo = [e.clientX, e.clientY];
  };
  // Con la barra apretada, un clic no consulta ni dibuja.
  const bloquear = (e: PointerEvent) => { if (espacio) { e.stopPropagation(); e.preventDefault(); } };

  // --- Botón del medio ---
  let medio: [number, number] | null = null;
  const alBajar = (e: PointerEvent) => {
    if (e.button !== 1) return bloquear(e);
    e.preventDefault();
    e.stopPropagation();
    medio = [e.clientX, e.clientY];
    viewport.setPointerCapture(e.pointerId);
    viewport.classList.add('arrastrando-espacio');
  };
  const alMoverMedio = (e: PointerEvent) => {
    if (!medio) return;
    e.stopPropagation();
    desplazar(e.clientX - medio[0], e.clientY - medio[1]);
    medio = [e.clientX, e.clientY];
  };
  const alSubir = (e: PointerEvent) => {
    if (!medio || e.button !== 1) return;
    e.stopPropagation();
    medio = null;
    viewport.classList.remove('arrastrando-espacio');
  };
  // En Windows, el botón del medio abre el desplazamiento automático del navegador.
  const sinAutoDesplazar = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };

  // --- Flechas y Re Pág / Av Pág ---
  const alTeclear = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || hayDialogoModal() || escribiendoEn(e.target) || !focoLibre(mapa)) return;
    const tam = mapa.getSize();
    if (!tam) return;
    const paso = { ArrowLeft: [tam[0] / 4, 0], ArrowRight: [-tam[0] / 4, 0], ArrowUp: [0, tam[1] / 4], ArrowDown: [0, -tam[1] / 4] }[e.key];
    if (paso) {
      e.preventDefault();
      const res = vista.getResolution()!;
      const c = vista.getCenter()!;
      vista.animate({ center: [c[0] - paso[0] * res, c[1] + paso[1] * res], duration: 200 });
      return;
    }
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      vista.animate({ zoom: vista.getZoom()! + (e.key === 'PageUp' ? 1 : -1), duration: 220 });
    }
  };

  // --- Dos dedos que mueven (opcional) ---
  const rueda = mapa.getInteractions().getArray().find((i): i is MouseWheelZoom => i instanceof MouseWheelZoom);
  let fin: ReturnType<typeof setTimeout> | undefined;
  let interactuando = false;
  const alDeslizar = (e: WheelEvent) => {
    e.preventDefault();
    if (!interactuando) { vista.beginInteraction(); interactuando = true; }
    clearTimeout(fin);
    fin = setTimeout(() => { vista.endInteraction(); interactuando = false; }, 160);
    if (e.ctrlKey) {
      // Pellizco: acerca donde está el cursor.
      const ancla = mapa.getEventCoordinate(e);
      vista.adjustResolution(Math.exp(e.deltaY * 0.01), ancla);
    } else {
      const res = vista.getResolution()!;
      const factor = e.deltaMode === 1 ? 16 : 1;
      vista.adjustCenter([e.deltaX * factor * res, -e.deltaY * factor * res]);
    }
  };
  if (dosDedosMueven) {
    rueda?.setActive(false);
    viewport.addEventListener('wheel', alDeslizar, { passive: false });
  }

  document.addEventListener('pointerdown', alTocar, true);
  window.addEventListener('keydown', alTabular, true);
  // En captura: antes que los botones, que frenan la tecla para apretarse.
  window.addEventListener('keydown', alApretar, true);
  window.addEventListener('keyup', alSoltar, true);
  window.addEventListener('keydown', alTeclear);
  window.addEventListener('pointermove', alMover);
  viewport.addEventListener('pointerdown', alBajar, true);
  viewport.addEventListener('pointermove', alMoverMedio, true);
  viewport.addEventListener('pointerup', alSubir, true);
  viewport.addEventListener('mousedown', sinAutoDesplazar, true);
  // Si se suelta la barra fuera de la ventana, no queda "pegada".
  const alSalir = () => { espacio = false; medio = null; viewport.classList.remove('arrastrando-espacio'); };
  window.addEventListener('blur', alSalir);

  return () => {
    document.removeEventListener('pointerdown', alTocar, true);
    window.removeEventListener('keydown', alTabular, true);
    window.removeEventListener('keydown', alApretar, true);
    window.removeEventListener('keyup', alSoltar, true);
    window.removeEventListener('keydown', alTeclear);
    window.removeEventListener('pointermove', alMover);
    viewport.removeEventListener('pointerdown', alBajar, true);
    viewport.removeEventListener('pointermove', alMoverMedio, true);
    viewport.removeEventListener('pointerup', alSubir, true);
    viewport.removeEventListener('mousedown', sinAutoDesplazar, true);
    window.removeEventListener('blur', alSalir);
    viewport.removeEventListener('wheel', alDeslizar);
    clearTimeout(fin);
    if (interactuando) vista.endInteraction();
    rueda?.setActive(true);
    propias.forEach(i => i.setActive(true));
    alSalir();
  };
}
