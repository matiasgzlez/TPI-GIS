import { useEffect, useRef, useState } from 'react';
import { Table, X } from '@phosphor-icons/react';
import { motion } from 'motion/react';
import { GRUPOS, URL_WFS, WORKSPACE, type Capa } from '../../../config';
import { columnasDe, type Columna } from '../../../tabla';
import { RESORTE_PANEL } from '../../../movimiento';
import { Boton, miles } from './comun';

// Catálogo de la base, en un modal de pantalla completa: las 48 tablas de PostGIS publicadas en GeoServer, con su esquema, tipo de geometría,
// cantidad de registros (WFS resultType=hits) y columnas (DescribeFeatureType). Las 47 del IGN están en el
// esquema ign; la de obras, en edicion. Todas en SRID 4326. A la izquierda la lista; a la derecha, la tabla
// elegida con sus columnas. Esc o clic afuera lo cierran.
const GEOMETRIA: Record<Capa['geometria'], string> = { punto: 'Punto', linea: 'Línea', poligono: 'Polígono' };
const TIPO: Record<Columna['tipo'], string> = { texto: 'texto', numero: 'número', fecha: 'fecha' };

const cuentas = new Map<string, Promise<number>>();
function contar(capa: string) {
  if (!cuentas.has(capa)) cuentas.set(capa, fetch(`${URL_WFS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=${WORKSPACE}:${capa}&resultType=hits`)
    .then(r => r.text()).then(t => Number(/numberMatched="(\d+)"/.exec(t)?.[1] ?? NaN)));
  return cuentas.get(capa)!;
}

export default function Catalogo({ onTabla, onCerrar }: { onTabla: (capa: string) => void; onCerrar: () => void }) {
  const [registros, setRegistros] = useState<Record<string, number>>({});
  const [elegida, setElegida] = useState('localidades');
  const [columnas, setColumnas] = useState<Columna[] | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const capas = GRUPOS.flatMap(g => g.capas);
  const capa = capas.find(c => c.nombre === elegida)!;

  useEffect(() => {
    let vigente = true;
    // De a 6 pedidos a la vez, para no trabar a GeoServer.
    const pendientes = [...capas];
    const trabajar = async () => {
      for (let c = pendientes.shift(); c && vigente; c = pendientes.shift()) {
        const n = await contar(c.nombre).catch(() => NaN);
        if (vigente) setRegistros(r => ({ ...r, [c.nombre]: n }));
      }
    };
    for (let i = 0; i < 6; i++) trabajar();
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    let vigente = true;
    setColumnas(null);
    columnasDe(elegida).then(c => vigente && setColumnas(c)).catch(() => vigente && setColumnas([]));
    return () => { vigente = false; };
  }, [elegida]);

  // Esc cierra; el foco entra al abrir y vuelve a donde estaba al cerrar.
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    caja.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
    const alPresionar = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); } };
    window.addEventListener('keydown', alPresionar, true);
    return () => { window.removeEventListener('keydown', alPresionar, true); antes?.focus?.(); };
  }, [onCerrar]);

  const total = Object.values(registros).filter(Number.isFinite).reduce((s, n) => s + n, 0);
  const contadas = Object.keys(registros).length;
  const cuenta = (n: number | undefined) => n === undefined ? '…' : Number.isFinite(n) ? miles(n) : '—';
  const esquema = (nombre: string) => nombre === 'obras_rn11' ? 'edicion' : 'ign';

  return (
    <>
      <motion.div aria-hidden="true" onClick={onCerrar} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
        className="pointer-events-auto absolute inset-0 z-40 bg-black/55 backdrop-blur-[2px]" />
      <motion.div ref={caja} role="dialog" aria-modal="true" aria-label="Base de datos: tablas de PostGIS"
        initial={{ opacity: 0, y: 24, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24, scale: 0.985 }} transition={RESORTE_PANEL}
        className="panel pointer-events-auto absolute inset-6 z-50 flex flex-col overflow-hidden">
        <header className="flex shrink-0 items-start gap-4 border-b border-[var(--linea)] px-7 pb-5 pt-6">
          <div className="min-w-0 flex-1">
            <h2 className="text-[26px] font-semibold tracking-[-0.02em]">Base de datos</h2>
            <p className="mt-1.5 text-[16px] leading-snug text-[var(--tinta-3)]">PostGIS · base tpi · esquemas ign y edicion · SRID 4326 · publicada en GeoServer (workspace tpi)</p>
          </div>
          <p className="mt-2 shrink-0 text-[16px] text-[var(--tinta-2)]">
            {contadas < capas.length ? `Contando registros… ${contadas} de ${capas.length} tablas` : <><strong className="font-semibold text-[var(--tinta)]">{capas.length}</strong> tablas · <strong className="font-semibold text-[var(--tinta)]">{miles(total)}</strong> registros</>}
          </p>
          <button type="button" onClick={onCerrar} aria-label="Cerrar la base de datos (Esc)" title="Cerrar (Esc)"
            className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--tinta-2)] transition-colors hover:bg-[var(--superficie-2)] hover:text-[var(--tinta)] focus-visible:outline-2 focus-visible:outline-[var(--focus)]">
            <X size={20} weight="bold" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          {/* La lista de tablas, por grupo. */}
          <nav aria-label="Tablas" className="desplazable w-[min(460px,40%)] shrink-0 overflow-y-auto border-r border-[var(--linea)] px-4 py-4">
            {GRUPOS.map(g => (
              <section key={g.id} className="mb-5">
                <h3 className="mb-1.5 px-3 text-[13px] font-bold uppercase tracking-[0.06em] text-[var(--tinta-3)]">{g.titulo}</h3>
                <ul className="flex flex-col gap-0.5">
                  {g.capas.map(c => {
                    const activa = c.nombre === elegida;
                    return (
                      <li key={c.nombre}>
                        <button type="button" aria-current={activa || undefined} onClick={() => setElegida(c.nombre)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus)] ${activa ? 'bg-[var(--superficie-2)] text-[var(--acento-tinta)]' : 'hover:bg-[var(--superficie-2)]'}`}>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[17px] font-semibold">{c.titulo}</span>
                            <span className="block truncate font-mono text-[14px] text-[var(--tinta-3)]">{esquema(c.nombre)}.{c.nombre}</span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block text-[16px] font-semibold tabular-nums text-[var(--tinta)]">{cuenta(registros[c.nombre])}</span>
                            <span className="block text-[13.5px] text-[var(--tinta-3)]">{GEOMETRIA[c.geometria]}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </nav>

          {/* La tabla elegida: sus datos y sus columnas. */}
          <section aria-label={`Tabla ${esquema(capa.nombre)}.${capa.nombre}`} className="desplazable min-w-0 flex-1 overflow-y-auto px-8 py-6">
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <h3 className="text-[24px] font-semibold tracking-[-0.01em]">{capa.titulo}</h3>
                <p className="mt-1 font-mono text-[17px] text-[var(--tinta-2)]">{esquema(capa.nombre)}.{capa.nombre}</p>
              </div>
              <Boton principal onClick={() => onTabla(capa.nombre)}><Table size={19} weight="bold" /> Ver los registros</Boton>
            </div>
            <dl className="mt-6 grid grid-cols-3 gap-3">
              {[['Registros', cuenta(registros[capa.nombre])], ['Geometría', GEOMETRIA[capa.geometria]], ['SRID', '4326 (WGS 84)']].map(([rotulo, valor]) => (
                <div key={rotulo} className="rounded-xl bg-[var(--superficie-2)] px-4 py-3">
                  <dt className="text-[14px] font-semibold text-[var(--tinta-3)]">{rotulo}</dt>
                  <dd className="mt-0.5 text-[20px] font-semibold tabular-nums">{valor}</dd>
                </div>
              ))}
            </dl>
            <h4 className="mb-2 mt-7 text-[13px] font-bold uppercase tracking-[0.06em] text-[var(--tinta-3)]">Columnas{columnas ? ` · ${columnas.length + 1}` : ''}</h4>
            {!columnas && <p className="text-[16px] text-[var(--tinta-3)]">Leyendo columnas…</p>}
            {columnas && (
              <table className="w-full text-[16px]">
                <caption className="sr-only">Columnas de {capa.nombre}</caption>
                <thead><tr className="text-left text-[14px] text-[var(--tinta-3)]"><th className="py-2 pr-4 font-semibold">Columna</th><th className="py-2 font-semibold">Tipo</th></tr></thead>
                <tbody>
                  <tr className="border-t border-[var(--linea)]"><td className="py-2 pr-4 font-mono">geom</td><td className="py-2">geometría ({GEOMETRIA[capa.geometria].toLowerCase()}, 4326)</td></tr>
                  {columnas.map(col => (
                    <tr key={col.nombre} className="border-t border-[var(--linea)]"><td className="py-2 pr-4 font-mono">{col.nombre}</td><td className="py-2">{TIPO[col.tipo]}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </motion.div>
    </>
  );
}
