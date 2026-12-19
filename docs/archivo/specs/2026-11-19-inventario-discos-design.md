> Archivado el 2026-12-18: finalizado / reemplazado por —.

# Inventario de discos (F155.6) — design

- **Fecha:** 2026-11-19
- **Estado:** aprobado (2 decisiones de producto cerradas con el usuario)
- **Origen:** follow-up de F155.4; hoy el faltante se dice en kg porque la app no sabe qué discos tenés.

## Objetivo

Que el desglose de discos use el inventario real del usuario y que, cuando no alcance,
diga **qué discos faltan y cuántos**, en vez de solo «faltan X kg».

## Decisiones aprobadas

| Decisión | Valor |
|---|---|
| Inventario por defecto | **Ninguno**: sin configurar, el mensaje sigue en kg («faltan 1 kg») |
| Modelo de conteo | **Pares por medida** (un par = un disco por lado) |
| Faltante | **Por lado**: «faltan 2×20 kg por lado» |
| Lógica | Una sola función de dominio; componentes solo formatean |

## Contrato de dominio (`src/domain/calculators/plates.ts`)

```ts
export type PlateInventory = Partial<Record<string, number>> // pares por medida (kg → pares)
export interface PlateShortfall { plate: number; pairs: number }

export interface PlateResult {
  barKg: number
  perSide: number[]          // discos por lado con lo que hay (o set estándar si no hay inventario)
  totalLoaded: number
  exact: boolean
  missing: PlateShortfall[]  // pares por lado que faltan; vacío si es exacto, no hay inventario,
                             // o si ni el set estándar cubre el resto
}

platesForWeight(targetKg, barKg = DEFAULT_BAR_KG, available = STANDARD_PLATES, inventory?: PlateInventory)
```

Reglas:

1. **Sin inventario** (`undefined`/`null`): comportamiento actual (greedy con set estándar),
   `missing: []`. El faltante lo sigue diciendo la UI en kg.
2. **Con inventario**: se busca la mejor combinación **que no supere** el objetivo por lado,
   con como máximo los pares declarados de cada medida. No alcanza con greedy: con 2 pares
   de 20 y ninguno de 25/15, 40 kg por lado se arma con 20+20 aunque el greedy pida 25+15.
   Se resuelve con búsqueda acotada (7 medidas, objetivo ≤ 490 kg por lado) y memo.
3. Si la combinación alcanza el objetivo → `exact: true`, `missing: []`.
4. Si no alcanza y el resto es cubrible con el set estándar → `missing` = pares que faltan
   por lado (agrupados, de mayor a menor).
5. Si el resto no es representable ni con el set estándar → `missing: []` y la UI vuelve al
   mensaje en kg (veracidad: no se inventan discos que no existen).
6. `totalLoaded` refleja **lo cargable hoy** (barra + combinación lograda), no el objetivo.

## Ajustes

`AppSettings.plateInventory?: PlateInventory` (sin default: la clave ausente = modo kg).

`components/settings/PlatesSection.tsx`, después de `SeriesSection`:

- Toggle «Inventario de discos»; encendido escribe `{}` (modo discos con todo en 0),
  apagado escribe `undefined` y vuelve al modo kg.
- Con el toggle encendido, una fila por medida del set estándar (25, 20, 15, 10, 5, 2.5, 1.25):
  `NumberField` entero 0–20 con sufijo «pares».
- Descripción: «0 = no tenés ese disco. El faltante se muestra por lado.»

## UI del desglose

`PlateLine` y `PlateCalculatorModal` leen `settings.plateInventory` con `useSettings`
(sin cadena de props) y lo pasan a `platesForWeight`:

- `!exact && missing.length > 0` → «faltan 2×20 kg + 1×5 kg por lado».
- `!exact && missing.length === 0` → mensaje actual en kg.

## i18n (es/en)

- `ajustes.discos`, `ajustes.discosDesc`, `ajustes.discosDe` («Discos de {{peso}} kg»),
  `ajustes.pares` («pares»).
- `workout.faltanDiscos` («faltan {{discos}} por lado»).
- `workout.faltan` (modal: «Faltan»).

## Tests

- Dominio (`tests/unit/domain/calculators/plates.test.ts`, nuevo): sin inventario sin regresión;
  inventario completo → exacto sin missing; combinación alternativa (2×20 resuelve 40/lado);
  faltante por lado cuando no alcanza; resto no representable → `missing: []`; topes respetados.
- Componente (`tests/unit/components/workout/plateLine.test.tsx`): con inventario insuficiente
  muestra «faltan … por lado»; sin inventario muestra kg.
- Ajustes: el toggle enciende/apaga y persiste (`platesSection.test.tsx` si el mock lo permite).

## Fuera de alcance

- Discos en lb y juegos de discos no estándar (el set es el kg estándar).
- Peso de barra configurable por ejercicio (sigue `DEFAULT_BAR_KG = 20`).
- Inventario por ubicación (casa/gimnasio).
