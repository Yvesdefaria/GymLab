// Baseline de defectos del seed al iniciar F114 (2026-11-15).
// Es un ratchet: al corregir una rutina se quita su entrada; al cierre debe quedar vacio.
export const SEED_QUALITY_BASELINE: readonly string[] = [
  "combo:general|principiante|2:titulo:13,61",
  "equip:r10:barra",
  "equip:r28:maquina",
  "equip:r40:maquina",
  "equip:r41:barra+maquina",
  "meta:r1:desc-6-vs-3",
  "name:r11:d0:triceps",
  "name:r28:d0:hombro",
  "name:r28:d1:biceps",
  "name:r40:d0:hombro",
  "name:r40:d1:biceps",
  "name:r41:d0:hombro+triceps",
  "name:r41:d1:biceps",
  "name:r41:d3:full(legs)",
  "numbers:r15:d1:e36",
  "size:r26:d1:2",
  "size:r26:d2:3",
  "size:r28:d0:2",
  "size:r28:d2:3",
  "size:r40:d0:2",
  "size:r40:d2:3"
]
