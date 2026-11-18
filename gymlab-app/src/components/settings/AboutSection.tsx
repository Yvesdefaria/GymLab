// Acerca de (F156.4): créditos de terceros. El texto MIT se copia verbatim y sin
// traducir porque la licencia exige incluir el aviso de copyright y permiso.
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { SectionLabel, settingsGroupClass, settingsRowClass } from './SettingsUI'

// MIT de MuscleMap (github.com/melihcolpan/MuscleMap): de ahí sale la geometría del muñeco.
const MUSCLEMAP_MIT = `MIT License

Copyright (c) 2026 Melih Colpan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`

const linkClass = 'inline-flex min-h-11 shrink-0 items-center text-[11px] font-semibold text-gold-bright'

export const AboutSection = () => {
  const { t } = useTranslation()

  return (
    <section className={settingsGroupClass} data-testid="about-section">
      <SectionLabel>{t('ajustes.acercaDe')}</SectionLabel>

      <div className={settingsRowClass}>
        <span className="min-w-0 text-sm text-fg">{t('ajustes.mapaMuscular')}</span>
        <a
          href="https://github.com/melihcolpan/MuscleMap"
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          MIT
        </a>
      </div>

      <details className="group border-t border-border/30">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 text-sm text-gold-bright">
          {t('ajustes.licenciaMit')}
          <ChevronDown
            className="ml-auto size-4 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden
          />
        </summary>
        <pre className="whitespace-pre-wrap pb-2 text-[10.5px] leading-relaxed text-muted">
          {MUSCLEMAP_MIT}
        </pre>
      </details>

      <div className={`${settingsRowClass} border-t border-border/30`}>
        <span className="min-w-0 text-sm text-fg">{t('ajustes.catalogoEjercicios')}</span>
        <a
          href="https://unlicense.org/UNLICENSE"
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          {t('ajustes.unlicense')}
        </a>
      </div>
    </section>
  )
}
