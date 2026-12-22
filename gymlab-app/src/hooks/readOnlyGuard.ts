// F148.7: fachada para que componentes UI consulten la guardia única de solo lectura
// sin importar `data/` directamente (frontera de capas).
export {
  guardUserDataWrite,
  isUserDataReadOnly,
} from '@/data/readOnlyGuard'
