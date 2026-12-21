// Overlay EN de papers (resumen y puntos clave; solo se carga en las rutas de papers).
import type { AppLanguage } from '@/contracts/language'
import type { Paper } from '@/domain/types'
import { PAPERS_EN } from './papersEn'

export function localizePaper(paper: Paper, lang: AppLanguage): Paper {
  if (lang === 'es') return paper
  const en = PAPERS_EN[paper.slug]
  if (!en) return paper
  return { ...paper, summary: en.summary, keyPoints: en.keyPoints }
}
