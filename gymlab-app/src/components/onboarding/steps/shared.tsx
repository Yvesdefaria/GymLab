// Piezas visuales compartidas por los pasos de onboarding (F144.8).
import type { ReactNode } from 'react'

// Título + una línea de contexto. El shell ya puso el progreso arriba.
export const StepHeading = ({ title, subtitle }: { title: string; subtitle: string }) => (
  <div>
    <h1 className="font-display text-3xl font-light leading-tight tracking-tight text-fg">{title}</h1>
    <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p>
  </div>
)

// Fila hairline de opción única con radio visual. aria-pressed mantiene el
// contrato simple de botón; el grupo se anuncia con role="group".
export const ChoiceRow = ({
  selected,
  onSelect,
  children,
  hint,
}: {
  selected: boolean
  onSelect: () => void
  children: ReactNode
  hint?: string
}) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onSelect}
    className="flex min-h-14 w-full items-center gap-3 border-b border-border/30 py-3 text-left text-[15px] text-fg transition-colors last:border-b-0"
  >
    <span
      aria-hidden
      className={`grid size-5 shrink-0 place-items-center rounded-full border ${
        selected ? 'border-cta' : 'border-border'
      }`}
    >
      {selected && <span className="size-2.5 rounded-full bg-cta" />}
    </span>
    <span className="min-w-0 flex-1">{children}</span>
    {hint && <span className="shrink-0 text-[10px] tracking-wide text-muted">{hint}</span>}
  </button>
)

export const ChoiceGroup = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className="mt-2">
    {children}
  </div>
)

// Segmentado compacto para valores cortos (días, duración, cardio, unidades).
export const Segmented = <T extends number | string>({
  label,
  options,
  value,
  onChange,
  format = (item) => String(item),
}: {
  label: string
  options: readonly T[]
  value: T | ''
  onChange: (value: T) => void
  format?: (value: T) => string
}) => (
  <div role="group" aria-label={label} className="mt-2 flex gap-1.5">
    {options.map((option) => {
      const selected = option === value
      return (
        <button
          key={String(option)}
          type="button"
          aria-pressed={selected}
          onClick={() => onChange(option)}
          className={`min-h-11 flex-1 rounded-lg border px-2 text-[13px] tabular-nums transition-colors ${
            selected
              ? 'border-cta bg-cta/10 font-semibold text-gold-bright'
              : 'border-border text-muted'
          }`}
        >
          {format(option)}
        </button>
      )
    })}
  </div>
)

export const Kicker = ({ children }: { children: ReactNode }) => (
  <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{children}</p>
)

export const fieldClass =
  'mt-2 h-11 w-full border-b border-border/60 bg-transparent px-0 text-sm text-fg placeholder:text-muted focus:border-cta focus:outline-none'
