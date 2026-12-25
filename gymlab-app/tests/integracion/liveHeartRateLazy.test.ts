// Propósito: El código de pulso en vivo no entra al bundle inicial: se carga bajo demanda desde la página de sesión, el cierre, el descarte y el reset, y la importación de copias no trae el dominio de wearables al arranque.
// Cubre: Fase 161 T8b (revisión de arranque) · Ejecutar: npx vitest run tests/integracion/liveHeartRateLazy.test.ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (relative: string): string =>
  readFileSync(join(process.cwd(), 'src', relative), 'utf8')

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('pulso en vivo cargado bajo demanda', () => {
  it('EntrenamientoPage no importa el chip estáticamente; usa el slot diferido con fallback nulo', () => {
    const page = stripComments(read('pages/EntrenamientoPage.tsx'))
    expect(page).not.toMatch(
      /import\s+\{\s*LiveHeartRateChip\s*\}\s+from\s+['"]@\/components\/wearables\/LiveHeartRateChip['"]/,
    )
    expect(page).toContain('LazyLiveHeartRateChip')
    const slot = stripComments(read('components/wearables/LazyLiveHeartRateChip.tsx'))
    expect(slot).toMatch(/import\(\s*['"]\.\/LiveHeartRateChip['"]\s*\)/)
    expect(slot).toMatch(/fallback=\{null\}/)
  })

  it('useFinishWorkout carga el guardado de pulso con import dinámico después de la transacción', () => {
    const hook = stripComments(read('hooks/useFinishWorkout.ts'))
    expect(hook).not.toMatch(
      /import\s+\{[^}]*completeLiveHeartRateWorkout[^}]*\}\s+from\s+['"]@\/data\/liveHeartRateWorkout['"]/,
    )
    expect(hook).toMatch(/import\(\s*['"]@\/data\/liveHeartRateWorkout['"]\s*\)/)
  })

  it('useSessionActions no importa el servicio estáticamente: limpia y carga el descarte con import dinámico', () => {
    const hook = stripComments(read('hooks/activeSession/useSessionActions.ts'))
    expect(hook).not.toMatch(
      /import\s+\{[^}]*liveHeartRateService[^}]*\}\s+from\s+['"]@\/data\/liveHeartRateService['"]/,
    )
    expect(hook).toMatch(/import\(\s*['"]@\/data\/liveHeartRateService['"]\s*\)/)
    expect(hook).toContain('clearLiveHeartRateCaptureStorage')
  })

  it('reset de fábrica carga el desvinculado con import dinámico', () => {
    const reset = stripComments(read('data/maintenance/reset.ts'))
    expect(reset).not.toMatch(
      /import\s+\{[^}]*clearLiveHeartRatePairing[^}]*\}\s+from\s+['"]@\/data\/liveHeartRateBridge['"]/,
    )
    expect(reset).toMatch(/import\(\s*['"]@\/data\/liveHeartRateBridge['"]\s*\)/)
  })

  it('la importación de copias no arrastra el dominio completo de wearables al arranque', () => {
    const importBackup = stripComments(read('data/maintenance/importBackup.ts'))
    expect(importBackup).not.toMatch(/from\s+['"]@\/domain\/wearables['"]/)
    const seeding = stripComments(read('app/seeding.tsx'))
    expect(seeding).not.toMatch(/from\s+['"]@\/data\/backup['"]/)
  })
})
