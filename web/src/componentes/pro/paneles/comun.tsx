// Piezas compartidas por los paneles del cajón del modo profesional (Datos y Base de
// datos): el armazón con título y bajada, el estilo de los campos y los botones, con la letra grande del profesional.

export function PanelCajon({ titulo, bajada, children, pie }: { titulo: string; bajada: string; children: React.ReactNode; pie?: React.ReactNode }) {
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="px-5 pb-4 pt-[18px] pr-16">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{titulo}</h2>
        <p className="mt-1.5 text-[15px] leading-snug text-[var(--tinta-3)]">{bajada}</p>
      </header>
      <div tabIndex={-1} className="desplazable min-h-0 flex-1 overflow-y-auto border-t border-[var(--linea)] px-5 py-4">
        {children}
      </div>
      {pie && <div className="shrink-0 border-t border-[var(--linea)] px-5 py-3 text-[14px] leading-snug text-[var(--tinta-3)]">{pie}</div>}
    </section>
  );
}

export const campo = 'h-11 w-full rounded-xl bg-[var(--superficie-2)] px-3 text-[16px] text-[var(--tinta)] outline-none placeholder:text-[var(--tinta-3)] focus-visible:shadow-[0_0_0_2px_var(--focus)]';

export function Boton({ children, principal, className = '', ...props }: React.ComponentProps<'button'> & { principal?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[16px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:opacity-50 ${principal
        ? 'bg-[var(--vial-fuerte)] text-white hover:bg-[color-mix(in_srgb,var(--vial-fuerte),#000_18%)]'
        : 'bg-[var(--superficie-2)] text-[var(--tinta)] hover:bg-[var(--superficie-3)]'} ${className}`}
    >
      {children}
    </button>
  );
}

export function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const miles = (n: number, decimales = 0) => n.toLocaleString('es-AR', { maximumFractionDigits: decimales });
