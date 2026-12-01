import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Spinner } from '@heroui/react';
import { ArrowElbowDownLeft, Binoculars, MagnifyingGlass, X, ClockCounterClockwise, Sparkle, ChatCircleText } from '@phosphor-icons/react';
import GeoJSON from 'ol/format/GeoJSON';
import { buffer } from 'ol/extent';
import { URL_WFS, WORKSPACE } from '../config';
import { borrarHistorial, buscar, DESTACADAS, guardarEnHistorial, leerHistorial, normalizar, paraModoSimple, SECCIONES_SIMPLES, sugerenciaDeCapa, type Sugerencia } from '../comandos';
import { cargarAprendizaje } from '../aprendizaje';
import { claveDe, describir, interpretar, masConsultadas, queAprender, sugerir, type Interpretacion } from '../lenguaje';
import type { Modo } from '../herramientas';
import EscudoRuta from './EscudoRuta';
import { useInterfaz, hayDialogoModal, escribiendoEn } from '../interfaz';
import { CAPITALES, tituloProvincia } from '../provincias';

const esCapital = (nombre: string, provincia: string) =>
  CAPITALES.some(c => normalizar(c.nombre) === normalizar(nombre) && normalizar(tituloProvincia(c.provincia)) === normalizar(provincia));
import { ICONOS_ACCION, ICONOS_HERRAMIENTA, IconoCapa, IconoLugar } from './iconos';
import { GlowingEffect } from './ui/glowing-effect';

interface Seccion {
  titulo: string;
  items: Sugerencia[];
  borrable?: boolean;
  // En el buscador negro: las sugerencias para empezar como atajos grandes en una fila, no como lista.
  atajos?: boolean;
}

interface Props {
  capaPrendida: (nombre: string) => boolean;
  // Consultas predichas según lo que se ve en el mapa.
  enVista: Sugerencia[];
  onElegir: (sugerencia: Sugerencia) => void;
  // Escritorio del simple: negro, arriba al centro, con una luz blanca que recorre el borde mientras está
  // vacío y sin foco, como invitando a escribir (.buscador-negro en estilos.css).
  negro?: boolean;
}

// Buscador central: con el campo vacío ofrece el historial y sugerencias; al escribir, acciones,
// herramientas, capas y lugares (WFS sobre localidades, sin servicios externos).
export default function Buscador({ capaPrendida, enVista, onElegir, negro }: Props) {
  const simple = useInterfaz() === 'simple';
  // El texto guía se elige por el ancho real del campo (no por el de la pantalla): así nunca queda cortado.
  const [anchoCampo, setAnchoCampo] = useState(0);
  const [texto, setTexto] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const [lugares, setLugares] = useState<Sugerencia[]>([]);
  const [buscandoLugares, setBuscandoLugares] = useState(false);
  const [historial, setHistorial] = useState(leerHistorial);
  const entrada = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!entrada.current) return;
    const observador = new ResizeObserver(([medida]) => setAnchoCampo(medida.contentRect.width));
    observador.observe(entrada.current);
    return () => observador.disconnect();
  }, []);
  const contenedor = useRef<HTMLDivElement>(null);
  const idLista = useId();
  const [aprendido, setAprendido] = useState(0);

  // Lo aprendido por el equipo (frases, sinónimos y lo más consultado) se trae una vez.
  useEffect(() => {
    cargarAprendizaje().then(() => setAprendido(n => n + 1));
  }, []);

  // "/" o ⌘K desde cualquier parte del visor enfocan el buscador.
  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (hayDialogoModal()) return;
      const escribiendo = escribiendoEn(e.target);
      if ((e.key === '/' && !escribiendo) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        entrada.current?.focus();
      }
    };
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, []);

  // Cerrar al hacer clic afuera.
  useEffect(() => {
    if (!abierto) return;
    const afuera = (e: PointerEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('pointerdown', afuera);
    return () => document.removeEventListener('pointerdown', afuera);
  }, [abierto]);

  useEffect(() => {
    const consulta = texto.trim();
    if (consulta.length < 2) {
      setLugares([]);
      return;
    }
    const control = new AbortController();
    const espera = setTimeout(async () => {
      setBuscandoLugares(true);
      // Los más poblados primero: "Resistencia" de Chaco antes que el paraje homónimo de Salta.
      // Sin distinguir tildes: "villa ángela" encuentra "Villa Angela" y "saenz pena", "Sáenz Peña".
      const filtro = `nombre ILIKE '%${normalizar(consulta).replaceAll("'", "''").replace(/[aeioun]/g, '_')}%'`;
      const url = `${URL_WFS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=${WORKSPACE}:localidades`
        + `&outputFormat=application/json&srsName=EPSG:3857&count=6&sortBy=canthab+D`
        + `&propertyName=geom,nombre,provincia,departamen,canthab&CQL_FILTER=${encodeURIComponent(filtro)}`;
      try {
        const datos = await (await fetch(url, { signal: control.signal })).json();
        const features = new GeoJSON().readFeatures(datos, { dataProjection: 'EPSG:3857' });
        // Las capitales primero: "Rawson" es la capital del Chubut antes que la ciudad de San Juan.
        const lista = datos.features.map((f: { id: string; properties: Record<string, string | number> }, i: number) => {
          const habitantes = Number(f.properties.canthab) || 0;
          const lugar = [f.properties.departamen, f.properties.provincia].filter(Boolean).join(', ');
          const capital = esCapital(String(f.properties.nombre), String(f.properties.provincia ?? ''));
          const detalle = habitantes ? `${lugar} · ${habitantes.toLocaleString('es-AR')} hab.` : lugar;
          return {
            id: `lugar:${f.id}`,
            tipo: 'lugar',
            titulo: String(f.properties.nombre),
            detalle: capital ? `Capital de ${f.properties.provincia} · ${detalle}` : detalle,
            extension: buffer(features[i].getGeometry()!.getExtent(), 6000),
            capital,
          };
        });
        setLugares(lista.sort((a: { capital: boolean }, b: { capital: boolean }) => Number(b.capital) - Number(a.capital))
          .map(({ capital: _, ...sugerencia }: Sugerencia & { capital: boolean }) => sugerencia satisfies Sugerencia));
      } catch (error) {
        if ((error as Error).name !== 'AbortError') setLugares([]);
      } finally {
        if (!control.signal.aborted) setBuscandoLugares(false);
      }
    }, 180);
    return () => {
      clearTimeout(espera);
      control.abort();
    };
  }, [texto]);

  const seccionesBase: Seccion[] = useMemo(() => {
    if (texto.trim().length === 0) {
      const destacadas = DESTACADAS.filter(d => !historial.some(h => h.id === d.id));
      const populares = masConsultadas(3).map(i => pregunta(i)).filter(p => !historial.some(h => h.id === p.id));
      return [
        { titulo: 'En esta vista', items: enVista },
        { titulo: 'Recientes', items: historial, borrable: true },
        { titulo: 'Lo más consultado', items: populares },
        { titulo: 'Sugerencias', items: destacadas },
      ].filter(s => s.items.length);
    }
    const { acciones, capas: halladas } = buscar(texto);
    // La capa que entiende la pregunta va primero en Capas ("usinas" → Complejos de energía, "bacheo" →
    // Obras), aunque la palabra no esté en su nombre.
    const deLaPregunta = interpretar(texto).parcial.capa;
    const primera = deLaPregunta ? sugerenciaDeCapa(deLaPregunta) : undefined;
    const capas = primera ? [primera, ...halladas.filter(c => c.id !== primera.id)].slice(0, 5) : halladas;
    // Preguntas: si se entiende, primero cómo se entendió; si no, "¿Quisiste decir?" (y se aprende
    // de la elegida). Mientras se escribe, frases del árbol que completan lo escrito.
    const palabras = normalizar(texto).split(' ').filter(Boolean).length;
    const analisis = palabras >= 2 ? interpretar(texto) : undefined;
    const entendida = analisis?.interpretacion;
    const parecidas = palabras >= 2
      ? sugerir(texto, 4).filter(i => !entendida || claveDe(i) !== claveDe(entendida)).slice(0, entendida ? 2 : 4)
      : [];
    const aprender = (i: Interpretacion) => (!entendida && analisis ? queAprender(analisis, texto, i) : undefined);
    // "ruta 16": van primero los tableros de esa ruta y no se ofrece el de la RN11 (el intérprete
    // solo conoce la RN11 y lo proponía por parecido).
    const otraRuta = acciones.some(a => a.id.startsWith('ruta:') && !a.id.startsWith('ruta:11|'));
    // Con otra ruta escrita tampoco se proponen preguntas sobre la RN11 ("Cursos de agua… ruta 11" al buscar "ruta 16").
    const sinTablero = (i: Interpretacion) => !otraRuta || (i.intencion !== 'tablero' && i.lugar.tipo !== 'rn11');
    const preguntas = [
      { titulo: 'Tu pregunta', items: entendida && sinTablero(entendida) ? [pregunta(entendida)] : [] },
      { titulo: entendida ? 'Otras preguntas' : palabras >= 3 ? '¿Quisiste decir…?' : 'Preguntas', items: parecidas.filter(sinTablero).map(i => pregunta(i, aprender(i))) },
    ];
    const seccionAcciones = { titulo: otraRuta ? 'Rutas nacionales' : 'Acciones', items: acciones };
    // Si la pregunta no se entendió y lo escrito es un lugar ("pozo del toro", "9 de julio"), el lugar va
    // primero: Enter lo elige a él y no a una adivinanza.
    const seccionLugares = { titulo: 'Lugares', items: lugares };
    const lugarPrimero = !entendida && palabras >= 2 && lugares.length > 0;
    return [
      ...(lugarPrimero ? [seccionLugares] : []),
      ...(otraRuta ? [seccionAcciones, ...preguntas] : [...preguntas, seccionAcciones]),
      { titulo: 'Capas', items: capas },
      ...(lugarPrimero ? [] : [seccionLugares]),
    ].filter(s => s.items.length);
  }, [texto, lugares, historial, aprendido, enVista]);

  // En el modo simple, las mismas sugerencias con palabras de todos los días (sin GeoServer, capas ni RN11).
  // El buscador negro (escritorio del simple) muestra poco y grande: vacío, los atajos para empezar, hasta tres
  // recientes y dos de lo que hay en la vista (sin "Lo más consultado", que repetía); escribiendo, hasta
  // cuatro por grupo. Así entra sin desplazar en la notebook.
  const secciones = useMemo(() => {
    const lista = simple ? seccionesBase.map(sec => ({ ...sec, titulo: SECCIONES_SIMPLES[sec.titulo] ?? sec.titulo, items: sec.items.map(paraModoSimple) })) : seccionesBase;
    if (!negro) return lista;
    if (texto.trim()) return lista.map(sec => ({ ...sec, items: sec.items.slice(0, 4) }));
    const de = (titulo: string) => seccionesBase.findIndex(sec => sec.titulo === titulo);
    const tomar = (titulo: string, n: number, extra?: Partial<Seccion>) => {
      const i = de(titulo);
      return i < 0 ? [] : [{ ...lista[i], ...extra, items: lista[i].items.slice(0, n) }];
    };
    return [...tomar('Sugerencias', 4, { titulo: 'Para empezar', atajos: true }), ...tomar('Recientes', 3), ...tomar('En esta vista', 2)];
  }, [seccionesBase, simple, negro, texto]);
  const plano = secciones.flatMap(s => s.items);
  const movido = useRef(false);
  useEffect(() => {
    setActivo(0);
    movido.current = false;
  }, [texto]);

  function elegir(sugerencia: Sugerencia) {
    if (sugerencia.tipo !== 'pregunta' || sugerencia.interpretacion) guardarEnHistorial(sugerencia);
    setHistorial(leerHistorial());
    setTexto('');
    setAbierto(false);
    entrada.current?.blur();
    onElegir(sugerencia);
  }

  function alPresionar(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAbierto(true);
      movido.current = true;
      setActivo(i => (plano.length ? (i + 1) % plano.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      movido.current = true;
      setActivo(i => (plano.length ? (i - 1 + plano.length) % plano.length : 0));
    } else if (e.key === 'Enter' && plano[activo]) {
      e.preventDefault();
      // Enter sin haber elegido con las flechas no enseña nada: una adivinanza de "¿Quisiste decir?" se
      // aprende solo si alguien la eligió a propósito.
      elegir(movido.current ? plano[activo] : { ...plano[activo], aprender: undefined });
    } else if (e.key === 'Escape') {
      // Escape descarta lo escrito: si no, la próxima búsqueda se pegaba a la anterior.
      setTexto('');
      setAbierto(false);
      entrada.current?.blur();
    }
  }

  // Una pregunta con palabras que no son ninguna capa ("cerros en Córdoba"): se avisa que no se encontró,
  // aunque abajo aparezcan lugares con ese nombre.
  const analisisTexto = normalizar(texto).split(' ').filter(Boolean).length >= 2 ? interpretar(texto) : undefined;
  // Solo si es una pregunta con lugar: "presidencia roque" a secas es un nombre y se resuelve en Lugares.
  // Tampoco si hay algo para elegir que no sea un lugar: una pregunta parecida ("escuels" → Educación) o una acción ("medir").
  const hayOpciones = seccionesBase.some(sec => sec.titulo !== 'Lugares' && sec.titulo !== 'Capas' && sec.items.length);
  const noEntendidas = analisisTexto?.noExiste ? [analisisTexto.noExiste] : analisisTexto?.parcial.lugar && !analisisTexto.interpretacion && !analisisTexto.parcial.capa && !hayOpciones ? analisisTexto.desconocidas : [];
  const sinResultados = abierto && texto.trim().length >= 2 && ((!plano.length && !buscandoLugares) || noEntendidas.length > 0);
  let indice = -1;

  return (
    <div
      ref={contenedor}
      className={negro ? 'buscador-negro superficie-notch dark relative w-full' : 'relative w-full'}
      data-vacio={!texto || undefined}
      // En el buscador negro (escritorio del simple), si el foco se va con Tab, las sugerencias se cierran.
      onBlur={negro ? e => { if (!contenedor.current?.contains(e.relatedTarget as Node | null)) setAbierto(false); } : undefined}
    >
      <div className={`panel relative flex items-center gap-3 pl-5 pr-3 ${negro ? 'h-[64px]' : 'h-[60px]'} ${negro ? 'buscador-campo' : 'shadow-[var(--sombra-alta)]'}`}>
        {negro ? <span aria-hidden="true" className="buscador-borde" /> : <GlowingEffect variant="vial" spread={32} proximity={56} inactiveZone={0.3} borderWidth={2} glow disabled={false} />}
        <MagnifyingGlass size={negro ? 24 : 22} weight={negro ? 'bold' : 'regular'} className="shrink-0 text-[var(--tinta-2)]" />
        <input
          ref={entrada}
          value={texto}
          onChange={e => {
            setTexto(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={alPresionar}
          placeholder={textoGuia(simple ? GUIAS_SIMPLE : GUIAS_PRO, anchoCampo, entrada.current)}
          aria-label="Buscar"
          role="combobox"
          aria-expanded={abierto}
          aria-controls={idLista}
          aria-activedescendant={abierto && plano[activo] ? `${idLista}-${activo}` : undefined}
          aria-autocomplete="list"
          className={`h-full min-w-0 flex-1 bg-transparent ${negro ? 'text-[19px] font-semibold placeholder:font-medium' : 'text-[17px] font-medium'} text-[var(--tinta)] outline-none placeholder:font-normal placeholder:text-[var(--tinta-3)]`}
        />
        {buscandoLugares && <Spinner size="sm" />}
        {texto ? (
          <button
            type="button"
            onClick={() => {
              setTexto('');
              entrada.current?.focus();
            }}
            aria-label="Borrar búsqueda"
            className="grid size-9 place-items-center rounded-full text-[var(--tinta-3)] hover:bg-[var(--superficie-2)] hover:text-[var(--tinta)]"
          >
            <X size={18} />
          </button>
        ) : (
          <kbd className="mr-1 rounded-lg bg-[var(--superficie-2)] px-2.5 py-1 text-[13px] font-medium text-[var(--tinta-3)] max-md:hidden">/</kbd>
        )}
      </div>

      {abierto && (secciones.length > 0 || sinResultados) && (
        <div id={idLista} role="listbox" aria-label="Sugerencias" className={`despliega panel desplazable absolute inset-x-0 overflow-y-auto shadow-[var(--sombra-alta)] ${negro ? 'buscador-lista top-[74px] max-h-[min(600px,calc(100cqh-130px))] p-2.5 text-[var(--tinta)]' : 'top-[68px] max-h-[min(560px,calc(100cqh-120px))] p-2'}`}>
          {sinResultados && (
            <p className="px-4 py-6 text-[15px] leading-relaxed text-[var(--tinta-2)]">
              No encontramos “{noEntendidas.length ? noEntendidas.join(' ') : texto.trim()}”. Probá con una localidad (Resistencia), una capa (ríos, puentes) o una herramienta (medir).
            </p>
          )}
          {secciones.map(seccion => (
            <section key={seccion.titulo} className="pb-1">
              <div className={`flex items-center justify-between px-3 ${negro ? 'pb-2 pt-3.5' : 'pb-1.5 pt-3'}`}>
                <h3 className={`${negro ? 'text-[15px] font-bold' : 'text-[13px] font-semibold'} text-[var(--tinta-3)]`}>{seccion.titulo}</h3>
                {seccion.borrable && (
                  <button
                    type="button"
                    onClick={() => {
                      borrarHistorial();
                      setHistorial([]);
                    }}
                    className={`rounded-md px-1.5 ${negro ? 'text-[15px] font-semibold' : 'text-[13px] font-medium'} text-[var(--tinta-3)] hover:text-[var(--tinta)]`}
                  >
                    Borrar
                  </button>
                )}
              </div>
              {seccion.atajos ? (
                <div className="grid grid-cols-2 gap-2 px-2 pb-2">
                  {seccion.items.map(item => {
                    indice += 1;
                    const i = indice;
                    return (
                      <div
                        key={`${seccion.titulo}-${item.id}`}
                        id={`${idLista}-${i}`}
                        role="option"
                        aria-selected={i === activo}
                        onPointerDown={e => e.preventDefault()}
                        onClick={() => elegir(item)}
                        onPointerMove={() => setActivo(i)}
                        style={{ '--i': i } as React.CSSProperties}
                        className={`buscador-atajo flex h-[56px] min-w-0 cursor-pointer items-center gap-3 rounded-[16px] pl-2 pr-4 text-[16.5px] font-bold ${i === activo ? 'bg-white text-[#0b0c0e]' : 'bg-[var(--superficie-2)] text-[var(--tinta)]'}`}
                      >
                        <span className={`grid size-10 shrink-0 place-items-center rounded-[12px] ${i === activo ? 'bg-[var(--vial-suave)] text-[var(--vial-texto)]' : 'bg-[var(--superficie-3)] text-[var(--tinta-2)]'}`}><Icono sugerencia={item} /></span>
                        <span className="truncate">{item.titulo}</span>
                      </div>
                    );
                  })}
                </div>
              ) : seccion.items.map(item => {
                indice += 1;
                const i = indice;
                return (
                  <Fila
                    key={`${seccion.titulo}-${item.id}`}
                    id={`${idLista}-${i}`}
                    sugerencia={item}
                    reciente={!!seccion.borrable}
                    activa={i === activo}
                    prendida={item.tipo === 'capa' ? capaPrendida(item.id.slice(5)) : undefined}
                    onElegir={() => elegir(item)}
                    onApuntar={() => setActivo(i)}
                    grande={negro}
                    orden={i}
                  />
                );
              })}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function pregunta(i: Interpretacion, aprender?: Sugerencia['aprender']): Sugerencia {
  return {
    id: `pregunta:${claveDe(i)}`,
    tipo: 'pregunta',
    titulo: describir(i),
    detalle: i.intencion === 'tablero' ? 'Abre el tablero de la RN11' : i.intencion === 'poblacion' ? 'Suma los habitantes y lista las localidades' : 'Consulta en GeoServer y resalta en el mapa',
    interpretacion: i,
    aprender,
  };
}

interface FilaProps {
  id: string;
  sugerencia: Sugerencia;
  reciente: boolean;
  activa: boolean;
  prendida?: boolean;
  onElegir: () => void;
  onApuntar: () => void;
  // El buscador negro del simple: filas, íconos y letras más grandes.
  grande?: boolean;
  orden?: number;
}

function Fila({ id, sugerencia, reciente, activa, prendida, onElegir, onApuntar, grande, orden = 0 }: FilaProps) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={activa}
      onPointerDown={e => e.preventDefault()}
      onClick={onElegir}
      onPointerMove={onApuntar}
      style={grande ? ({ '--i': orden } as React.CSSProperties) : undefined}
      className={`${grande ? 'buscador-fila ' : ''}flex cursor-pointer items-center transition-colors ${grande ? 'min-h-[70px] gap-4 rounded-[16px] px-3 py-2' : 'min-h-[60px] gap-3.5 rounded-xl px-3 py-2'} ${activa ? 'bg-[var(--superficie-2)]' : ''}`}
    >
      <span className={`grid shrink-0 place-items-center transition-colors ${grande ? 'size-12 rounded-[14px]' : 'size-10 rounded-[11px]'} ${activa ? 'bg-[var(--vial-suave)] text-[var(--vial-texto)]' : 'bg-[var(--superficie-2)] text-[var(--tinta-2)]'}`}>
        <Icono sugerencia={sugerencia} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate leading-snug text-[var(--tinta)] ${grande ? 'text-[17px] font-semibold' : 'text-[15px] font-medium'}`}>{sugerencia.titulo}</span>
        <span className={`flex items-center gap-1.5 truncate leading-snug text-[var(--tinta-3)] ${grande ? 'mt-0.5 text-[14.5px]' : 'text-[13px]'}`}>
          {reciente && <ClockCounterClockwise size={grande ? 15 : 13} className="shrink-0" />}
          {sugerencia.detalle}
        </span>
      </span>
      {prendida !== undefined && (
        <span className={`shrink-0 rounded-full font-semibold ${grande ? 'px-3 py-1.5 text-[14px]' : 'px-2.5 py-1 text-[12px]'} ${prendida ? 'bg-[var(--vial-suave)] text-[var(--vial-texto)]' : activa ? 'bg-[var(--superficie-3)] text-[var(--tinta-2)]' : 'bg-[var(--superficie-2)] text-[var(--tinta-3)]'}`}>
          {prendida ? 'Prendida' : 'Apagada'}
        </span>
      )}
      {grande && (
        <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-full bg-white text-[#0b0c0e] transition-[opacity,scale] duration-200 ${activa ? 'scale-100 opacity-100' : 'scale-75 opacity-0'}`}>
          <ArrowElbowDownLeft size={17} weight="bold" />
        </span>
      )}
      {sugerencia.tecla && !grande && (
        <kbd className={`shrink-0 rounded-lg bg-[var(--superficie-2)] font-medium text-[var(--tinta-3)] ${grande ? 'px-2.5 py-1 text-[14px]' : 'px-2 py-0.5 text-[13px]'}`}>{sugerencia.tecla}</kbd>
      )}
    </div>
  );
}

function Icono({ sugerencia }: { sugerencia: Sugerencia }) {
  if (sugerencia.id === 'accion:rn11') return <EscudoRuta className="h-[22px] w-auto" />;
  if (sugerencia.id.startsWith('ruta:')) return <EscudoRuta numero={sugerencia.id.slice(5).split('|')[0]} className="h-[22px] w-auto" />;
  if (sugerencia.tipo === 'herramienta') {
    const Componente = ICONOS_HERRAMIENTA[sugerencia.id.slice(12) as Modo];
    return <Componente size={20} />;
  }
  if (sugerencia.tipo === 'capa') return <IconoCapa size={20} />;
  if (sugerencia.tipo === 'lugar') return <IconoLugar size={20} />;
  if (sugerencia.id.startsWith('vista:')) return <Binoculars size={20} />;
  if (sugerencia.tipo === 'pregunta') return sugerencia.aprender ? <Sparkle size={20} /> : <ChatCircleText size={20} />;
  const Componente = ICONOS_ACCION[sugerencia.id] ?? IconoCapa;
  return <Componente size={20} />;
}

// El texto guía más largo que entra en el campo, medido con la fuente real del campo (no con umbrales
// fijos: con el tablero abierto en la tele, "Buscá un lugar, una capa o preguntá" se cortaba).
const GUIAS_PRO = ['Buscá o preguntá: "escuelas a menos de 10 km de la RN11"', 'Buscá un lugar, una capa o preguntá', 'Buscá o preguntá'];
const GUIAS_SIMPLE = ['Buscá un lugar o preguntá algo', 'Buscá o preguntá'];
let lienzo: CanvasRenderingContext2D | null = null;
function textoGuia(opciones: string[], ancho: number, campo: HTMLInputElement | null) {
  if (!campo || !ancho) return opciones.at(-1)!;
  lienzo ??= document.createElement('canvas').getContext('2d');
  if (!lienzo) return opciones.at(-1)!;
  const estilo = getComputedStyle(campo, '::placeholder');
  lienzo.font = `${estilo.fontWeight} ${estilo.fontSize} ${estilo.fontFamily}`;
  return opciones.find(t => lienzo!.measureText(t).width <= ancho - 8) ?? opciones.at(-1)!;
}
