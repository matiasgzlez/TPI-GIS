import { useEffect, useReducer } from 'react';
import { Stack } from '@phosphor-icons/react';
import { CAPAS } from '../config';
import { elegirCapaAConsultar, useCapaAConsultar } from '../herramientas';
import { capaSimple, useInterfaz } from '../interfaz';
import { capasVisibles, suscribirCapas, type Visor } from '../visor';

// "Qué consultar": todas las capas prendidas o una sola (como el modo de la herramienta Identificar de
// QGIS: "capa actual" o "todas"). Si se elige una apagada, se prende al consultar.
export default function SelectorCapa({ visor, grande }: { visor: Visor; grande?: boolean }) {
  const simple = useInterfaz() === 'simple';
  const elegida = useCapaAConsultar();
  const [, redibujar] = useReducer((n: number) => n + 1, 0);
  useEffect(() => suscribirCapas(visor, redibujar), [visor]);
  const titulo = (nombre: string) => (simple ? capaSimple(nombre)?.titulo : undefined) ?? CAPAS.find(c => c.nombre === nombre)?.titulo ?? nombre;
  // La de más arriba primero, como en el panel de capas.
  const prendidas = [...capasVisibles(visor)].reverse();
  const apagadas = CAPAS.map(c => c.nombre).filter(n => !visor.visibles.has(n)).sort((a, b) => titulo(a).localeCompare(titulo(b), 'es'));
  return (
    <label
      className={`selector-capa pointer-events-auto flex items-center gap-2.5 rounded-full bg-[var(--superficie-2)] font-bold ${grande ? 'h-12 pl-4 pr-2 text-[17px]' : 'h-10 pl-3.5 pr-1.5 text-[14.5px]'}`}
      data-elegida={elegida ?? undefined}
    >
      <Stack size={grande ? 20 : 17} weight="bold" className="shrink-0" />
      <span className="whitespace-nowrap">{simple ? 'Mirar en' : 'Consultar'}</span>
      <select
        value={elegida ?? ''}
        onChange={e => elegirCapaAConsultar(e.target.value || null)}
        aria-label={simple ? 'Qué mirar' : 'Capa a consultar'}
        className={`min-w-0 max-w-[300px] cursor-pointer rounded-full bg-[var(--superficie-3)] font-bold text-[var(--tinta)] outline-none focus-visible:outline-2 ${grande ? 'h-9 px-3 text-[17px]' : 'h-8 px-2.5 text-[14.5px]'}`}
      >
        <option value="">{simple ? 'Todo lo prendido' : 'Todas las capas visibles'}</option>
        <optgroup label={simple ? 'Solo un tema (prendidos)' : 'Solo una capa · visibles'}>
          {prendidas.map(n => <option key={n} value={n}>{titulo(n)}{simple ? '' : ` (tpi:${n})`}</option>)}
        </optgroup>
        <optgroup label={simple ? 'Otros temas (se prenden solos)' : 'Solo una capa · apagadas (se prenden)'}>
          {apagadas.map(n => <option key={n} value={n}>{titulo(n)}{simple ? '' : ` (tpi:${n})`}</option>)}
        </optgroup>
      </select>
    </label>
  );
}
