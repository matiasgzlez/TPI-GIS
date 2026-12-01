import { transformExtent } from 'ol/proj';
import { GRUPOS } from './config';
import { TIPOS } from './tipos';
import { PROVINCIAS, tituloProvincia } from './provincias';
import { capaSimple, HERRAMIENTAS_SIMPLES, sinSiglas, TEMATICAS } from './interfaz';
import { HERRAMIENTAS, type Modo } from './herramientas';
import type { Interpretacion } from './lenguaje';

// Lo que ofrece el buscador central: acciones del visor, herramientas, capas y lugares.
export type TipoSugerencia = 'accion' | 'herramienta' | 'capa' | 'lugar' | 'pregunta';

export interface Sugerencia {
  id: string;
  tipo: TipoSugerencia;
  titulo: string;
  detalle: string;
  // Palabras con las que también se encuentra ("medir" encuentra "Distancia").
  terminos?: string;
  tecla?: string;
  // Lugares: la extensión a la que vuela el mapa.
  extension?: number[];
  // Preguntas en lenguaje natural: la interpretación y, si vino de "¿Quisiste decir?", qué aprender.
  interpretacion?: Interpretacion;
  aprender?: { frase: string; desconocidas: string[] };
}

const ACCIONES: Sugerencia[] = [
  { id: 'accion:rn11', tipo: 'accion', titulo: 'Ver la RN11 en Chaco', detalle: 'Resalta la traza de la Ruta Nacional 11', terminos: 'ruta nacional 11 rn11 traza obra mantenimiento vial camino' },
  { id: 'accion:chaco', tipo: 'accion', titulo: 'Ver Chaco completo', detalle: 'Encuadra la provincia', terminos: 'chaco provincia encuadrar inicio volver zoom extension' },
  { id: 'accion:apagar', tipo: 'accion', titulo: 'Apagar todas las capas', detalle: 'Deja el mapa vacío', terminos: 'apagar ocultar todas capas limpiar borrar quitar' },
  { id: 'accion:restablecer', tipo: 'accion', titulo: 'Restablecer capas', detalle: 'Vuelve a las capas del inicio', terminos: 'restablecer reiniciar capas iniciales defecto' },
  { id: 'accion:tema', tipo: 'accion', titulo: 'Cambiar tema claro u oscuro', detalle: 'Modo noche para el proyector', terminos: 'tema oscuro claro modo noche dia color' },
];

const TERMINOS_HERRAMIENTA: Record<Modo, string> = {
  navegar: 'navegar mover mano arrastrar',
  punto: 'consulta punto info identificar que hay clic atributos',
  rectangulo: 'consulta rectangulo area seleccion caja varias',
  distancia: 'medir distancia longitud km regla',
  area: 'medir area superficie hectareas poligono',
  alta: 'nueva obra agregar cargar alta punto editar wfs',
};

const HERRAMIENTAS_SUGERIDAS: Sugerencia[] = (Object.keys(HERRAMIENTAS) as Modo[]).map(m => ({
  id: `herramienta:${m}`,
  tipo: 'herramienta',
  titulo: HERRAMIENTAS[m].titulo,
  detalle: HERRAMIENTAS[m].ayuda,
  terminos: TERMINOS_HERRAMIENTA[m],
  tecla: HERRAMIENTAS[m].tecla,
}));

// Cómo se le dice a cada capa en la calle: "ríos" encuentra Cursos de agua.
export const SINONIMOS: Record<string, string> = {
  curso_de_agua_hid: 'rio rios arroyo arroyos riacho riachos riachuelo riachuelos agua',
  espejo_de_agua_hid: 'espejo espejos agua',
  isla: 'isla islas islote islotes',
  infraestructura_hidro: 'embalse embalses',
  muro_embalse: 'muro muros paredon',
  red_vial: 'ruta rutas camino caminos calle',
  vias_secundarias: 'huella huellas picada picadas',
  puente_red_vial_puntos: 'puente puentes',
  salvado_de_obstaculo: 'cruce cruces',
  senalizaciones: 'senalizacion',
  marcas_y_senales: 'marca marcas',
  red_ferroviaria: 'tren trenes ferrocarril ferrocarriles via vias ferroviaria',
  edificios_ferroviarios: 'ferroviario ferroviarios',
  localidades: 'ciudad ciudades pueblo pueblos localidad parajes',
  ejido: 'ejido ejidos',
  provincias: 'provincia limite',
  pais_lim: 'pais paises limitrofes',
  curvas_de_nivel: 'relieve topografia',
  puntos_de_alturas_topograficas: 'altura alturas montana montanas',
  puntos_del_terreno: 'cota cotas acotado acotados',
  edif_educacion: 'escuela escuelas colegio colegios',
  edificio_de_salud_ips: 'hospital hospitales salita salitas clinica clinicas sanatorio sanatorios dispensario dispensarios posta postas',
  edificio_de_seguridad_ips: 'seguridad',
  edificio_publico_ips: 'publico publicos',
  edif_religiosos: 'iglesia iglesias templo templos capilla capillas parroquia parroquias',
  edif_depor_y_esparcimiento: 'deporte deportes esparcimiento',
  edif_construcciones_turisticas: 'turismo turistico turisticos',
  otras_edificaciones: 'edificaciones',
  infraestructura_aeroportuaria_punto: 'avion aviones',
  estructuras_portuarias: 'puerto puertos',
  obra_portuaria: 'darsena darsenas',
  complejo_de_energia_ene: 'energia',
  lineas_de_conduccion_ene: 'ducto ductos',
  obra_de_comunicacion: 'comunicacion comunicaciones',
  actividades_economicas: 'economia',
  actividades_agropecuarias: 'agropecuario agropecuarios',
  veg_arborea: 'arbol arboles',
  veg_arbustiva: 'arbusto arbustos',
  veg_cultivos: 'cultivo cultivos',
  veg_hidrofila: 'humedal humedales',
  obras_rn11: 'obra obras mantenimiento rn11',
};

// La sugerencia de una capa por su nombre técnico (el buscador pone primero la que entiende la pregunta).
export const sugerenciaDeCapa = (nombre: string) => CAPAS_SUGERIDAS.find(s => s.id === `capa:${nombre}`);

const CAPAS_SUGERIDAS: Sugerencia[] = GRUPOS.flatMap(g => g.capas.map(c => ({
  id: `capa:${c.nombre}`,
  tipo: 'capa' as const,
  titulo: c.titulo,
  detalle: g.titulo,
  // Con los tipos que trae la capa: "pajonal" encuentra Hidrófila; "glaciar", Suelo congelado.
  terminos: `${g.titulo} ${c.nombre.replaceAll('_', ' ')} capa ${SINONIMOS[c.nombre] ?? ''} ${(TIPOS[c.nombre] ?? []).join(' ')}`,
})));

const RESISTENCIA: Sugerencia = {
  id: 'lugar:resistencia',
  tipo: 'lugar',
  titulo: 'Resistencia',
  detalle: 'Capital del Chaco',
  extension: transformExtent([-59.06, -27.52, -58.9, -27.39], 'EPSG:4326', 'EPSG:3857'),
};

// Con el buscador vacío: lo más útil para la presentación.
export const DESTACADAS = ['accion:rn11', 'lugar:resistencia', 'herramienta:distancia', 'herramienta:rectangulo', 'accion:apagar']
  .map(id => [...ACCIONES, ...HERRAMIENTAS_SUGERIDAS, RESISTENCIA].find(s => s.id === id)!);

export const normalizar = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// "ruta 16", "rn 81 en formosa", "nacional 40 mendoza": el tablero de cualquier ruta nacional en una
// provincia que la tenga (antes solo se llegaba con doble clic sobre la ruta). Sin provincia, Chaco
// primero y después las demás por las que pasa.
export function rutasSugeridas(texto: string): Sugerencia[] {
  const t = normalizar(texto);
  const coincidencia = t.match(/\b(?:rn|ruta(?:\s+nacional)?|nacional)\s*(\d{1,3})\b(.*)$/);
  if (!coincidencia) return [];
  const [, numero, resto] = coincidencia;
  const lugar = normalizar(resto.replace(/^\s*(?:en|de|por)\s+/, ''));
  const conRuta = PROVINCIAS.filter(p => p.rutas.includes(numero))
    .filter(p => !lugar || normalizar(p.titulo).startsWith(lugar) || normalizar(p.nombre).startsWith(lugar))
    .sort((a, b) => Number(b.nombre === 'Chaco') - Number(a.nombre === 'Chaco'));
  return conRuta.slice(0, 4).map(p => ({
    id: `ruta:${numero}|${p.nombre}`,
    tipo: 'accion' as const,
    titulo: `Ver la RN${numero} en ${p.titulo}`,
    detalle: 'Km, población a 10 y 20 km y puentes',
  }));
}

// Todas las palabras escritas tienen que aparecer. Pesa más que coincidan al comienzo de una palabra
// ("rio" → Cursos de agua por el sinónimo "rios", no Edificios ferroviarios) y, sobre todo, del título.
export function buscar(texto: string): { acciones: Sugerencia[]; capas: Sugerencia[] } {
  const palabras = normalizar(texto).split(/\s+/).filter(Boolean);
  const alComienzo = (lugar: string, palabra: string) => lugar.split(/[\s,.-]+/).some(w => w.startsWith(palabra));
  const puntuar = (s: Sugerencia) => {
    const titulo = normalizar(s.titulo);
    const resto = `${normalizar(s.detalle)} ${normalizar(s.terminos ?? '')}`;
    // En singular también: "autopistas" encuentra el tipo "Autopista…", "nieves" el de "Nieve…".
    const alInicio = (lugar: string, p: string) => new RegExp(`(^|[\\s,.(-])${p}`).test(lugar);
    const esta = (lugar: string, p: string) => lugar.includes(p) || (p.length > 4 && (alInicio(lugar, p.replace(/es$/, '')) || alInicio(lugar, p.replace(/s$/, ''))));
    if (!palabras.every(p => esta(titulo, p) || esta(resto, p))) return 0;
    return palabras.reduce((total, p) => total
      + (alComienzo(titulo, p) ? 6 : alComienzo(resto, p) ? 4 : 1), titulo.startsWith(palabras[0]) ? 2 : 0);
  };
  const ordenar = (lista: Sugerencia[], maximo: number) => lista
    .map(s => [s, puntuar(s)] as const).filter(([, p]) => p > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, maximo).map(([s]) => s);
  const rutas = rutasSugeridas(texto);
  return { acciones: [...rutas, ...ordenar([...ACCIONES, ...HERRAMIENTAS_SUGERIDAS], 4 - Math.min(rutas.length, 2))], capas: ordenar(CAPAS_SUGERIDAS, 5) };
}

// --- Historial (en el navegador; si no hay almacenamiento, vale solo para esta sesión) ---

const CLAVE = 'visor-historial';
let enMemoria: Sugerencia[] = [];

export function leerHistorial(): Sugerencia[] {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
  } catch {
    return enMemoria;
  }
}

export function guardarEnHistorial(sugerencia: Sugerencia) {
  const lista = [sugerencia, ...leerHistorial().filter(s => s.id !== sugerencia.id)].slice(0, 5);
  enMemoria = lista;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    // Ventana privada: queda en memoria.
  }
}

export function borrarHistorial() {
  enMemoria = [];
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    // Nada que borrar.
  }
}

// --- Modo simple: las mismas sugerencias, con palabras de todos los días ---

const ACCIONES_SIMPLES: Record<string, [titulo: string, detalle: string]> = {
  'accion:rn11': ['Ver la ruta 11', 'Qué tan larga es y cuánta gente vive cerca'],
  'accion:chaco': ['Ver todo el Chaco', 'Muestra la provincia entera'],
  'accion:apagar': ['Borrar todo del mapa', 'Deja el mapa vacío'],
  'accion:restablecer': ['Volver al mapa del principio', 'Lo que se veía al abrir'],
  'accion:tema': ['Cambiar a día o noche', 'Colores claros u oscuros'],
};
export const SECCIONES_SIMPLES: Record<string, string> = { Capas: 'Cosas para ver', Acciones: 'Atajos', 'Rutas nacionales': 'Rutas', Sugerencias: 'Para empezar' };

export function paraModoSimple(s: Sugerencia): Sugerencia {
  const [tipo, valor] = [s.id.slice(0, s.id.indexOf(':')), s.id.slice(s.id.indexOf(':') + 1)];
  if (ACCIONES_SIMPLES[s.id]) return { ...s, titulo: ACCIONES_SIMPLES[s.id][0], detalle: ACCIONES_SIMPLES[s.id][1] };
  if (tipo === 'herramienta') {
    const h = HERRAMIENTAS_SIMPLES[valor as Modo];
    return { ...s, titulo: h.titulo, detalle: h.pista };
  }
  if (tipo === 'capa') {
    const capa = capaSimple(valor);
    const tematica = TEMATICAS.find(t => t.capas.some(c => c.nombre === valor));
    return { ...s, titulo: capa?.titulo ?? s.titulo, detalle: tematica ? `${tematica.titulo} · ${capa?.frase ?? ''}` : s.detalle };
  }
  if (tipo === 'ruta') {
    const [numero, provincia] = valor.split('|');
    return { ...s, titulo: `Ver la ruta ${numero} en ${tituloProvincia(provincia)}`, detalle: 'Qué tan larga es, cuánta gente vive cerca y sus puentes' };
  }
  if (tipo === 'pregunta') {
    const intencion = s.interpretacion?.intencion;
    return {
      ...s,
      titulo: sinSiglas(s.titulo),
      detalle: intencion === 'tablero' ? 'Qué tan larga es y cuánta gente vive cerca' : intencion === 'poblacion' ? 'Contamos cuánta gente vive' : 'Te lo mostramos en el mapa',
    };
  }
  return { ...s, titulo: sinSiglas(s.titulo), detalle: sinSiglas(s.detalle) };
}
