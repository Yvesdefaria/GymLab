// Overlay EN de guías (contenido largo; solo se carga en las rutas de guías).
import type { AppLanguage } from '@/contracts/language'
import type { Guide } from '@/domain/types'
import { GUIDES_EN } from './guidesEn'

export function localizeGuide(guide: Guide, lang: AppLanguage): Guide {
  if (lang === 'es') return guide
  const en = GUIDES_EN[guide.slug]
  if (!en) return guide
  return {
    ...guide,
    title: en.title,
    summary: en.summary,
    keyPoints: en.keyPoints,
    sections: guide.sections?.map((section, i) => ({
      ...section,
      title: en.sections[i]?.title ?? section.title,
      content: en.sections[i]?.content ?? section.content,
      bullets: en.sections[i]?.bullets ?? section.bullets,
    })),
  }
}
