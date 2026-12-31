import { workout } from './workout'
import { stats } from './stats'
import { routines } from './routines'
import { nutrition } from './nutrition'
import { features } from './features'
import { core } from './core'
import { help } from './help'
import { tour } from './tour'
import { link } from './link'

export const es = {
  ...core,
  ...workout,
  ...stats,
  ...routines,
  ...nutrition,
  ...features,
  help,
  tour,
  vinculo: link,
} as const

type DeepStringify<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]>
}

export type EsSchema = DeepStringify<typeof es>
