import { useEffect, useReducer } from 'react';
import { Stack } from '@phosphor-icons/react';
import { Autocomplete, Header, ListBox, SearchField } from '@heroui/react';
import { useFilter } from 'react-aria-components';
import { CAPAS } from '../config';
import { elegirCapaAConsultar, useCapaAConsultar } from '../herramientas';
import { capaSimple, miniatura, useInterfaz } from '../interfaz';
import { capasVisibles, suscribirCapas, type Visor } from '../visor';

// "Qué consultar": todas las capas prendidas o una sola (como el modo de la herramienta Identificar de
// QGIS: "capa actual" o "todas"). Si se elige una apagada, se prende al consultar.
// Es una lista propia (no el <select> del sistema): grande, con buscador, con la miniatura de cada tema
// y las secciones como títulos que no se pueden elegir.
const TODAS = '__todas__';

export default function SelectorCapa({ visor, grande }: { visor: Visor; grande?: boolean }) {
  const simple = useInterfaz() === 'simple';
  const elegida = useCapaAConsultar();
  const [, redibujar] = useReducer((n: number) => n + 1, 0);
  useEffect(() => suscribirCapas(visor, redibujar), [visor]);
  const { contains } = useFilter({ sensitivity: 'base' });
  const titulo = (nombre: string) => (simple ? capaSimple(nombre)?.titulo : undefined) ?? CAPAS.find(c => c.nombre === nombre)?.titulo ?? nombre;
  // La de más arriba primero, como en el panel de capas.
  const prendidas = [...capasVisibles(visor)].reverse();
  const apagadas = CAPAS.map(c => c.nombre).filter(n => !visor.visibles.has(n)).sort((a, b) => titulo(a).localeCompare(titulo(b), 'es'));
  const todas = simple ? 'Todo lo que se ve' : 'Todas las capas visibles';

  // En la notebook --zoom-interfaz achica todo: con max() la lista nunca queda más chica que el botón que la abre.
  const fila = `min-h-[calc(48px*var(--zoom-interfaz))] gap-3 rounded-xl px-2.5 font-semibold ${simple ? 'text-[max(17px,calc(17px*var(--zoom-interfaz)))]' : 'text-[max(15px,calc(16px*var(--zoom-interfaz)))]'}`;
  const encabezado = 'px-2.5 pb-1.5 pt-3.5 text-[max(14px,calc(14px*var(--zoom-interfaz)))] font-bold text-[var(--tinta-3)]';
  const sub = 'block text-[max(14px,calc(14px*var(--zoom-interfaz)))] font-normal text-[var(--tinta-3)]';
  const item = (n: string) => (
    <ListBox.Item key={n} id={n} textValue={titulo(n)} className={fila}>
      <img src={miniatura(n)} alt="" className="size-[calc(30px*var(--zoom-interfaz))] shrink-0 rounded-lg border border-[var(--linea)] object-cover" />
      <span className="min-w-0 flex-1 truncate">
        {titulo(n)}
        {!simple && <span className={`${sub} truncate`}>tpi:{n}</span>}
      </span>
      <ListBox.ItemIndicator className="size-[calc(17px*var(--zoom-interfaz))] [&_svg]:size-full" />
    </ListBox.Item>
  );

  return (
    <div
      className={`selector-capa pointer-events-auto flex items-center gap-2.5 rounded-full bg-[var(--superficie-2)] font-bold ${grande ? 'h-12 pl-4 pr-1.5 text-[17px]' : 'h-10 pl-3.5 pr-1 text-[14.5px]'}`}
      data-elegida={elegida ?? undefined}
    >
      <Stack size={grande ? 20 : 17} weight="bold" className="shrink-0" />
      <span className="whitespace-nowrap" id="selector-capa-rotulo">{simple ? 'Mirar en' : 'Consultar'}</span>
      <Autocomplete
        aria-labelledby="selector-capa-rotulo"
        selectedKey={elegida ?? TODAS}
        onSelectionChange={k => k != null && elegirCapaAConsultar(k === TODAS ? null : String(k))}
      >
        <Autocomplete.Trigger
          className={`min-w-0 max-w-[300px] cursor-pointer items-center gap-2 rounded-full border-0 bg-[var(--superficie-3)] font-bold text-[var(--tinta)] shadow-none ${grande ? 'h-9 pl-3.5 pr-2.5 text-[17px]' : 'h-8 pl-3 pr-2 text-[14.5px]'}`}
        >
          <Autocomplete.Value className={`truncate !font-bold ${grande ? '!text-[17px]' : '!text-[16px]'}`}>{({ selectedText }) => selectedText || todas}</Autocomplete.Value>
          {/* HeroUI la pone en absoluto sobre el texto; acá va en la fila, después del valor. */}
          <Autocomplete.Indicator className={`!static !my-0 shrink-0 ${grande ? '!size-5' : '!size-[18px]'}`} />
        </Autocomplete.Trigger>
        <Autocomplete.Popover placement="top start" className="!w-[calc(360px*var(--zoom-interfaz))] !min-w-0 !max-w-[calc(100vw-24px)] p-0">
          <Autocomplete.Filter filter={contains}>
            <div className="border-b border-[var(--linea)] p-2">
              <SearchField autoFocus aria-label={simple ? 'Buscar un tema' : 'Buscar una capa'}>
                <SearchField.Group className="h-[calc(42px*var(--zoom-interfaz))] rounded-xl">
                  <SearchField.SearchIcon className="!size-[calc(18px*var(--zoom-interfaz))]" />
                  <SearchField.Input placeholder={simple ? 'Buscá un tema…' : 'Buscá una capa…'} className="text-[max(16px,calc(16px*var(--zoom-interfaz)))]" />
                  <SearchField.ClearButton className="!size-[calc(22px*var(--zoom-interfaz))] [&_svg]:!size-[calc(16px*var(--zoom-interfaz))]" />
                </SearchField.Group>
              </SearchField>
            </div>
            <ListBox
              aria-label={simple ? 'Dónde mirar' : 'Capa a consultar'}
              className="max-h-[min(calc(420px*var(--zoom-interfaz)),55vh)] overflow-y-auto p-1.5"
              renderEmptyState={() => <p className="p-4 text-center text-[calc(15px*var(--zoom-interfaz))] text-[var(--tinta-3)]">{simple ? 'No hay ningún tema con ese nombre.' : 'Ninguna capa coincide.'}</p>}
            >
              <ListBox.Item id={TODAS} textValue={todas} className={fila}>
                <span className="grid size-[calc(30px*var(--zoom-interfaz))] shrink-0 place-items-center rounded-lg bg-[var(--superficie-3)]"><Stack weight="bold" className="size-[calc(18px*var(--zoom-interfaz))]" /></span>
                <span className="min-w-0 flex-1">
                  {todas}
                  <span className={sub}>
                    {simple ? `Los ${prendidas.length} temas prendidos` : `${prendidas.length} capas · WMS GetFeatureInfo / WFS`}
                  </span>
                </span>
                <ListBox.ItemIndicator className="size-[calc(17px*var(--zoom-interfaz))] [&_svg]:size-full" />
              </ListBox.Item>
              {prendidas.length > 0 && (
                <ListBox.Section>
                  <Header className={encabezado}>{simple ? 'Solo uno de los que se ven' : 'Solo una capa visible'}</Header>
                  {prendidas.map(item)}
                </ListBox.Section>
              )}
              <ListBox.Section>
                <Header className={encabezado}>{simple ? 'Otros temas · se prenden al elegirlos' : 'Capas apagadas · se prenden al elegirlas'}</Header>
                {apagadas.map(item)}
              </ListBox.Section>
            </ListBox>
          </Autocomplete.Filter>
        </Autocomplete.Popover>
      </Autocomplete>
    </div>
  );
}
