import { CAPAS, tituloDeCapa, type Geometria } from './config';
import { SINONIMOS, normalizar } from './comandos';
import { aprendidos } from './aprendizaje';
import { tituloProvincia } from './provincias';
import { TIPOS } from './tipos';

// Intérprete de preguntas en castellano, sin servicios externos. Reconoce una intención (listar,
// contar, población, tablero de la RN11), una capa, una relación espacial y un lugar:
//   "localidades a menos de 10 km de la RN11"  "cuántas escuelas hay en Resistencia"
//   "puentes sobre la ruta 11"  "población entre 10 y 20 km de la RN11"  "hospitales en Corrientes"
// Si no entiende, lo dice: arma frases parecidas con el árbol de posibilidades (sugerencias) y lo
// que se elige queda aprendido para todo el equipo (aprendizaje.ts).

export type Intencion = 'listar' | 'contar' | 'poblacion' | 'tablero';
// La localidad lleva también cómo se escribió (con tildes y mayúsculas) para el título.
export type Lugar = { tipo: 'rn11' } | { tipo: 'provincia'; nombre: string } | { tipo: 'localidad'; nombre: string; rotulo?: string };
export interface Relacion { tipo: 'cerca' | 'dentro'; desde: number; hasta: number }

export interface Interpretacion {
  intencion: Intencion;
  capa: string;
  // Un tipo dentro de la capa (campo "tipo"): "cerros" son las alturas topográficas de tipo Cerro.
  tipo?: string | string[];
  // El campo del tipo, si no es "tipo" (las obras de la RN11 usan tipo_obra).
  campo?: string;
  // Cómo se nombró lo buscado ("Iglesias", "Pajonales"), para el título en vez del nombre técnico de la capa.
  nombre?: string;
  relacion: Relacion;
  lugar: Lugar;
}

export const PROVINCIAS = [
  'Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Ciudad de Buenos Aires', 'Cordoba', 'Corrientes', 'Entre Rios', 'Formosa',
  'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquen', 'Rio Negro', 'Salta', 'San Juan', 'San Luis', 'Santa Cruz',
  'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucuman',
];

// Palabras que no dicen nada de la consulta. Lo que sobra después de reconocer todo y no está acá
// son palabras nuevas: se pueden aprender como sinónimos.
const VACIAS = new Set(('el la los las un una unos unas de del al a en y o que hay cuales cual cuantos cuantas cuanta cuanto '
  + 'son es esta estan me mostrame mostra ver busca buscar quiero saber todos todas sobre cerca entre menos mas km kilometros '
  + 'metros m hasta dentro ruta nacional rn11 rn 11 tiene tienen vive viven por con para se lo le').split(' '));

// Conectores que no cuentan dentro del nombre de una capa ("curvas de nivel"). "no" sí cuenta:
// separa "Suelo consolidado" de "Suelo no consolidado".
const CONECTORES = new Set(['de', 'del', 'y', 'e', 'la', 'las', 'el', 'los', 'a', 'en']);

const singular = (palabra: string) => palabra.replace(/(es|s)$/, '');

// La misma palabra en singular o plural: "colgante/colgantes", "volcan/volcanes", "nieve/nieves".
const igual = (a: string, b: string) => a === b || `${a}s` === b || `${b}s` === a || `${a}es` === b || `${b}es` === a;

// Distancia de edición (para errores de tipeo: "hospitles" → hospital).
function distanciaEdicion(a: string, b: string) {
  const fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previo = fila[0];
    fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const actual = fila[j];
      fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = actual;
    }
  }
  return fila[b.length];
}
const parecida = (a: string, b: string) => a.length > 3 && b.length > 3
  && (igual(a, b) || b.startsWith(singular(a)) || distanciaEdicion(singular(a), singular(b)) <= (a.length > 6 ? 2 : 1));

// Términos por capa: palabras del título, del nombre técnico y sinónimos (de fábrica y aprendidos).
function terminosDeCapas(): [string, string[]][] {
  const aprendidosPorCapa = new Map<string, string[]>();
  for (const s of aprendidos('sinonimo')) aprendidosPorCapa.set(s.valor, [...(aprendidosPorCapa.get(s.valor) ?? []), s.clave]);
  return CAPAS.map(c => [c.nombre, [
    normalizar(c.titulo),
    ...normalizar(SINONIMOS[c.nombre] ?? '').split(' ').filter(Boolean),
    ...(aprendidosPorCapa.get(c.nombre) ?? []),
  ]]);
}

// La capa nombrada en el texto: la coincidencia más larga gana ("cursos de agua" antes que "agua").
function reconocerCapa(texto: string): { capa: string; termino: string } | undefined {
  const palabras = texto.split(' ').filter(Boolean);
  let mejor: { capa: string; termino: string } | undefined;
  for (const [capa, terminos] of terminosDeCapas()) {
    for (const termino of terminos) {
      // "Curvas de nivel", "Marcas y señales": los conectores no cuentan. "no" sí: separa "Suelo no consolidado".
      const partes = termino.split(' ').filter(p => !CONECTORES.has(p));
      if (!partes.length) continue;
      const esta = partes.every(p => palabras.some(w => igual(w, p)));
      if (esta && (!mejor || termino.length > mejor.termino.length)) mejor = { capa, termino };
    }
  }
  return mejor;
}

// Tipos dentro de una capa (campo "tipo", o el que se indique) con las palabras de todos los días que
// los nombran: "cerros" son las alturas topográficas de tipo Cerro; "fábricas", las actividades
// económicas de tipo Fábrica. Palabras en singular y sin tildes. Lo que no está acá igual se reconoce
// por las palabras de los tipos que traen las capas (tipos.ts): "pajonal", "glaciar", "pedregal".
type Subtipo = { palabras: string[]; valores: string[]; titulo: string; campo?: string };
const SUBTIPOS: Record<string, Subtipo[]> = {
  puntos_de_alturas_topograficas: [
    { palabras: ['cerro', 'sierra', 'cumbre'], valores: ['Cerro'], titulo: 'Cerros' },
    { palabras: ['volcan'], valores: ['Volcán'], titulo: 'Volcanes' },
    { palabras: ['pico'], valores: ['Pico'], titulo: 'Picos' },
    { palabras: ['loma'], valores: ['Loma'], titulo: 'Lomas' },
    { palabras: ['colina'], valores: ['Colina'], titulo: 'Colinas' },
    { palabras: ['morro'], valores: ['Morro'], titulo: 'Morros' },
    { palabras: ['mogote'], valores: ['Mogote'], titulo: 'Mogotes' },
    { palabras: ['meseta'], valores: ['Meseta'], titulo: 'Mesetas' },
    { palabras: ['medano', 'duna'], valores: ['Medano, Duna'], titulo: 'Médanos y dunas' },
    { palabras: ['paso', 'portezuelo', 'boquete', 'portillo'], valores: ['Paso, Boquete, Portillo, Portezuelo'], titulo: 'Pasos de montaña' },
    { palabras: ['desmonte'], valores: ['Zona Desmontada (Abra)'], titulo: 'Zonas desmontadas' },
  ],
  actividades_economicas: [
    { palabras: ['fabrica', 'industria'], valores: ['Fábrica'], titulo: 'Fábricas' },
    { palabras: ['pozo', 'petroleo', 'petrolero', 'petrolera'], valores: ['Pozo de Petroleo o Gas'], titulo: 'Pozos de petróleo o gas' },
    { palabras: ['tanque', 'combustible'], valores: ['Tanque para Combustible'], titulo: 'Tanques de combustible' },
    { palabras: ['mina', 'cantera'], valores: ['Mina, Cantera'], titulo: 'Minas y canteras' },
    { palabras: ['aserradero'], valores: ['Aserradero'], titulo: 'Aserraderos' },
    { palabras: ['ladrillera', 'ladrilleria', 'horno'], valores: ['Horno de Ladrillo'], titulo: 'Hornos de ladrillo' },
  ],
  actividades_agropecuarias: [
    { palabras: ['gallinero', 'avicola', 'granja', 'galpon'], valores: ['Galpón, Criadero de Aves'], titulo: 'Granjas avícolas' },
    { palabras: ['criadero'], valores: ['Criadero', 'Galpón, Criadero de Aves'], titulo: 'Criaderos' },
  ],
  complejo_de_energia_ene: [
    { palabras: ['usina', 'central'], valores: ['Central Termoélectrica', 'Central Hidroeléctrica', 'Central Atómica o Nuclear'], titulo: 'Centrales eléctricas' },
    { palabras: ['termoelectrica'], valores: ['Central Termoélectrica'], titulo: 'Centrales termoeléctricas' },
    { palabras: ['hidroelectrica', 'represa'], valores: ['Central Hidroeléctrica'], titulo: 'Centrales hidroeléctricas' },
    { palabras: ['nuclear', 'atomica'], valores: ['Central Atómica o Nuclear'], titulo: 'Centrales nucleares' },
  ],
  lineas_de_conduccion_ene: [
    { palabras: ['gasoducto'], valores: ['Gasoducto a Nivel'], titulo: 'Gasoductos' },
    { palabras: ['oleoducto', 'poliducto'], valores: ['Oleoducto a Nivel, Poliducto a Nivel'], titulo: 'Oleoductos' },
  ],
  curso_de_agua_hid: [
    { palabras: ['canal'], valores: ['Canal'], titulo: 'Canales' },
    { palabras: ['acequia', 'zanja'], valores: ['Acequia o Zanja'], titulo: 'Acequias y zanjas' },
    { palabras: ['zanjon'], valores: ['Zanjón'], titulo: 'Zanjones' },
    { palabras: ['canada'], valores: ['Corriente de Agua Intermitente'], titulo: 'Cañadas' },
  ],
  espejo_de_agua_hid: [
    { palabras: ['laguna', 'lago'], valores: ['Lago o Laguna Intermitente', 'Lago o Laguna Perenne'], titulo: 'Lagos y lagunas' },
    { palabras: ['banado', 'pantano'], valores: ['Bañado Intermitente', 'Bañado Perenne'], titulo: 'Bañados' },
    { palabras: ['estero'], valores: ['Estero'], titulo: 'Esteros' },
  ],
  infraestructura_hidro: [
    { palabras: ['dique', 'presa', 'tajamar'], valores: ['Represa, Dique, Tajamar, Embalse Rural'], titulo: 'Diques y represas' },
  ],
  edificios_ferroviarios: [
    { palabras: ['estacion'], valores: ['Estación de Ferrocarril'], titulo: 'Estaciones de tren' },
    { palabras: ['apeadero', 'parada'], valores: ['Apeadero, Parada, Embarcadero'], titulo: 'Apeaderos y paradas' },
  ],
  infraestructura_aeroportuaria_punto: [
    { palabras: ['aeropuerto'], valores: ['Aeropuerto Internacional o Nacional, Aeródromo Internacional'], titulo: 'Aeropuertos' },
    { palabras: ['aerodromo'], valores: ['Aeródromo', 'Aeródromo Nacional'], titulo: 'Aeródromos' },
    { palabras: ['helipuerto'], valores: ['Helipuerto'], titulo: 'Helipuertos' },
  ],
  red_vial: [
    { palabras: ['autopista'], valores: ['Autopista con Camino Pavimentado Dual con Separador'], titulo: 'Autopistas' },
    { palabras: ['pavimentado', 'pavimentada', 'asfaltado', 'asfaltada', 'asfalto'], valores: ['Camino Pavimentado', 'Autopista con Camino Pavimentado Dual con Separador'], titulo: 'Caminos pavimentados' },
    { palabras: ['ripio', 'consolidado'], valores: ['Camino Consolidado, Camino sin Pavimentar de Transitavilidad Permanente'], titulo: 'Caminos de ripio' },
    { palabras: ['tierra', 'rural', 'vecinal'], valores: ['Camino de Tierra, Camino sin Pavimentar de Transitavilidad Temporaria'], titulo: 'Caminos de tierra' },
  ],
  vias_secundarias: [
    { palabras: ['sendero', 'senda'], valores: ['Senda, Camino de Herradura'], titulo: 'Senderos' },
  ],
  puente_red_vial_puntos: [
    { palabras: ['tunel'], valores: ['Túnel'], titulo: 'Túneles' },
    { palabras: ['viaducto'], valores: ['Viaducto'], titulo: 'Viaductos' },
    { palabras: ['colgante'], valores: ['Colgante'], titulo: 'Puentes colgantes' },
  ],
  salvado_de_obstaculo: [
    { palabras: ['vado'], valores: ['Vado'], titulo: 'Vados' },
    { palabras: ['balsa'], valores: ['Balsa a Motor'], titulo: 'Balsas' },
    { palabras: ['baden'], valores: ['Badén'], titulo: 'Badenes' },
  ],
  senalizaciones: [
    { palabras: ['faro'], valores: ['Faro Fijo'], titulo: 'Faros' },
    { palabras: ['boya'], valores: ['Boya'], titulo: 'Boyas' },
    { palabras: ['baliza'], valores: ['Baliza'], titulo: 'Balizas' },
  ],
  marcas_y_senales: [
    { palabras: ['hito', 'mojon'], valores: ['Hito, Mojón'], titulo: 'Hitos y mojones' },
    { palabras: ['trigonometrico', 'trigonometrica'], valores: ['Marca Trigonométrica'], titulo: 'Puntos trigonométricos' },
  ],
  edificio_de_seguridad_ips: [
    { palabras: ['policia', 'policial'], valores: ['Comisaría o Subcomisaria', 'Destacamento o Puesto Policial'], titulo: 'Policía' },
    { palabras: ['comisaria', 'subcomisaria'], valores: ['Comisaría o Subcomisaria'], titulo: 'Comisarías' },
    { palabras: ['gendarmeria', 'gendarme'], valores: ['Gendarmería Nacional, Agrupación, Destacamento, Escuadrón, Sección, Grupo o Puesto'], titulo: 'Gendarmería' },
    { palabras: ['prefectura'], valores: ['Prefectura Naval, Subprefectura, Destacamento o Puesto'], titulo: 'Prefectura' },
    { palabras: ['guardaparque'], valores: ['Guarda Parque'], titulo: 'Guardaparques' },
  ],
  edificio_publico_ips: [
    { palabras: ['aduana'], valores: ['Aduana, resguardo, Puesto Aduanero'], titulo: 'Aduanas' },
    { palabras: ['vialidad'], valores: ['Campamento de Vialidad'], titulo: 'Campamentos de Vialidad' },
  ],
  edif_depor_y_esparcimiento: [
    { palabras: ['estadio', 'autodromo', 'hipodromo', 'velodromo'], valores: ['Autódromo, Hipódromo, Velódromo, Estadio'], titulo: 'Estadios y autódromos' },
    { palabras: ['club'], valores: ['Club'], titulo: 'Clubes' },
    { palabras: ['balneario'], valores: ['Balneario'], titulo: 'Balnearios' },
    { palabras: ['camping'], valores: ['Camping'], titulo: 'Campings' },
    { palabras: ['tiro'], valores: ['Polígono de Tiro'], titulo: 'Polígonos de tiro' },
  ],
  edif_construcciones_turisticas: [
    { palabras: ['ruina'], valores: ['Ruinas'], titulo: 'Ruinas' },
    { palabras: ['esqui'], valores: ['Pista de Esquí'], titulo: 'Pistas de esquí' },
  ],
  otras_edificaciones: [
    { palabras: ['cementerio'], valores: ['Cementerio'], titulo: 'Cementerios' },
    { palabras: ['fortin'], valores: ['Ex Fortín'], titulo: 'Fortines' },
    { palabras: ['cabana'], valores: ['Cabaña'], titulo: 'Cabañas' },
    { palabras: ['refugio'], valores: ['Refugio'], titulo: 'Refugios' },
    { palabras: ['tapera', 'rancho', 'adobe'], valores: ['Edificio de Adobe (Tapera)'], titulo: 'Taperas' },
    { palabras: ['edificio', 'casa'], valores: ['Edificio'], titulo: 'Edificios' },
  ],
  obra_de_comunicacion: [
    { palabras: ['correo'], valores: ['Oficina Postal'], titulo: 'Correos' },
    { palabras: ['antena', 'torre', 'repetidora'], valores: ['Estación Radio Telefónica, Microondas', 'Torre Radiotransreceptora', 'Antena de Microondas', 'Antena Receptora de TV'], titulo: 'Antenas y torres' },
    { palabras: ['telefono'], valores: ['Oficina Telefónica'], titulo: 'Oficinas telefónicas' },
  ],
  veg_arborea: [
    { palabras: ['bosque', 'selva', 'monte', 'nativo', 'quebrachal', 'algarrobal'], valores: ['Bosque, Selva, Foresta o Parque Natural Bajo'], titulo: 'Bosques nativos' },
    { palabras: ['palmar'], valores: ['Palmar'], titulo: 'Palmares' },
    { palabras: ['forestacion', 'eucalipto'], valores: ['Bosque Artificial'], titulo: 'Forestaciones' },
    { palabras: ['pino', 'pinar', 'conifera'], valores: ['Coniferas'], titulo: 'Pinares' },
  ],
  veg_suelo_desnudo: [
    { palabras: ['incendio', 'quemado'], valores: ['Bosque Quemado'], titulo: 'Bosques quemados' },
  ],
  sue_consolidado: [
    { palabras: ['roca', 'rocoso', 'roquedal'], valores: ['Afloramiento Rocoso', 'Maciszo Rocoso, Cumbre rocosa, Roca o Bloque Errático importante'], titulo: 'Rocas' },
  ],
  sue_congelado: [
    { palabras: ['nieve', 'hielo', 'glaciar', 'nevado'], valores: ['Nieve o hielo permanente, ventisquero, glaciar penitente'], titulo: 'Glaciares y nieve' },
  ],
  veg_hidrofila: [
    { palabras: ['junco', 'totora', 'cortadera', 'pastizal', 'camalote', 'paja'], valores: ['Pajonal, Malezal, Cardal, Cortaderal, Españal, Jarillal, Quiscal, Juncal, Totoral'], titulo: 'Pajonales' },
  ],
  veg_cultivos: [
    { palabras: ['chacra', 'sembrado'], valores: ['Terreno para Cultivo'], titulo: 'Campos sembrados' },
  ],
  obras_rn11: [
    { palabras: ['bacheo', 'bache'], valores: ['bacheo'], titulo: 'Obras de bacheo', campo: 'tipo_obra' },
    { palabras: ['repavimentacion'], valores: ['repavimentacion'], titulo: 'Obras de repavimentación', campo: 'tipo_obra' },
    { palabras: ['senalizacion'], valores: ['senalizacion'], titulo: 'Obras de señalización', campo: 'tipo_obra' },
    { palabras: ['banquina'], valores: ['banquina'], titulo: 'Obras de banquina', campo: 'tipo_obra' },
    { palabras: ['drenaje'], valores: ['drenaje'], titulo: 'Obras de drenaje', campo: 'tipo_obra' },
  ],
};

// Lo que la gente busca y no está en ninguna capa: se responde "No encontramos" en vez de traer algo
// parecido ("red eléctrica" no son las centrales; "bomberos" no son la policía).
const NO_EXISTE = /\b(red(es)? electricas?|lineas? electricas?|tendido electrico|alta tension|cables?|electricidad|bomberos?|universidad(es)?|facultad(es)?|estacion(es)? de servicio|gasolineras?|nafta|surtidor(es)?|bancos?(?! de conchilla)|comercios?|supermercados?|plazas?|municipios?|municipalidad(es)?|estancias?|tambos?|peajes?|alcantarillas?|paso a nivel|hotel(es)?|farmacias?|canchas?|pozos? de agua|desiertos?|salinas?|salar(es)?|cascadas?|cataratas?|manantial(es)?|vertientes?)\b/;

// Localidades y ejidos quedan afuera de los tipos automáticos: sus tipos ("villa", "colonia", "ciudad")
// son también nombres de lugares y cambiarían las preguntas de la parte B.
const SIN_TIPOS_AUTOMATICOS = new Set(['localidades', 'ejido', 'limite_politico_administrativo_lim', 'curvas_de_nivel', 'puntos_del_terreno', 'red_ferroviaria']);
const PALABRAS_DE_RELLENO = new Set(('para toda clase mayor menor valor otro otros nacional similares importante grupo seccion '
  + 'puesto sobre bajo alto nivel fijo banco').split(' '));
const palabrasDe = (texto: string) => normalizar(texto).split(/[^a-z]+/).filter(p => p.length > 3 && !VACIAS.has(p) && !PALABRAS_DE_RELLENO.has(p));

// El tipo que mejor coincide con lo escrito: cuenta cuántas palabras escritas están en cada tipo (de
// tipos.ts y de los de arriba, que ganan los empates). Las palabras que nombran la capa entera ("puente"
// en Puentes) valen la mitad, así "puentes" solo trae todos los puentes y "puentes colgantes", los
// colgantes. Con una capa nombrada, se busca solo dentro de ella. Si empatan tipos de capas distintas,
// no se adivina.
function reconocerSubtipo(texto: string, nombrada?: { capa: string; termino: string }): { capa: string; tipo: string[]; campo?: string; palabras: string[]; curado: boolean } | undefined {
  const escritas = texto.split(' ').filter(p => p.length > 2 && !VACIAS.has(p));
  if (!escritas.length) return undefined;
  const terminos = new Map(terminosDeCapas().map(([capa, t]) => [capa, t.flatMap(x => x.split(' '))]));
  const candidatos: { capa: string; valores: string[]; campo?: string; puntos: number; palabras: string[]; curado?: boolean }[] = [];
  for (const [capa, subtipos] of Object.entries(SUBTIPOS)) {
    for (const s of subtipos) {
      const palabras = escritas.filter(w => s.palabras.some(k => igual(w, k)));
      if (palabras.length) candidatos.push({ capa, valores: s.valores, campo: s.campo, puntos: palabras.length + 0.25, palabras, curado: true });
    }
  }
  for (const [capa, tipos] of Object.entries(TIPOS)) {
    if (SIN_TIPOS_AUTOMATICOS.has(capa)) continue;
    for (const tipo of tipos) {
      const delTipo = palabrasDe(tipo);
      const palabras = escritas.filter(w => delTipo.some(t => igual(w, t)));
      const puntos = palabras.reduce((total, w) => total + ((terminos.get(capa) ?? []).some(t => igual(w, t)) ? 0.5 : 1), 0);
      if (puntos >= 1) candidatos.push({ capa, valores: [tipo], puntos, palabras });
    }
  }
  // Con una capa nombrada, dentro de ella; si ahí no hay, solo los de la lista de arriba ("estaciones de
  // tren": "tren" nombra el ferrocarril, pero "estación" es de Edificios ferroviarios). Así "caminos
  // rurales" no termina en "Embalse Rural".
  // Si se la nombró por su título ("suelo consolidado", "edificios de salud"), nunca se sale de ella.
  const capaNombrada = nombrada?.capa;
  const porTitulo = nombrada && normalizar(tituloDeCapa(nombrada.capa)) === nombrada.termino;
  const enLaNombrada = candidatos.filter(c => c.capa === capaNombrada);
  const posibles = !capaNombrada ? candidatos : enLaNombrada.length || porTitulo ? enLaNombrada : candidatos.filter(c => c.curado);
  if (!posibles.length) return undefined;
  const mejor = Math.max(...posibles.map(c => c.puntos));
  const ganadores = posibles.filter(c => c.puntos === mejor);
  if (new Set(ganadores.map(c => c.capa)).size > 1) return undefined;
  const capa = ganadores[0].capa;
  const valores = [...new Set(ganadores.flatMap(c => c.valores))];
  const campo = ganadores[0].campo;
  // Si abarca todos los tipos de la capa ("pajonales" en Hidrófila, que tiene uno solo), es la capa entera.
  const todos = !campo && TIPOS[capa] && valores.length >= TIPOS[capa].length;
  return { capa, tipo: todos ? [] : valores, campo, palabras: [...new Set(ganadores.flatMap(c => c.palabras))], curado: ganadores.some(c => c.curado) };
}

export const valoresDeTipo = (tipo?: string | string[]) => (tipo === undefined ? [] : [tipo].flat());
const tituloDeTipo = (capa: string, tipo: string | string[]) => {
  const valores = valoresDeTipo(tipo);
  const curado = SUBTIPOS[capa]?.find(t => t.valores.join('|') === valores.join('|'))?.titulo;
  if (curado) return curado;
  if (valores.length === 1 && valores[0].length <= 34) return valores[0];
  const comunes = valores.map(v => normalizar(v.split(/[,(]/)[0]).split(' '))
    .reduce((a, b) => a.filter((p, i) => b[i] === p));
  while (comunes.length && CONECTORES.has(comunes[comunes.length - 1])) comunes.pop();
  return comunes.length ? `${tituloDeCapa(capa)} (${comunes.join(' ')})` : tituloDeCapa(capa);
};

const numero = (texto: string) => Number(texto.replace(',', '.'));
const aMetros = (valor: number, unidad?: string) => (unidad && /^m(etros?)?$/.test(unidad) ? valor : valor * 1000);

// La relación espacial. Lo que la marca ("cerca de", "a 5 km de") se reemplaza por " en ", que es lo
// que después indica dónde empieza el lugar.
function reconocerRelacion(texto: string): { relacion?: Relacion; resto: string } {
  let m = texto.match(/entre (\d+(?:[.,]\d+)?) y (\d+(?:[.,]\d+)?) ?(?:(km|kilometros|m|metros)\b)?(?: (?:de|del))?/);
  if (m) return { relacion: { tipo: 'cerca', desde: aMetros(numero(m[1]), m[3]), hasta: aMetros(numero(m[2]), m[3]) }, resto: texto.replace(m[0], ' en ') };
  m = texto.match(/(?:a menos de|hasta|dentro de|a|de) (\d+(?:[.,]\d+)?) ?(km|kilometros|m|metros)\b(?: (?:de|del))?/);
  if (m) return { relacion: { tipo: 'cerca', desde: 0, hasta: aMetros(numero(m[1]), m[2]) }, resto: texto.replace(m[0], ' en ') };
  m = texto.match(/\b(sobre|que cruzan|que cruza|cruzan)\b/);
  if (m) return { relacion: { tipo: 'cerca', desde: 0, hasta: 100 }, resto: texto.replace(m[0], ' en ') };
  m = texto.match(/\bcerca(?: (?:de|del))?\b/);
  if (m) return { relacion: { tipo: 'cerca', desde: 0, hasta: 5000 }, resto: texto.replace(m[0], ' en ') };
  return { resto: texto };
}

// El lugar es lo que sigue al último "en" (o a "cerca de", "a 5 km de"): "estaciones de tren en
// charata", "lagunas cerca de pampa del indio". Un "de" solo no marca lugar: "curvas de nivel",
// "pozo del toro" o "9 de julio" no son preguntas sobre un lugar. "Cerca de Corrientes" es la ciudad;
// "en Corrientes", la provincia.
function reconocerLugar(texto: string, cerca = false): { lugar?: Lugar; resto: string } {
  const rn11 = texto.match(/\b(rn ?11|ruta (?:nacional )?(?:n(?:ro|°|umero)? ?)?11|la 11)\b/);
  if (rn11) return { lugar: { tipo: 'rn11' }, resto: texto.replace(rn11[0], ' ').replace(/\ben\s*$/, ' ') };
  const m = texto.match(/(?:^|\s)en\s+((?:(?!\sen\s).)+)$/);
  if (m) {
    const nombre = m[1].trim().replace(/^(el|la|los|las)\s+(?=(?:el|la|los|las)\b)/, '');
    const provincia = PROVINCIAS.find(p => normalizar(p) === nombre || `la ${normalizar(p)}` === nombre);
    const resto = texto.slice(0, texto.length - m[0].length);
    if (provincia && !cerca) return { lugar: { tipo: 'provincia', nombre: provincia }, resto };
    if (nombre.length > 2) return { lugar: { tipo: 'localidad', nombre: provincia ? normalizar(provincia) : nombre }, resto };
  }
  // Sin "en": una provincia al final, después de un plural ("escuelas chaco", "hospitales corrientes").
  // Los nombres de lugares van en singular ("Paso Córdoba", "Puerto Santa Cruz", "Pozo de La Pampa") y
  // "Ciudad de Buenos Aires" es la provincia entera: ninguno es una pregunta.
  for (const provincia of [...PROVINCIAS].sort((a, b) => b.length - a.length)) {
    const nombre = normalizar(provincia);
    const m = texto.match(new RegExp(`(?:^|\\s)${nombre}$`));
    if (!m) continue;
    const resto = texto.slice(0, m.index).replace(/\s(?:de|del)\s*$/, ' ');
    if (/[a-z]s\s*$/.test(resto)) return { lugar: { tipo: 'provincia', nombre: provincia }, resto };
    return { resto: texto };
  }
  return { resto: texto };
}

const mismoLugar = (a: Lugar, b: Lugar) => a.tipo === b.tipo && ('nombre' in a ? a.nombre : '') === ('nombre' in b ? b.nombre : '');

// El tramo de la frase original que corresponde a un texto normalizado: "fortin lavalle" → "Fortín Lavalle".
function comoSeEscribio(entrada: string, normal: string): string | undefined {
  const variantes: Record<string, string> = { a: '[aáàä]', e: '[eéèë]', i: '[iíìï]', o: '[oóòö]', u: '[uúùü]', n: '[nñ]' };
  const patron = normal.split(' ').filter(Boolean)
    .map(p => [...p].map(c => variantes[c] ?? c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('')).join('[\\s,]+');
  return patron ? entrada.match(new RegExp(patron, 'i'))?.[0] : undefined;
}

// Qué se aprende al elegir una frase de "¿Quisiste decir?": solo la frase, y solo si tenía un lugar y
// la elegida lo respeta (y la capa, si se escribió). No se aprenden palabras sueltas como sinónimos:
// "la aguada" o "taco pozo" son lugares y terminaban enseñando "aguada" = cursos de agua.
export function queAprender(analisis: Analisis, texto: string, elegida: Interpretacion): { frase: string; desconocidas: string[] } | undefined {
  const { lugar, capa } = analisis.parcial;
  if (!lugar || !mismoLugar(lugar, elegida.lugar)) return undefined;
  if (capa && capa !== elegida.capa) return undefined;
  return { frase: normalizar(texto), desconocidas: [] };
}

export interface Analisis {
  interpretacion?: Interpretacion;
  // Lo que se reconoció aunque falten partes: alimenta las sugerencias.
  parcial: Partial<Interpretacion>;
  // Palabras que no se entendieron.
  desconocidas: string[];
  // Algo que se sabe que no está en ninguna capa ("red eléctrica", "bomberos").
  noExiste?: string;
}

export function interpretar(entrada: string): Analisis {
  const texto = normalizar(entrada).replace(/[¿?¡!;:]|,(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

  const { relacion, resto: sinRelacion } = reconocerRelacion(texto);
  const { lugar, resto } = reconocerLugar(sinRelacion, relacion?.tipo === 'cerca');
  if (lugar?.tipo === 'localidad') {
    const escrito = comoSeEscribio(entrada, lugar.nombre);
    if (escrito) lugar.rotulo = capitalizar(escrito);
  }

  // La intención sale de lo que no es el lugar: "escuelas en La Población" no pregunta por población.
  let intencion: Intencion = /\bcuant[oa]s\b/.test(resto) ? 'contar' : 'listar';
  if (/\b(poblacion|habitantes|gente|personas)\b/.test(resto)) intencion = 'poblacion';
  if (/\b(largo|longitud|cuantos km|cuantos kilometros|mide|tablero|analisis)\b/.test(texto) && /11/.test(texto)) intencion = 'tablero';

  // Una frase aprendida vale solo si tiene el mismo lugar que el escrito: "fábrica en San Luis" no puede
  // responderse con algo de la RN11 en Chaco aunque alguien lo haya elegido una vez.
  const aprendida = aprendidos('frase').find(a => a.clave === texto);
  if (aprendida && lugar) {
    try {
      const guardada = JSON.parse(aprendida.valor) as Interpretacion;
      if (mismoLugar(lugar, guardada.lugar)) return { interpretacion: guardada, parcial: {}, desconocidas: [] };
    } catch {
      // Valor dañado: se interpreta de nuevo.
    }
  }

  const falta = resto.match(NO_EXISTE)?.[0];
  if (falta && intencion !== 'tablero') return { parcial: { intencion, lugar, relacion }, desconocidas: [falta], noExiste: falta };

  const nombrada = reconocerCapa(resto);
  const subtipo = reconocerSubtipo(resto, nombrada);
  const capa = subtipo?.capa ?? nombrada?.capa ?? (intencion === 'poblacion' ? 'localidades' : undefined);
  const conocidas = [...(nombrada && nombrada.capa === capa ? nombrada.termino.split(' ') : []), ...(subtipo?.palabras ?? [])];
  const desconocidas = resto.split(' ').filter(p => p.length > 2 && !VACIAS.has(p) && !/^\d/.test(p) && !conocidas.some(c => igual(c, p)));

  const parcial: Partial<Interpretacion> = { intencion, capa, lugar, relacion };
  if (intencion === 'tablero') {
    return { interpretacion: { intencion, capa: 'red_vial', relacion: { tipo: 'cerca', desde: 0, hasta: 0 }, lugar: { tipo: 'rn11' } }, parcial, desconocidas };
  }
  if (!capa || !lugar) return { parcial, desconocidas };
  // "escuelas en Resistencia": dentro de una provincia, o a 5 km de una localidad o de la ruta (las obras, a
  // 2 km: es el límite con que se cargan).
  const cercaDeRuta = capa === 'obras_rn11' ? 2000 : 1000;
  const final: Relacion = relacion ?? (lugar.tipo === 'provincia' ? { tipo: 'dentro', desde: 0, hasta: 0 } : { tipo: 'cerca', desde: 0, hasta: lugar.tipo === 'rn11' ? cercaDeRuta : 5000 });
  const filtro = subtipo?.tipo.length ? { tipo: subtipo.tipo, ...(subtipo.campo ? { campo: subtipo.campo } : {}) } : {};
  // El título usa las palabras escritas ("Iglesias en Corrientes", "Pajonales en Chaco") salvo que se haya
  // nombrado la capa por su título o el tipo tenga un título propio ("Cerros", "Caminos de tierra").
  const porTitulo = nombrada && normalizar(tituloDeCapa(nombrada.capa)) === nombrada.termino && !subtipo?.tipo.length;
  const palabras = [...(nombrada && nombrada.capa === capa ? nombrada.termino.split(' ') : []), ...(subtipo?.palabras ?? [])];
  const enOrden = resto.split(' ').filter(p => palabras.some(c => igual(c, p)));
  const tramo = enOrden.length && !porTitulo && !(subtipo?.curado && subtipo.tipo.length) ? comoSeEscribio(entrada, resto.split(' ').filter(Boolean)
    .slice(resto.split(' ').filter(Boolean).indexOf(enOrden[0]), resto.split(' ').filter(Boolean).lastIndexOf(enOrden[enOrden.length - 1]) + 1).join(' ')) : undefined;
  const nombre = tramo && intencion !== 'poblacion' ? { nombre: tramo.charAt(0).toUpperCase() + tramo.slice(1).toLowerCase() } : {};
  return { interpretacion: { intencion, capa, ...filtro, ...nombre, relacion: final, lugar }, parcial, desconocidas };
}

// --- Cómo se lee una interpretación ---

const distancia = (metros: number) => (metros >= 1000 ? `${(metros / 1000).toLocaleString('es-AR')} km` : `${metros} m`);
const nombreLugar = (lugar: Lugar) => (lugar.tipo === 'rn11' ? 'la RN11 en Chaco' : lugar.tipo === 'provincia' ? tituloProvincia(lugar.nombre) : lugar.rotulo ?? capitalizar(lugar.nombre));
const capitalizar = (texto: string) => texto.replace(/(^|\s)\S/g, l => l.toUpperCase());

export function describir(i: Interpretacion): string {
  if (i.intencion === 'tablero') return 'Longitud, población y puentes de la RN11 en Chaco';
  const capa = i.nombre ?? (i.tipo ? tituloDeTipo(i.capa, i.tipo) : tituloDeCapa(i.capa));
  const sujeto = i.intencion === 'poblacion' ? 'Población' : i.intencion === 'contar' ? `Cantidad de ${capa.charAt(0).toLowerCase()}${capa.slice(1)}` : capa;
  if (i.relacion.tipo === 'dentro') return `${sujeto} en ${nombreLugar(i.lugar)}`;
  if (i.relacion.hasta <= 100) return `${sujeto} sobre ${nombreLugar(i.lugar)}`;
  if (i.relacion.desde > 0) return `${sujeto} entre ${distancia(i.relacion.desde)} y ${distancia(i.relacion.hasta)} de ${nombreLugar(i.lugar)}`;
  return `${sujeto} a menos de ${distancia(i.relacion.hasta)} de ${nombreLugar(i.lugar)}`;
}

export const claveDe = (i: Interpretacion) => normalizar(describir(i));

// --- Árbol de posibilidades: capas × relaciones × lugares, más las preguntas de la parte B ---

const CAPAS_FRECUENTES = ['localidades', 'puente_red_vial_puntos', 'edif_educacion', 'edificio_de_salud_ips', 'curso_de_agua_hid',
  'espejo_de_agua_hid', 'red_ferroviaria', 'obras_rn11', 'edificio_de_seguridad_ips', 'infraestructura_aeroportuaria_punto'];
const LUGARES: Lugar[] = [{ tipo: 'rn11' }, { tipo: 'provincia', nombre: 'Chaco' }, { tipo: 'localidad', nombre: 'resistencia' }, { tipo: 'provincia', nombre: 'Corrientes' }];

const PARTE_B: Interpretacion[] = [
  { intencion: 'tablero', capa: 'red_vial', relacion: { tipo: 'cerca', desde: 0, hasta: 0 }, lugar: { tipo: 'rn11' } },
  { intencion: 'poblacion', capa: 'localidades', relacion: { tipo: 'cerca', desde: 0, hasta: 10_000 }, lugar: { tipo: 'rn11' } },
  { intencion: 'poblacion', capa: 'localidades', relacion: { tipo: 'cerca', desde: 10_000, hasta: 20_000 }, lugar: { tipo: 'rn11' } },
  { intencion: 'listar', capa: 'puente_red_vial_puntos', relacion: { tipo: 'cerca', desde: 0, hasta: 100 }, lugar: { tipo: 'rn11' } },
];

// Con un lugar escrito que no está en la lista ("en San Luis"), el árbol lo suma para que las
// sugerencias hablen de ese lugar y no de Chaco.
export function arbol(extra?: Lugar): Interpretacion[] {
  const frases: Interpretacion[] = [...PARTE_B];
  const lugares = extra && !LUGARES.some(l => mismoLugar(l, extra)) ? [extra, ...LUGARES] : LUGARES;
  for (const capa of CAPAS_FRECUENTES) {
    for (const lugar of lugares) {
      if (lugar.tipo === 'provincia') frases.push({ intencion: 'listar', capa, relacion: { tipo: 'dentro', desde: 0, hasta: 0 }, lugar });
      else for (const hasta of lugar.tipo === 'rn11' ? [5000, 10_000, 20_000] : [5000, 20_000]) {
        frases.push({ intencion: 'listar', capa, relacion: { tipo: 'cerca', desde: 0, hasta }, lugar });
      }
    }
  }
  return frases;
}

// Las frases del árbol (y las ya consultadas) que más se parecen a lo escrito. Pesa más lo consultado.
export function sugerir(entrada: string, maximo = 4): Interpretacion[] {
  const palabras = normalizar(entrada).split(' ').filter(p => p.length > 1 && !VACIAS.has(p)).map(singular);
  const { interpretacion, parcial, desconocidas, noExiste } = interpretar(entrada);
  if (noExiste) return [];
  // "fábrica en San Luis": si hay palabras que no son ninguna capa, solo se proponen capas cuyo nombre se
  // parece a esas palabras (errores de tipeo: "escuels" → Educación); si ninguna se parece, nada, y el
  // buscador dice que no lo encontró en vez de proponer cosas de Chaco.
  const terminos = new Map(terminosDeCapas());
  const seParece = (i: Interpretacion) => {
    const nombres = [...normalizar(describir(i)).split(' '), ...(terminos.get(i.capa) ?? []).flatMap(t => t.split(' '))]
      .filter(t => t.length > 3).map(singular);
    return desconocidas.some(d => nombres.some(t => parecida(d, t)));
  };
  const adivinando = !parcial.capa && desconocidas.length > 0;
  const usos = new Map(aprendidos('consulta').map(c => [c.clave, c.usos]));
  const consultadas = aprendidos('consulta').flatMap(c => {
    try {
      return [JSON.parse(c.valor) as Interpretacion];
    } catch {
      return [];
    }
  });
  const candidatas = [...consultadas, ...arbol(parcial.lugar?.tipo === 'rn11' ? undefined : parcial.lugar)].filter((i, n, todas) => todas.findIndex(o => claveDe(o) === claveDe(i)) === n);
  return candidatas
    // Si no se entendió, lo que sí se escribió se respeta: con "en Córdoba" solo frases de Córdoba; con
    // "escuelas", solo de escuelas. Si se entendió, las otras preguntas son libres, como antes.
    .filter(i => interpretacion || (!parcial.lugar || mismoLugar(parcial.lugar, i.lugar)) && (!parcial.capa || parcial.capa === i.capa) && (!adivinando || seParece(i)))
    .map(i => {
      const texto = normalizar(describir(i)).split(' ').map(singular);
      let puntos = palabras.filter(p => texto.some(t => t.startsWith(p) || p.startsWith(t))).length * 3;
      if (parcial.capa && parcial.capa === i.capa) puntos += 5;
      if (parcial.lugar && mismoLugar(parcial.lugar, i.lugar)) puntos += 4;
      if (parcial.intencion && parcial.intencion !== 'listar' && parcial.intencion === i.intencion) puntos += 3;
      puntos += Math.min(usos.get(claveDe(i)) ?? 0, 10) * 0.5;
      return { i, puntos };
    })
    .filter(c => c.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, maximo)
    .map(c => c.i);
}

// Lo más consultado por el equipo, para el buscador vacío.
export function masConsultadas(maximo = 3): Interpretacion[] {
  return aprendidos('consulta')
    .sort((a, b) => b.usos - a.usos)
    .slice(0, maximo)
    .flatMap(c => {
      try {
        return [JSON.parse(c.valor) as Interpretacion];
      } catch {
        return [];
      }
    });
}

export const geometriaDeCapa = (capa: string): Geometria => CAPAS.find(c => c.nombre === capa)?.geometria ?? 'punto';
