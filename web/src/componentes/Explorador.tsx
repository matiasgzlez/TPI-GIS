// "Ver todo": una ventana grande para recorrer TODAS las entidades de una consulta por rectángulo, aunque
// sean decenas de miles. A la izquierda las capas con su total; a la derecha, de la capa elegida: cuántas
// hay de cada clase (barras que filtran), un buscador y la lista de a 50 por página, con "Ver en el mapa".
// Todo lo hace GeoServer por WFS (ver explorador.ts); abajo queda el pedido, como en F12 → Red.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Spinner, toast } from '@heroui/react';
import { ArrowsOutSimple, CaretDown, CaretLeft, CaretRight, CaretUp, DownloadSimple, MagnifyingGlass, X } from '@phosphor-icons/react';
import { motion } from 'motion/react';
import GeoJSON from 'ol/format/GeoJSON';
import { buffer } from 'ol/extent';
import { mensajeError, type Consulta } from '../herramientas';
import { columnaParaAgrupar, contarPorClase, entidad, exportarCsv, pedirPagina, POR_PAGINA, type Clase, type Pagina, type Pedido } from '../explorador';
import { columnasDe, type Columna } from '../tabla';
import { rotulo, rotuloSimple } from '../entidades';
import { capaSimple, useInterfaz } from '../interfaz';
import { volarA, type Visor } from '../visor';
import { RESORTE_PANEL } from '../movimiento';
import CajaPedidos from './PedidoOgc';

const numero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const celda = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'number' ? numero.format(v) : String(v));

interface Props {
  visor: Visor;
  consulta: Consulta;
  capaInicial?: string;
  onCerrar: () => void;
}

export default function Explorador({ visor, consulta, capaInicial, onCerrar }: Props) {
  const simple = useInterfaz() === 'simple';
  const nombreCampo = simple ? rotuloSimple : rotulo;
  const capas = consulta.capas.filter(c => c.filtro);
  // Sin capa indicada, arranca por la que tiene más (la que el panel no puede mostrar entera).
  const [capa, setCapa] = useState(capaInicial && capas.some(c => c.capa === capaInicial) ? capaInicial : [...capas].sort((a, b) => b.total - a.total)[0]?.capa);
  const resultado = capas.find(c => c.capa === capa);
  const tituloCapa = (n: string) => (simple ? capaSimple(n)?.titulo : undefined) ?? consulta.capas.find(c => c.capa === n)?.titulo ?? n;

  const [columnas, setColumnas] = useState<Columna[] | null>(null);
  const [escrito, setEscrito] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [agrupar, setAgrupar] = useState<string | null>(null);
  const [clase, setClase] = useState<Pedido['clase']>(null);
  const [orden, setOrden] = useState<Pedido['orden']>(null);
  const [pagina, setPagina] = useState(0);
  const [datos, setDatos] = useState<Pagina | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clases, setClases] = useState<{ lista: Clase[]; contadas: number; total: number } | null>(null);
  const [errorClases, setErrorClases] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  // Reintentar después de un error (GeoServer caído): uno para la estructura de la capa, otro para la página y el conteo.
  const [intentoColumnas, setIntentoColumnas] = useState(0);
  const [intento, setIntento] = useState(0);

  // Al cambiar de capa, todo vuelve a empezar.
  useEffect(() => {
    if (!capa) return;
    setColumnas(null); setClase(null); setOrden(null); setPagina(0); setDatos(null); setClases(null); setError(null); setErrorClases(null);
    const control = new AbortController();
    columnasDe(capa).then(
      c => { if (!control.signal.aborted) { setColumnas(c); setAgrupar(columnaParaAgrupar(c)); } },
      e => { if (!control.signal.aborted) setError(`No se pudo leer la estructura de la capa (DescribeFeatureType). ${mensajeError(e)}`); },
    );
    return () => control.abort();
  }, [capa, intentoColumnas]);

  // Al cambiar de capa, la búsqueda empieza vacía (en un reintento se conserva lo escrito).
  useEffect(() => { setEscrito(''); setBusqueda(''); }, [capa]);

  // La búsqueda se manda cuando se deja de escribir.
  useEffect(() => {
    const reloj = setTimeout(() => { setBusqueda(escrito); setPagina(0); if (error) reintentar(); }, 350);
    return () => clearTimeout(reloj);
    // Solo cuando cambia lo escrito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escrito]);

  const pedido = useMemo<Pedido | null>(() => (resultado?.filtro ? { capa: resultado.capa, filtro: resultado.filtro, busqueda, clase, orden } : null), [resultado, busqueda, clase, orden]);

  useEffect(() => {
    if (!pedido || !columnas) return;
    const control = new AbortController();
    setCargando(true); setError(null);
    pedirPagina(pedido, columnas, pagina, control.signal)
      .then(d => { setDatos(d); setCargando(false); })
      // Si falla, no quedan a la vista filas ni totales de un pedido anterior (no corresponden a lo que se pidió).
      .catch(e => { if (!control.signal.aborted) { setError(mensajeError(e)); setDatos(null); setCargando(false); } });
    return () => control.abort();
  }, [pedido, columnas, pagina, intento]);

  // Las clases se cuentan sobre todo lo que cumple la búsqueda (no sobre la clase elegida: así se ven las demás).
  useEffect(() => {
    if (!pedido || !columnas || !agrupar) { setClases(null); return; }
    const control = new AbortController();
    setClases(null); setErrorClases(null);
    contarPorClase({ ...pedido, clase: null }, columnas, agrupar, control.signal)
      .then(r => setClases({ lista: r.clases, contadas: r.contadas, total: r.total }))
      .catch(e => { if (!control.signal.aborted) setErrorClases(mensajeError(e)); });
    return () => control.abort();
    // La clase y el orden no cambian el conteo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido?.capa, pedido?.filtro, pedido?.busqueda, columnas, agrupar, intento]);

  // Esc cierra. El foco entra a la ventana y vuelve adonde estaba.
  const ventana = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    // El foco va al buscador (no a la primera capa de la lista, que quedaba resaltada como elegida).
    (ventana.current?.querySelector<HTMLElement>('input') ?? ventana.current?.querySelector<HTMLElement>('button'))?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); } };
    window.addEventListener('keydown', tecla, true);
    return () => { window.removeEventListener('keydown', tecla, true); antes?.focus?.(); };
  }, [onCerrar]);

  const total = error ? 0 : datos?.total ?? resultado?.total ?? 0;
  function reintentar() {
    setError(null); setErrorClases(null);
    if (!columnas) setIntentoColumnas(n => n + 1); else setIntento(n => n + 1);
  }
  // En el modo simple, el error sin siglas ni nombres de servidor.
  const errorVisible = error && (simple ? 'No pudimos traer esta lista. Probá de nuevo en un momento.' : error);
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const visibles = columnas ? (simple ? columnas.slice(0, 4) : columnas.slice(0, 8)) : [];

  const verEnMapa = async (id: string) => {
    if (!capa) return;
    try {
      const d = await entidad(capa, id);
      const features = new GeoJSON().readFeatures(d, { dataProjection: 'EPSG:3857' });
      if (!features.length) return;
      visor.foco.clear();
      visor.foco.addFeatures(features);
      onCerrar();
      volarA(visor, buffer(features[0].getGeometry()!.getExtent(), 2500), { maxZoom: 13 });
    } catch {
      toast.danger('No se pudo traer esa entidad');
    }
  };

  const descargar = async () => {
    if (!pedido || !columnas) return;
    setExportando(true);
    try {
      const blob = await exportarCsv(pedido, columnas);
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: `${pedido.capa}-zona.csv` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      toast.danger(`No se pudo descargar. ${mensajeError(e)}`);
    } finally {
      setExportando(false);
    }
  };

  const maximo = Math.max(1, ...(clases?.lista.map(c => c.cantidad) ?? [1]));
  const totalConsulta = capas.reduce((s, c) => s + c.total, 0);

  return createPortal(
    <div className="explorador fixed inset-0 z-[80] grid place-items-center bg-black/55 backdrop-blur-[2px]" onMouseDown={e => { if (e.target === e.currentTarget) onCerrar(); }}>
      <motion.div
        ref={ventana}
        role="dialog"
        aria-modal="true"
        aria-labelledby="explorador-titulo"
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={RESORTE_PANEL}
        className="panel flex flex-col overflow-hidden text-[var(--tinta)]"
        // Con el zoom de la interfaz (más grande en la tele 2K), el tamaño se divide por la escala: ocupa siempre 94 % de la pantalla.
        style={{ zoom: 'var(--escala)', width: 'calc(94vw / var(--escala))', height: 'calc(92vh / var(--escala))' } as React.CSSProperties}
      >
        <header className="flex items-center gap-4 border-b border-[var(--linea)] px-7 py-5">
          <div className="min-w-0 flex-1">
            <h2 id="explorador-titulo" className="text-[28px] font-bold leading-tight tracking-[-0.02em]">{simple ? 'Todo lo que hay en la zona' : 'Explorador de resultados'}</h2>
            <p className="mt-0.5 text-[17px] font-semibold text-[var(--tinta-3)]">
              {totalConsulta.toLocaleString('es-AR')} {simple ? 'cosas' : 'entidades'} en {capas.length} {simple ? (capas.length === 1 ? 'tema' : 'temas') : (capas.length === 1 ? 'capa' : 'capas')} · {simple ? 'de a 50 por página' : 'WFS GetFeature paginado (startIndex + maxFeatures)'}
            </p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="grid size-12 shrink-0 place-items-center rounded-full bg-[var(--superficie-2)] hover:bg-[var(--superficie-3)]">
            <X size={22} weight="bold" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          {/* Las capas de la consulta, con su total. */}
          <nav aria-label={simple ? 'Temas' : 'Capas'} className="desplazable w-[300px] shrink-0 overflow-y-auto border-r border-[var(--linea)] p-3">
            {capas.map(c => (
              <button
                key={c.capa}
                type="button"
                onClick={() => setCapa(c.capa)}
                aria-current={c.capa === capa}
                className={`mb-1 flex w-full items-center gap-3 rounded-[14px] px-4 py-3 text-left transition-colors ${c.capa === capa ? 'bg-[var(--tinta)] text-[var(--superficie)]' : 'hover:bg-[var(--superficie-2)]'}`}
              >
                <span className="min-w-0 flex-1 truncate text-[17px] font-bold">{tituloCapa(c.capa)}</span>
                <span className="shrink-0 text-[17px] font-bold tabular-nums">{c.total.toLocaleString('es-AR')}</span>
              </button>
            ))}
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            {/* Buscar, agrupar y descargar. */}
            <div className="flex flex-wrap items-center gap-3 border-b border-[var(--linea)] px-6 py-4">
              <label className="flex h-12 min-w-[260px] flex-1 items-center gap-2.5 rounded-full bg-[var(--superficie-2)] px-4">
                <MagnifyingGlass size={20} weight="bold" className="text-[var(--tinta-3)]" />
                <input
                  value={escrito}
                  onChange={e => setEscrito(e.target.value)}
                  placeholder={simple ? 'Buscar por nombre o tipo…' : 'Buscar en todas las columnas de texto (ogc:PropertyIsLike)…'}
                  aria-label="Buscar"
                  className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold outline-none placeholder:text-[var(--tinta-3)]"
                />
                {escrito && <button type="button" onClick={() => setEscrito('')} aria-label="Borrar búsqueda"><X size={16} weight="bold" /></button>}
              </label>
              {columnas && (
                <label className="flex h-12 items-center gap-2 rounded-full bg-[var(--superficie-2)] pl-4 pr-2 text-[16px] font-bold">
                  Agrupar por
                  <select
                    value={agrupar ?? ''}
                    onChange={e => { setAgrupar(e.target.value || null); setClase(null); setPagina(0); }}
                    className="h-9 rounded-full bg-[var(--superficie-3)] px-3 text-[16px] font-bold outline-none"
                  >
                    <option value="">Nada</option>
                    {columnas.filter(c => c.tipo === 'texto').map(c => <option key={c.nombre} value={c.nombre}>{nombreCampo(c.nombre)}</option>)}
                  </select>
                </label>
              )}
              <button type="button" onClick={descargar} disabled={exportando || !columnas || !!error} className="flex h-12 items-center gap-2 rounded-full bg-[var(--superficie-2)] px-5 text-[16px] font-bold hover:bg-[var(--superficie-3)] disabled:opacity-50">
                {exportando ? <Spinner size="sm" /> : <DownloadSimple size={19} weight="bold" />} {simple ? 'Descargar la lista' : 'Descargar CSV'}
              </button>
            </div>

            <div className="desplazable min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {/* Cuántas hay de cada clase, entre todas (no solo las de esta página). Un clic filtra. */}
              {agrupar && !error && (
                <section className="mb-5" aria-label="Clases">
                  <h3 className="mb-2 text-[18px] font-bold">
                    {simple ? 'Qué hay' : `Por ${nombreCampo(agrupar).toLowerCase()}`}
                    {clases && clases.contadas < clases.total && <span className="ml-2 text-[15px] font-semibold text-[var(--tinta-3)]">(contadas {clases.contadas.toLocaleString('es-AR')} de {clases.total.toLocaleString('es-AR')})</span>}
                  </h3>
                  {errorClases ? (
                    <p className="text-[16px] font-semibold text-[var(--tinta-2)]">{simple ? 'No pudimos contar. Probá de nuevo en un momento.' : `No se pudo contar: ${errorClases}`}</p>
                  ) : !clases ? (
                    <div className="flex items-center gap-2 text-[16px] text-[var(--tinta-2)]"><Spinner size="sm" /> Contando…</div>
                  ) : (
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-x-6 gap-y-1.5">
                      {clases.lista.slice(0, 12).map(c => {
                        const activa = clase?.valor === c.valor && clase?.columna === agrupar;
                        return (
                          <li key={c.valor ?? '(vacío)'}>
                            <button
                              type="button"
                              aria-pressed={activa}
                              onClick={() => { setClase(activa ? null : { columna: agrupar, valor: c.valor }); setPagina(0); }}
                              className={`w-full rounded-[12px] px-3 py-1.5 text-left transition-colors ${activa ? 'bg-[var(--vial-suave)]' : 'hover:bg-[var(--superficie-2)]'}`}
                            >
                              <span className="flex items-baseline gap-2">
                                <span className="min-w-0 flex-1 truncate text-[16px] font-bold">{c.valor ?? 'Sin dato'}</span>
                                <span className="shrink-0 text-[16px] font-bold tabular-nums">{c.cantidad.toLocaleString('es-AR')}</span>
                              </span>
                              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--superficie-3)]">
                                <span className="block h-full rounded-full bg-[var(--vial)]" style={{ width: `${Math.max(2, (c.cantidad / maximo) * 100)}%` }} />
                              </span>
                            </button>
                          </li>
                        );
                      })}
                      {clases.lista.length > 12 && <li className="self-center px-3 text-[15px] font-semibold text-[var(--tinta-3)]">y {clases.lista.length - 12} clases más</li>}
                    </ul>
                  )}
                </section>
              )}

              {clase && (
                <p className="mb-3 flex items-center gap-2 text-[16px] font-semibold">
                  Mostrando solo: <span className="rounded-full bg-[var(--vial-suave)] px-3 py-1 font-bold text-[var(--vial-texto)]">{clase.valor ?? 'Sin dato'}</span>
                  <button type="button" onClick={() => setClase(null)} className="font-bold underline">Ver todas</button>
                </p>
              )}

              {errorVisible && (
                <div className="mb-4 flex flex-wrap items-center gap-4 rounded-[14px] bg-[var(--superficie-2)] p-4" role="alert">
                  <p className="min-w-0 flex-1 text-[17px] font-bold text-[var(--danger)]">{errorVisible}</p>
                  <button type="button" onClick={reintentar} className="flex h-11 shrink-0 items-center rounded-full bg-[var(--tinta)] px-5 text-[16px] font-bold text-[var(--superficie)]">Reintentar</button>
                </div>
              )}

              {/* La lista: una página de 50, ordenable por columna. */}
              <div className="overflow-x-auto rounded-[16px] border border-[var(--linea)]">
                <table className="w-full border-collapse text-left">
                  <thead className="bg-[var(--superficie-2)]">
                    <tr>
                      {visibles.map(c => {
                        const activa = orden?.columna === c.nombre;
                        return (
                          <th key={c.nombre} scope="col" className="whitespace-nowrap px-4 py-3 text-[15px] font-bold text-[var(--tinta-2)]">
                            <button
                              type="button"
                              onClick={() => { setOrden(activa && orden?.descendente ? null : { columna: c.nombre, descendente: activa }); setPagina(0); }}
                              className="flex items-center gap-1 hover:text-[var(--tinta)]"
                              aria-label={`Ordenar por ${nombreCampo(c.nombre)}`}
                            >
                              {nombreCampo(c.nombre)}
                              {activa && (orden?.descendente ? <CaretDown size={13} weight="bold" /> : <CaretUp size={13} weight="bold" />)}
                            </button>
                          </th>
                        );
                      })}
                      <th scope="col" className="sticky right-0 w-[1%] bg-[var(--superficie-2)] px-4 py-3"><span className="sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {(datos?.filas ?? []).map(f => (
                      <tr key={f.id} className="border-t border-[var(--linea)] hover:bg-[var(--superficie-2)]">
                        {visibles.map((c, i) => (
                          <td key={c.nombre} className={`max-w-[320px] truncate px-4 py-2.5 text-[16px] ${i === 0 ? 'font-bold' : 'font-medium text-[var(--tinta-2)]'}`} title={celda(f.valores[c.nombre])}>
                            {celda(f.valores[c.nombre])}
                          </td>
                        ))}
                        <td className="sticky right-0 bg-[var(--superficie)] px-3 py-1.5 shadow-[-12px_0_12px_-12px_rgba(0,0,0,.25)]">
                          <button type="button" onClick={() => verEnMapa(f.id)} className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--superficie-3)] px-4 text-[15px] font-bold hover:bg-[var(--tinta)] hover:text-[var(--superficie)]">
                            <ArrowsOutSimple size={16} weight="bold" /> Ver en el mapa
                          </button>
                        </td>
                      </tr>
                    ))}
                    {datos && !datos.filas.length && !cargando && (
                      <tr><td colSpan={visibles.length + 1} className="px-4 py-8 text-center text-[17px] font-semibold text-[var(--tinta-2)]">No hay resultados con esa búsqueda.</td></tr>
                    )}
                  </tbody>
                </table>
                {!error && (cargando || !columnas) && !datos && <div className="flex items-center gap-2 p-5 text-[16px]"><Spinner size="sm" /> {simple ? 'Buscando…' : 'Pidiendo a GeoServer…'}</div>}
              </div>

              {datos?.pedido && <div className="mt-5"><CajaPedidos pedidos={[datos.pedido]} grande /></div>}
            </div>

            {/* Páginas. */}
            <footer className="flex items-center gap-3 border-t border-[var(--linea)] px-6 py-3">
              <span className="flex-1 text-[16px] font-bold tabular-nums" aria-live="polite">
                {total ? `${(pagina * POR_PAGINA + 1).toLocaleString('es-AR')}–${Math.min(total, (pagina + 1) * POR_PAGINA).toLocaleString('es-AR')} de ${total.toLocaleString('es-AR')}` : error ? '—' : '0 resultados'}
                {cargando && datos && <Spinner size="sm" className="ml-2 inline-block align-middle" />}
              </span>
              <button type="button" disabled={pagina === 0 || !!error} onClick={() => setPagina(0)} className="h-11 rounded-full px-4 text-[15px] font-bold hover:bg-[var(--superficie-2)] disabled:opacity-40">Primera</button>
              <button type="button" disabled={pagina === 0 || !!error} onClick={() => setPagina(p => p - 1)} aria-label="Página anterior" className="grid size-11 place-items-center rounded-full bg-[var(--superficie-2)] disabled:opacity-40"><CaretLeft size={18} weight="bold" /></button>
              <span className="text-[16px] font-bold tabular-nums">{error ? 'Página —' : `Página ${pagina + 1} de ${paginas.toLocaleString('es-AR')}`}</span>
              <button type="button" disabled={pagina >= paginas - 1 || !!error} onClick={() => setPagina(p => p + 1)} aria-label="Página siguiente" className="grid size-11 place-items-center rounded-full bg-[var(--superficie-2)] disabled:opacity-40"><CaretRight size={18} weight="bold" /></button>
              <button type="button" disabled={pagina >= paginas - 1 || !!error} onClick={() => setPagina(paginas - 1)} className="h-11 rounded-full px-4 text-[15px] font-bold hover:bg-[var(--superficie-2)] disabled:opacity-40">Última</button>
            </footer>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
