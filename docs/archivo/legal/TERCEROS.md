> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Terceros y licencias

GymLab es software propietario (ver `LICENSE` en la raíz del repo). Este archivo
registra qué se incorporó de terceros, con qué licencia y qué **no** se incorporó.

## Incorporado

| Componente | Uso en GymLab | Licencia | Atribución |
|---|---|---|---|
| **MuscleMap** (Melih Colpan) | Geometría SVG del muñeco: 18 músculos, partes inertes y 4 vistas, convertida a TS en `src/lib/body-paths.ts` | MIT | `Copyright (c) 2026 Melih Colpan`; texto completo en Ajustes → Acerca de → «Ver licencia MIT» |
| **Free Exercise DB** | Dataset de ejercicios (semilla muscular por `externalId`) y fotos de ejercicios | Unlicense (dominio público) | Texto en <https://unlicense.org/UNLICENSE>; no exige atribución |

## No incorporado

- **OpenGym** (AGPL-3.0): no se copió código, assets ni datos. Se usó solo como
  especificación de comportamiento (por ejemplo, la regla de progresión de F155.3),
  documentada en la spec correspondiente.
- **MuscleMap**: se tomó únicamente la geometría (MIT). El resto del proyecto
  original no se usa.

## Reglas

- Cualquier dependencia nueva con licencia copyleft fuerte (AGPL/GPL) requiere
  decisión explícita antes de incorporarse: GymLab se distribuye en tiendas como
  software propietario.
- Una dependencia nueva que exija atribución (MIT, BSD, Apache-2.0) debe sumar su
  aviso en Ajustes → Acerca de y en este archivo.
