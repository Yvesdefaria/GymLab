// F161 T8b: slot diferido del chip de pulso para la cabecera. Mientras carga no
// pinta nada (sin salto ni flash para quien no tiene reloj) y, si el chunk falla
// o el chip revienta, se apaga en silencio sin tumbar la página de sesión.
import { Component, Suspense, lazy, type ComponentType, type ReactNode } from 'react'

export type LiveHeartRateChipProps = { startedAt: string | null }

const NullChip = () => null

class SilentLiveHeartRateBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(): void {
    // Un fallo del chip de pulso nunca puede romper la sesión activa.
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

export const createLazyLiveHeartRateChip = (
  loader: () => Promise<{ default: ComponentType<LiveHeartRateChipProps> }>,
): ComponentType<LiveHeartRateChipProps> => {
  const LazyChip = lazy(() => loader().catch(() => ({ default: NullChip })))
  const LazyLiveHeartRateChip = ({ startedAt }: LiveHeartRateChipProps) => (
    <SilentLiveHeartRateBoundary>
      <Suspense fallback={null}>
        <LazyChip startedAt={startedAt} />
      </Suspense>
    </SilentLiveHeartRateBoundary>
  )
  return LazyLiveHeartRateChip
}

export const LazyLiveHeartRateChip = createLazyLiveHeartRateChip(() =>
  import('./LiveHeartRateChip').then((m) => ({ default: m.LiveHeartRateChip })),
)
