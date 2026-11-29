import { useState } from 'react';
import { ArrowSquareOut, CaretDown, Check, Copy } from '@phosphor-icons/react';
import { toast } from '@heroui/react';
import type { PedidoOgc } from '../herramientas';
import { useInterfaz } from '../interfaz';
import { tituloDeCapa } from '../config';

// Qué es cada servicio OGC, en palabras de todos los días (para explicarlo en la presentación).
const QUE_ES: Record<PedidoOgc['servicio'], string> = {
  WMS: 'WMS (Web Map Service): GeoServer devuelve imágenes del mapa y, con GetFeatureInfo, los datos de lo que hay en un punto de esa imagen.',
  WFS: 'WFS (Web Feature Service): GeoServer devuelve los datos de verdad (las entidades, con geometría y atributos) que cumplen un filtro.',
  'WFS-T': 'WFS-T (transaccional): el visor le manda a GeoServer una entidad nueva (Insert), un cambio (Update) o un borrado (Delete).',
};

const OPERACION: Record<string, string> = {
  GetFeatureInfo: 'qué hay en este punto',
  GetFeature: 'qué cosas hay en la zona',
  GetMap: 'la imagen del mapa',
  Transaction: 'guardar cambios',
};

// La URL equivalente por GET (para abrirla en una pestaña): los parámetros del POST pasados a la dirección.
// El SLD_BODY no va (el estilo solo cambia cómo se dibuja, no qué entidades responde).
export function urlGet(p: PedidoOgc) {
  if (!p.parametros || p.servicio === 'WMS') return p.url;
  const url = new URL(p.url);
  Object.entries(p.parametros).forEach(([k, v]) => url.searchParams.set(k, v));
  return url.toString();
}

// La caja "Cómo se le pidió a GeoServer": el servicio OGC, la operación, el método y la dirección, con
// copiar y abrir. Es lo mismo que aparece en las herramientas de desarrollador (F12 → Red).
export default function CajaPedidos({ pedidos, grande }: { pedidos: PedidoOgc[]; grande?: boolean }) {
  const simple = useInterfaz() === 'simple';
  const [abierta, setAbierta] = useState(false);
  // En el modo simple, todo esto queda guardado detrás de una pregunta en palabras de todos los días: las
  // siglas aparecen solo si alguien quiere saber cómo funciona por dentro.
  const [explicada, setExplicada] = useState(false);
  if (!pedidos.length) return null;
  const primero = pedidos[0];
  const servicio = primero.servicio;
  const texto = grande ? 'text-[17px]' : 'text-[14px]';
  if (simple && !explicada) {
    return (
      <section className="caja-pedidos" aria-label="Cómo lo sabe el mapa">
        <button
          type="button"
          onClick={() => setExplicada(true)}
          aria-expanded={false}
          className={`flex w-full items-center justify-between gap-2 rounded-[18px] border border-[var(--linea)] bg-[var(--superficie-2)] px-4 py-3 text-left font-bold text-[var(--tinta)] hover:bg-[var(--superficie-3)] ${texto}`}
        >
          ¿Cómo lo sabe el mapa?
          <CaretDown size={16} weight="bold" />
        </button>
      </section>
    );
  }
  return (
    <section className={`caja-pedidos rounded-[18px] border border-[var(--linea)] bg-[var(--superficie-2)] ${grande ? 'p-4' : 'p-3.5'}`} aria-label="Pedido a GeoServer">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full bg-[var(--vial)] px-2.5 py-0.5 font-bold text-white ${grande ? 'text-[16px]' : 'text-[13px]'}`}>{servicio}</span>
        <span className={`font-bold ${grande ? 'text-[18px]' : 'text-[15px]'}`}>{primero.operacion}</span>
        {!simple && <span className={`rounded-full bg-[var(--superficie-3)] px-2 py-0.5 font-semibold text-[var(--tinta-2)] ${grande ? 'text-[14px]' : 'text-[12px]'}`}>{primero.metodo}</span>}
        {pedidos.length > 1 && !simple && <span className={`font-semibold text-[var(--tinta-3)] ${texto}`}>× {pedidos.length} pedidos (uno por capa consultada)</span>}
        {simple && <button type="button" onClick={() => { setExplicada(false); setAbierta(false); }} className={`ml-auto font-semibold text-[var(--tinta-2)] hover:underline ${texto}`}>Cerrar</button>}
      </div>
      <p className={`mt-2 leading-snug text-[var(--tinta-2)] ${texto}`}>
        {simple
          ? `El mapa le preguntó al servidor de mapas (GeoServer) ${OPERACION[primero.operacion] ?? primero.operacion}${pedidos.length > 1 ? ` (${pedidos.length} veces: una por cada tema que está prendido)` : ''}. Esa pregunta tiene un nombre técnico: ${servicio} ${primero.operacion}.`
          : QUE_ES[servicio]}
      </p>
      <button
        type="button"
        onClick={() => setAbierta(a => !a)}
        aria-expanded={abierta}
        className={`mt-2 flex items-center gap-1.5 font-bold text-[var(--tinta)] hover:underline ${texto}`}
      >
        {abierta ? 'Ocultar el pedido' : simple ? 'Ver la pregunta exacta' : 'Ver el pedido (como en F12 → Red)'}
        <CaretDown size={14} weight="bold" className={`transition-transform ${abierta ? 'rotate-180' : ''}`} />
      </button>
      {abierta && (
        <ul className="mt-2 flex flex-col gap-2">
          {pedidos.slice(0, 8).map((p, i) => <Linea key={i} pedido={p} grande={grande} />)}
          {pedidos.length > 8 && <li className={`text-[var(--tinta-3)] ${texto}`}>y {pedidos.length - 8} más…</li>}
        </ul>
      )}
    </section>
  );
}

function Linea({ pedido, grande }: { pedido: PedidoOgc; grande?: boolean }) {
  const [copiado, setCopiado] = useState(false);
  const get = urlGet(pedido);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(get);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      toast.danger('No se pudo copiar');
    }
  };
  const filtro = pedido.parametros?.FILTER;
  return (
    <li className="rounded-[12px] bg-[var(--superficie-3)] p-2.5">
      <div className="flex items-center gap-2">
        <span className={`min-w-0 flex-1 truncate font-semibold ${grande ? 'text-[15px]' : 'text-[13px]'}`}>
          {pedido.capa ? `${tituloDeCapa(pedido.capa)} · typeName=tpi:${pedido.capa}` : pedido.url.split('?')[0]}
        </span>
        <button type="button" onClick={copiar} title="Copiar la URL" aria-label="Copiar la URL del pedido" className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-[var(--superficie-2)]">
          {copiado ? <Check size={16} weight="bold" /> : <Copy size={16} weight="bold" />}
        </button>
        <a href={get} target="_blank" rel="noreferrer" title="Abrir en una pestaña (GET)" aria-label="Abrir el pedido en una pestaña" className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-[var(--superficie-2)]">
          <ArrowSquareOut size={16} weight="bold" />
        </a>
      </div>
      <code className="mt-1 block max-h-28 overflow-auto whitespace-pre-wrap break-all font-mono text-[13px] leading-snug text-[var(--tinta-2)]">
        {pedido.metodo} {pedido.url}
        {pedido.parametros && Object.entries(pedido.parametros).filter(([k]) => k !== 'FILTER').map(([k, v]) => `\n${k}=${v}`).join('')}
        {filtro && `\nFILTER=${filtro.length > 600 ? `${filtro.slice(0, 600)}…` : filtro}`}
      </code>
    </li>
  );
}
