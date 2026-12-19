---
name: GymLab App
description: Sistema de diseño único y verificado de GymLab — identidad Iron Lab compuesta en Nocturno Minimal.
colors:
  bg: "#121214"
  bg-elevated: "#242422"
  fg: "#f8fafc"
  gold: "#d9b384"
  gold-bright: "#fdddb4"
  cta-deep: "#b99050"
  border: "#3a352b"
  muted: "#a39b8c"
  success: "#22c55e"
  warning: "#f59e0b"
  danger: "#ef4444"
  info: "#3b82f6"
typography:
  display:
    fontFamily: "Oswald, sans-serif"
    fontWeight: 300
    fontSize: "clamp(1.75rem, 8vw, 3.25rem)"
    lineHeight: 0.95
    letterSpacing: "0.02em"
  title:
    fontFamily: "Oswald, sans-serif"
    fontWeight: 500
    fontSize: "24px"
    lineHeight: 1.15
    letterSpacing: "0.02em"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontWeight: 400
    fontSize: "16px"
    lineHeight: 1.5
  eyebrow:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontWeight: 600
    fontSize: "10px"
    textTransform: "uppercase"
    letterSpacing: "0.2em"
---

# GymLab — Sistema de diseño

> **Este es el ÚNICO documento de diseño de la app.** Si algo no está acá, no es pauta: es deuda.
>
> - `docs/archivo/design/NOCTURNO-MINIMAL.md` y `docs/archivo/design/README.md` son **punteros** a este archivo
>   (se conservan solo porque specs y planes históricos los referencian).
> - `docs/diseno.md` (este archivo) reemplaza a todos. No crear otro documento de diseño.
>
> **Verificado contra el código el 2026-12-07** sobre `src/**` (724 archivos, `grep` sobre `.tsx/.ts`)
> y el cierre de la fase 132 (2026-10-26, 42 rutas + TabBar). Los números de uso citados acá son
> conteos reales, no estimaciones. Al final está el comando para re-verificar.

---

## 1. Qué es GymLab visualmente

**Marca: «The Iron Lab».** Un gimnasio-laboratorio oscuro: superficies casi negras, **un único acento
metálico cálido** (dorado por defecto) y números que se leen como instrumentos de precisión. La
interfaz retrocede para que las cifras del atleta carguen el peso visual.

**Composición: «Nocturno Minimal».** Es la expresión **vigente** y la que se replica en toda pantalla
nueva: **hairline en vez de tarjeta, un solo héroe por pantalla, Oswald liviano, aire**.

La identidad (color, fuentes, textura) viene del Iron Lab. La estructura de pantalla es Nocturno
Minimal. No son dos estilos alternativos: son marca + composición.

**Prueba de que está implementado:** la fase 132 cerró el **2026-10-26** con las **42 rutas** y la
TabBar migradas, **0 apariciones** de `.panel-light` / `.panel-chart` / `.panel-hero` en pantallas.

---

## 2. Principios (no negociables)

1. **Un solo héroe por pantalla.** Un anillo, un número grande o un título grande. Una acción
   primaria. Si hay un segundo dato importante, va en fila o barra — nunca en un segundo anillo.
2. **Hairline en vez de tarjeta.** El separador por defecto es `border-t border-border/40`
   (133 usos en el código). Si el borde es lo primero que se ve, está demasiado fuerte.
3. **Un acento con significado.** Dorado = progreso/marca. Verde = meta/PR/cumplido. Rojo = error.
   Nada más compite.
4. **Círculos = progreso o logro.** Anillo del héroe, celdas de calendario, medallas, discos de
   días cumplidos. No son decoración.
5. **Aire y ritmo vertical.** 16 px lateral, 20–28 px entre secciones, 12–16 px dentro de un bloque.
   El scroll es parte del diseño: no se comprime la tipografía para que entre más.
6. **Honestidad del dato.** Sin datos se dice; una estimación se etiqueta; los meses futuros y las
   horas sin datos quedan **vacíos**, no en cero.
7. **Solo los overlays flotan.** Sheets y modales llevan sombra ambiental; las secciones de contenido
   nunca.
8. **Un CTA primario por vista.** El resto es outline / accent / ghost.
9. **Todo número vivo usa `tabular-nums`** (138 usos) para que los dígitos no bailen.

---

## 3. Color

### 3.1 Tokens base (paleta `gold` + tema `night`)

Los tokens viven en `src/index.css` (`@theme`). **Nunca hardcodear hex en componentes**: las 6 paletas
× 2 temas dependen de estas variables.

| Variable | Valor | Rol |
|---|---|---|
| `--color-bg` | `#121214` | Fondo |
| `--color-bg-elevated` | `#242422` | Superficie elevada (inputs, sheets, hover) |
| `--color-fg` | `#f8fafc` | Texto principal |
| `--color-accent` | `#d9b384` | Acento |
| `--color-accent-soft` | `#fdddb4` | Acento claro (links, chips) |
| `--color-gold` | `#d9b384` | Alias del acento |
| `--color-gold-bright` | `#fdddb4` | Tope del gradiente |
| `--color-cta` | `#d9b384` | Acción, anillo, foco |
| `--color-cta-deep` | `#b99050` | Fondo del gradiente |
| `--color-success` | `#22c55e` | Logro / PR / cumplido |
| `--color-warning` | `#f59e0b` | Aviso |
| `--color-danger` | `#ef4444` | Error / destructivo |
| `--color-info` | `#3b82f6` | Informativo |
| `--color-border` | `#3a352b` | Bordes y divisores |
| `--color-muted` | `#a39b8c` | Texto secundario |
| `--color-on-gold` | `#121214` | Texto sobre CTA |

### 3.2 Paletas (noche)

Cada paleta retoca **solo** la familia del acento y los neutros. Los semánticos cambian únicamente por
tema (y `gray` los desatura).

| Paleta | accent / cta | accent-soft | cta-deep | border | muted | on-gold | bg-elevated |
|---|---|---|---|---|---|---|---|
| `gold` | `#d9b384` | `#fdddb4` | `#b99050` | `#3a352b` | `#a39b8c` | `#121214` | `#242422` |
| `energy` | `#a3e635` | `#d9f99d` | `#84cc16` | `#39402b` | `#a3a08c` | `#121214` | `#242420` |
| `crimson` | `#e5484d` | `#ffb3b6` | `#c03035` | `#3a2f2d` | `#a38f8c` | `#ffffff` | `#242221` |
| `electric` | `#38bdf8` | `#bae6fd` | `#0284c7` | `#2b3a40` | `#8ca3a3` | `#0b1120` | `#212426` |
| `violet` | `#a78bfa` | `#ddd6fe` | `#8b5cf6` | `#372f40` | `#9c8ca3` | `#ffffff` | `#232124` |
| `gray` | `#b9b9bf` | `#e4e4e7` | `#8a8a92` | `#2e2e32` | `#9a9aa0` | `#0f0f11` | `#1c1c1f` |

`gray` en noche además desatura los semánticos: `success #7d9c85`, `warning #c4a24e`,
`danger #b06a6a`, `info #7c8f9c`.

### 3.3 Paletas (día)

| Paleta | bg | bg-elevated | fg | accent / cta | accent-soft | cta-deep | border | muted |
|---|---|---|---|---|---|---|---|---|
| `gold` | `#ffffff` | `#f5f3ee` | `#17171a` | `#7a4f10` | `#8a6620` | `#5f4308` | `#e3dacb` | `#6b6455` |
| `energy` | `#ffffff` | `#f4f5ed` | `#17171a` | `#4d7c0f` | `#3f6212` | `#3f6212` | `#dfe6ca` | `#5f6b4d` |
| `crimson` | `#ffffff` | `#f7efef` | `#17171a` | `#b91c1c` | `#7f1d1d` | `#7f1d1d` | `#e6cece` | `#6b5656` |
| `electric` | `#ffffff` | `#eff4f6` | `#17171a` | `#0369a1` | `#075985` | `#075985` | `#cce0e8` | `#556b70` |
| `violet` | `#ffffff` | `#f6effa` | `#17171a` | `#6d28d9` | `#5b21b6` | `#5b21b6` | `#ddd0ea` | `#6b576b` |
| `gray` | `#fafafa` | `#f0f0f1` | `#17171a` | `#6b6b70` | `#4a4a4f` | `#525257` | `#dedee0` | `#6e6e72` |

Semánticos en día: `success #15803d`, `warning #b45309`, `danger #b91c1c`, `info #1d4ed8`.
`gray` en día: `success #4e7a5a`, `warning #9a7d3a`, `danger #a03f3f`, `info #4a6a80`.

> El acento **se oscurece en día** a propósito. El dorado brillante **no** se usa como texto sobre
> blanco: en día se usa `--color-accent` (oscuro).

### 3.4 Swatches del selector de paleta

`gold #d9b384` · `energy #a3e635` · `crimson #e5484d` · `electric #38bdf8` ·
`violet #a78bfa` · `gray #a3a3ab`

### 3.5 Aplicación del tema (anti-flash)

Dos atributos en `<html>`: `data-theme` (`night` | `day`) y `data-palette` (las 6). Se setean en un
script inline **antes del primer paint**, leyendo `localStorage`:

```js
(function () {
  var root = document.documentElement
  var palettes = ['gold', 'energy', 'crimson', 'electric', 'violet', 'gray']
  var savedPalette = localStorage.getItem('gymlab.palette')
  root.dataset.palette = palettes.indexOf(savedPalette) !== -1 ? savedPalette : 'gold'
  root.dataset.theme = localStorage.getItem('gymlab.theme') === 'day' ? 'day' : 'night'
})()
```

Claves persistidas: `gymlab.theme`, `gymlab.palette`. `<meta name="theme-color">` arranca en
`#D9B384` y se sincroniza en runtime con `--color-cta`.

---

## 4. Tipografía

### 4.1 Familias

| Rol | Familia | Pesos | Archivos |
|---|---|---|---|
| Display | **Oswald** | 500 / 600 / 700 | `public/fonts/oswald-{500,600,700}.woff2` |
| Body | **Barlow** | 400 / 500 / 600 / 700 | `public/fonts/barlow-{400,500,600,700}.woff2` |

Self-hosted, subset latin, `font-display: swap`. La app es offline-first: **no** se depende de Google
Fonts en runtime.

```css
--font-display: 'Oswald', sans-serif;
--font-body: 'Barlow', system-ui, sans-serif;
```

### 4.2 Escala

| Rol | Fuente | Peso | Tamaño | Line-height | Tracking |
|---|---|---|---|---|---|
| Cifra héroe | Oswald | **300** | `clamp(1.75rem, 8vw, 3.25rem)` | 0.95 | 0.02em |
| Headline | Oswald | 400–500 | `clamp(1.5rem, 6vw, 2.25rem)` | 1 | 0.02em |
| Título de página | Oswald | 500 | 24 px (`text-2xl`) | 1.15 | `tracking-wide` |
| Cuerpo | Barlow | 400 | 16 px | 1.5 | — |
| Cuerpo secundario | Barlow | 400 | 13–15 px | relaxed | — |
| Label / botón | Barlow | 600 | 12–13 px | — | 0.08em |
| Eyebrow / kicker | Barlow | 600 | 10 px | — | 0.2em, MAYÚSCULAS |

`h1–h4` usan `--font-display`, peso 600 por CSS base; en pantalla se ajusta con clases.

### 4.3 Microtipografía — la firma real

Conteos verificados de tamaños arbitrarios en `.tsx`:

| Tamaño | Usos | Para qué |
|---|---|---|
| `text-[10px]` | **191** | Eyebrows, metas, subtítulos, labels de sección |
| `text-[9px]` | 73 | Meta de eje, leyendas, calendario |
| `text-[11px]` | 59 | Chips, meta de héroe |
| `text-[9.5px]` | 30 | Ayuda de campo |
| `text-[8px]` | 28 | Leyendas mínimas, unidades |
| `text-[0.65rem]` | 24 | `.kicker` |
| `text-[13px]` | 20 | Botón `sm` |

**Peso real de Oswald:** `font-light` (300) aparece **66 veces** junto a `font-display`; `semibold`
21, `normal` 16, `bold` 14, `medium` 10. O sea: **la cifra grande va liviana**; la negrita es la
excepción, no la regla.

**La jerarquía se construye con peso + color + tracking, no con tamaño.** Si una pantalla usa 16/18/20
px para todo, dejó de ser GymLab.

### 4.4 Reglas

- **The Numbers Rule.** Toda cifra viva: Oswald + `font-variant-numeric: tabular-nums`.
- **The Kicker Rule.** Un heading se reconoce por peso y tono antes que por tamaño.
- **Regla de los dos pesos.** Máximo dos pesos de Oswald por sección. Cifra 300, título 400–500.
- `.stat-value` (700) y la clase `.chip` **existen en CSS pero no se usan**: son legado del Iron Lab.
  No las uses en pantallas nuevas.

---

## 5. Espaciado, radios, sombras

| Token | Valor | Uso |
|---|---|---|
| Padding de página | 16 px (`px-4`) | Lateral universal |
| Gap entre secciones | 20–28 px (`space-y-5` / `space-y-7`) | Ritmo vertical |
| Padding interno | 12–16 px | Filas, sheets |
| Grid base | 8 pt | Gaps nunca < 8 px |
| Radio input | 8 px (`rounded-lg`) | Campos |
| Radio control | 12 px (`rounded-xl`) | Botón `sm`, tiles de calculadora |
| Radio botón md/lg | 16 px (`rounded-2xl`) | CTA |
| Radio overlay | 20 px (1.25rem) | `panel-floating` |
| Radio sheet | 24 px arriba (`rounded-t-3xl`) | Bottom sheets |
| Radio pill | 9999 px | Chips, círculos |
| Touch target | ≥ 44 px | `min-h-11` (49 usos), `size-11` (35 usos) |

**Sombras.** En Nocturno Minimal casi no hay: `shadow-*` aparece **12 veces** en todo el código.

| Nombre | Valor | Uso |
|---|---|---|
| sheet | `0 -24px 60px rgba(0,0,0,.6)` | Bottom sheet |
| botón primario | `shadow-lg shadow-cta/20` | CTA |
| panel-floating | `inset 0 1px 0` blanco 7 % + `0 24px 48px -20px rgb(0 0 0 / .75)` | Overlays con `.panel-floating` |

Prohibidos: glows decorativos y sombras duras en secciones.

---

## 6. Superficies

### 6.1 Default: hairline

```html
<section class="border-t border-border/40 pt-4">
  <h2 class="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">SECCIÓN</h2>
  <!-- contenido -->
</section>
```

Evidencia de que es el default: **133** usos de `border-t border-border/40`, **63** de
`border-b border-border/40` y **9** de `divide-border/40`. `bg-bg-elevated` aparece **74 veces**, y
solo para inputs, sheets y hover.

### 6.2 Tarjetas sancionadas (las únicas)

| Superficie | Receta | Dónde |
|---|---|---|
| Tarjeta editorial de rutina | `routine-card rounded-2xl border bg-bg-elevated` (+ portada + scrim) | `RoutineCard` (5 usos) |
| Héroe de rutina | `rounded-2xl border border-border/55 bg-bg-elevated` | `RoutineHero` |
| Tile de calculadora | `rounded-xl border border-border/40 bg-bg-elevated/20` | `CalculatorCard` |
| Estado vacío | `rounded-2xl border border-dashed` (`border-gold/40` o `border-border`) + `bg-bg-elevated/50` | `EmptyState` |
| Toast / aviso | `rounded-2xl border border-gold/60 bg-bg-elevated` | `UndoToast`, `EmptyDayToast`, `InstallBanner`, `SectionTipHost` |
| Cardio en sesión | `rounded-2xl border border-border bg-bg-elevated` | `CardioTracker` |
| Slot de captura / wearable | borde punteado | `ProgressPhotosCapture`, `WearableSyncView` |

Reglas: **borde `border-border`, nunca dorado**, salvo toasts (acento) y sheets (`gold/25` en el
borde superior). Nada de grillas 2×2 de tarjetas.

### 6.3 Sheets

```html
<div class="fixed inset-0 z-[120] flex items-end justify-center bg-black/60">
  <div role="dialog" aria-modal="true"
       class="w-full max-w-md rounded-t-3xl border-t border-gold/25 bg-bg px-4 pt-2.5
              pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-24px_60px_rgba(0,0,0,0.6)]">
    <div class="mx-auto mb-3 h-1 w-10 rounded-full bg-fg/20"></div>
    <h2 class="font-display text-xl font-normal tracking-wide text-fg">Título</h2>
    <p class="mt-1 text-[10px] text-muted">Subtítulo</p>
  </div>
</div>
```

Variante con superficie: `panel-floating w-full max-w-md rounded-t-3xl p-5 sm:rounded-3xl`
(**8 usos, todos sheets**). Foco inicial en el panel, Escape cierra, backdrop `bg-black/60`.

**Nunca modal centrado en mobile.**

### 6.4 Clases legadas (existen en `index.css`, NO usar)

| Clase | Estado real |
|---|---|
| `.panel` | **1 uso**: `ExercisePickerRow`. Migrar a hairline en la próxima pasada |
| `.panel-light` | 0 usos |
| `.panel-hero` | 0 usos |
| `.panel-chart` | 0 usos (su rol lo cumple `ChartCard` minimal) |
| `.panel-elevated` | 0 usos |
| `.hero-atmosphere` | 0 usos (la reemplazó `home-hero`) |
| `.gold-border-glow` | 0 usos |
| `.chip` | 0 usos (los chips son `Chip` / `FilterChip` con Tailwind) |
| `.stat-value` | 0 usos |

`ChartCard` conserva una variante `panel` con gradiente dorado que **hoy no se renderiza en ninguna
pantalla**: todos sus consumidores cuelgan de `ChartCardVariantProvider variant="minimal"`
(`EstadisticasPage`, `GrasaCorporalPage`, `MedidasCorporalesPage`) o pasan `variant="minimal"`
(`E1rmChart` en la ficha de ejercicio). Es la rama muerta más grande del sistema.

---

## 7. Componentes

### 7.1 Botones (`ui/Button.tsx`)

Base: `inline-flex select-none items-center justify-center font-medium transition-all
disabled:pointer-events-none disabled:opacity-50`.

| Variante | Clases |
|---|---|
| `primary` | `gold-gradient font-display font-semibold text-on-gold shadow-lg shadow-cta/20 active:scale-[0.98]` |
| `flat` | `bg-cta font-display font-semibold text-on-gold active:scale-[0.98]` |
| `outline` | `border border-border bg-bg text-fg hover:border-cta hover:text-accent-soft` |
| `accent` | `border border-cta bg-cta/15 text-accent-soft hover:bg-cta/25` |
| `ghost` | `text-muted hover:text-accent-soft` |
| `danger` | `bg-danger font-display font-semibold text-white shadow-lg shadow-danger/20 active:scale-[0.98]` |

| Tamaño | Clases | Alto |
|---|---|---|
| `sm` | `min-h-[44px] gap-1.5 rounded-xl px-3.5 text-sm` | 44 px |
| `md` | `min-h-[52px] gap-2 rounded-2xl px-5 text-base` | 52 px |
| `lg` | `min-h-[56px] gap-2 rounded-2xl px-6 text-lg` | 56 px |

**Un `primary` por vista.** El héroe del home usa `flat` `sm` para no competir.

### 7.2 Chips (`ui/Chip.tsx`, `ui/FilterChips.tsx`)

`inline-flex min-h-11 shrink-0 items-center rounded-full border px-3 text-xs font-medium`.

- Activo: `border-cta bg-cta/20 text-accent-soft` + `aria-pressed="true"`.
- Inactivo: `border-border text-muted hover:border-cta hover:text-accent-soft`.
- Píldoras de rango/objetivo usan `border-gold/50 bg-gold/10 text-gold-bright` cuando están activas.

### 7.3 Header de página (`layout/AppHeader.tsx`)

```html
<header class="sticky top-0 z-40 border-b border-border/60 bg-bg/90 px-4 pb-3
               pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md"
        style="height:var(--app-header-h)">
  <div class="flex min-h-[3.5rem] items-center justify-between gap-3">
    <div class="min-w-0 flex-1">
      <p class="truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">KICKER</p>
      <h1 class="truncate font-display text-2xl font-bold tracking-wide text-fg">Título</h1>
      <p class="mt-0.5 truncate text-sm text-muted">Subtítulo</p>
    </div>
    <div class="shrink-0"><!-- acciones --></div>
  </div>
</header>
```

Altura: `--app-header-h: calc(max(0.75rem, env(safe-area-inset-top)) + 4.25rem)`.
Acción secundaria: `⋯` redondo `size-11`, `text-muted`, sin fondo.

> **Residuo:** el `h1` usa `font-bold` (700). El canon pide 400–500. No lo copies en pantallas nuevas.

### 7.4 Tab bar (`layout/TabBar.tsx`)

- Contenedor: `fixed inset-x-0 bottom-0 z-50 border-t border-border/40 bg-bg/95 backdrop-blur-md
  pb-[env(safe-area-inset-bottom)]`.
- Item: `min-h-[56px] flex-col items-center justify-center gap-1`,
  `text-[0.5625rem] font-semibold uppercase leading-none tracking-[0.14em]`.
- Activo: `text-cta` + regla `absolute -top-px h-0.5 w-6 rounded-full bg-cta`.
- Iconos lucide **21 px**, `strokeWidth={2}`.
- 4 tabs: Entrenar · Rutinas · Estadísticas · Más.

### 7.5 Ring de progreso (`ui/ProgressRing.tsx`)

- SVG con track `text-border` y fill `text-cta`, `strokeLinecap="round"`, `-rotate-90`.
- Default `size=88 stroke=8`; héroe del home `size=58 stroke=3.5`.
- `transition-[stroke-dashoffset] duration-300`.
- Centro: `font-display font-bold text-accent` (el héroe usa `font-light text-fg`).
- `role="progressbar"` + `aria-valuenow/min/max/label`.
- **Uno por pantalla.**

### 7.6 Filas hairline (patrón dominante)

```html
<!-- Ajustes: grupo + fila -->
<section class="border-t border-border/40 pb-1 pt-3">
  <h2 class="text-[10px] font-semibold uppercase leading-5 tracking-[0.2em] text-muted">APARIENCIA</h2>
  <div class="flex min-h-11 items-center justify-between gap-3 py-1.5 text-sm text-fg">
    <p>Tema</p>
    <select class="h-11 bg-transparent text-right text-sm text-fg">…</select>
  </div>
</section>

<!-- Acción con icono en círculo tenue -->
<button class="flex w-full items-center gap-3 border-t border-border/40 py-3 text-left first:border-t-0">
  <span class="flex size-9 items-center justify-center rounded-full bg-gold/10 text-gold"><!-- icono --></span>
  <span class="min-w-0 flex-1">
    <span class="block text-xs font-medium text-fg">Título</span>
    <span class="block text-[9px] text-muted">Subtítulo</span>
  </span>
  <span class="text-muted"><!-- chevron --></span>
</button>
```

### 7.7 Stat row (3 columnas)

```html
<div class="grid grid-cols-3 divide-x divide-border/40 border-y border-border/40 py-3 text-center">
  <div class="px-2">
    <strong class="block font-display text-2xl font-light tabular-nums text-fg">8.200</strong>
    <span class="text-[8px] uppercase tracking-[0.12em] text-muted">kg volumen</span>
  </div>
</div>
```

Máximo 3 columnas. Una cuarta métrica va en fila aparte o se elimina.

### 7.8 Héroe con foto (`home-hero`)

- Alto `21.25rem` (18 rem en landscape), `overflow:hidden`, hairline inferior.
- Imagen `object-fit:cover; object-position:center 35%; filter:grayscale(.55) brightness(.48) contrast(1.05)`.
- Velo: `linear-gradient(180deg, bg 16 % → bg 52 % @46 % → bg 100 %)`.
- Día: imagen a `opacity .2`, `grayscale(.35) brightness(1.05)`, velo 42/74/100.
- Contenido abajo: kicker dorado, título Oswald 300 `2.6rem leading-[0.98]`, grupos
  `text-[11px] tracking-[0.06em] text-fg/70`, CTA `flat` `sm`, anillo 58 px a la derecha.
- Es la **única** superficie fotográfica de la app. Cualquier foto nueva debe pasar el test del metal
  raro.

### 7.9 Inputs y campos

- Alto 44 px, radio 8 px, `border-border` sobre `bg`, texto `fg`.
- Foco: borde → cta; `:focus-visible` outline 2 px cta con offset 2 px.
- Spinners de `input[type=number]` ocultos.
- Error: `role="alert"` + `text-danger`.
- En Ajustes el campo pierde la caja: `border-0 border-b border-border/50 bg-transparent`,
  alineado a la derecha, `tabular-nums`.

### 7.10 Toggle

`role="switch"`, área 44×48. Track `h-7 w-12 rounded-full`, activo `bg-cta`, inactivo `bg-border`.
Knob `size-5 rounded-full`, activo `left-6 bg-bg`, inactivo `left-1 bg-muted`.

### 7.11 Tabs internos (`ui/TabNav.tsx`)

- Lista `flex gap-1 overflow-x-auto border-b border-border/40`; item `min-h-[44px] px-3 text-sm font-medium`.
- Activo `text-accent-soft`; inactivo `text-muted hover:text-fg`.
- Indicador `absolute bottom-0 h-0.5 rounded-full bg-cta transition-transform duration-200`.
- Variante `compact` (Estadísticas): `px-2 text-[10px] tracking-[0.04em]`, activo `text-gold-bright`.

### 7.12 Gráficos

- **Sin grilla, sin eje Y, eje X con 5–7 marcas.**
- Área con gradiente del acento **42 % → 0 %**.
- Meta punteada (`strokeDasharray="5 5"`, opacidad .5).
- Un solo punto destacado (último o pico).
- Alturas: `220` área / `240` barra / `200` donut en móvil; **`110/110/160`** en Stats y pantallas
  con `ChartCard` minimal.
- Eje Y `width: 36`; ticks `muted` 11 px.
- Tooltip: `bg-elevated` al 85 %, borde `gold 25 % + border`, radio 12 px, 13 px, `blur(8px)`.
- Sin leyenda si hay una sola serie.
- Datos futuros: se omiten, no se dibujan como cero.
- La clase `.stats-minimal` oculta grilla, eje Y y labels de Recharts (1 uso: Estadísticas).

### 7.13 Medallas

- Forma por tier: `iron` rect, `bronze` penta, `silver` hexa, `gold` octa, `platinum` circle.
- Metales (d / m / l / hi):

| Tier | d | m | l | hi |
|---|---|---|---|---|
| iron | `#26262a` | `#55565a` | `#8b8b8e` | `#adadb0` |
| bronze | `#5f2a0d` | `#cc6a2c` | `#f2a35e` | `#ffd3a2` |
| silver | `#5c6875` | `#b3c0ce` | `#f0f5fb` | `#ffffff` |
| gold | `#7a5207` | `#e2b52c` | `#ffe37c` | `#fff9c8` |
| platinum | `#0d3f39` | `#2f8f81` | `#6fd6c5` | `#b4ece3` |

- Cinta base `#7a241c` / `#c06050` / `#2a0b09`, franja `#d9b384`. Bloqueada: grises
  `#23262a…#07080a`.
- Todo SVG, sin imágenes ni emojis.

---

## 8. Layout y responsive

- Shell: `mx-auto flex min-h-dvh w-full max-w-lg md:max-w-3xl flex-col bg-bg overflow-x-clip`.
  - `max-w-lg` = 512 px, `md:max-w-3xl` = 768 px. Tablet probada: 768 portrait / 1024 landscape.
  - En ≥ 769 px aparecen dos degradados laterales del CTA al 11 % y dos líneas verticales de 1 px
    (`.app-shell-frame`) para que los bordes no queden planos.
- `main`: `flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))]`.
- Padding lateral 16 px; secciones `space-y-5/7`.
- Safe areas iOS en header, tab bar y sheets.
- Fondo: tres radiales del CTA (9 % / 6 % / 5 %) sobre `bg`, más `.app-grain` (SVG `feTurbulence`
  160×160, `opacity .05`, `z-70`, `pointer-events:none`).
- Formato día/noche × 6 paletas son ortogonales: cualquier componente debe verse bien en las 12.

---

## 9. Color semántico y paleta de datos

### 9.1 Semántica

| Rol | Color | Regla |
|---|---|---|
| Progreso / marca | `--color-cta` | Anillo, barra, punto de hoy, foco |
| Logro / PR / meta | `--color-success` | **Exclusivo**: nunca «progreso» genérico |
| Error / destructivo | `--color-danger` | — |
| Aviso | `--color-warning` | — |
| Informativo | `--color-info` | — |

El verde no se usa para grupos musculares, categorías ni series. Pierna va en teal justamente para no
robarle el significado.

### 9.2 Paleta categórica de datos

Solo marcas pequeñas (puntos 5–7 px, barras ≤ 6 px, líneas 1–2 px, badges, swatches).

| Token | Noche | Día | Uso |
|---|---|---|---|
| `--color-data-chest` | `#e07a5f` | `#c9654f` | Pecho |
| `--color-data-back` | `#5b8fb9` | `#3f7ea6` | Espalda |
| `--color-data-legs` | `#4fa8a0` | `#2f8c85` | Pierna |
| `--color-data-shoulders` | `#c98a3d` | `#b7792f` | Hombro |
| `--color-data-arms` | `#a78bfa` | `#7c5ce0` | Brazo |
| `--color-data-core` | `#d98cb3` | `#c05c86` | Core |
| `--color-data-cardio` | `#5ba8d6` | `#2e8fb5` | Cardio / IMC |
| `--color-data-fat` | `#e0a458` | `#c07a2e` | Grasa corporal |
| `--color-data-rest` | `#8a8f98` | `#6b7280` | Resto |

Reglas: máximo 3–4 colores por viewport; siempre con etiqueta o valor; si sacás el color, la pantalla
sigue funcionando.

### 9.3 Paleta de gráficos (orden fijo)

`accent` · `success` · `#3b82f6` · `#a855f7` · `danger` · `#eab308` · `#14b8a6` · `#ec4899` ·
`accent −15 % luminosidad`.

---

## 10. Movimiento

| Movimiento | Duración | Curva |
|---|---|---|
| `.animate-page-in` | 320 ms | `cubic-bezier(.22,.8,.32,1)`, `translateY(10px)→0` |
| `.reveal-1..5` | 400 ms | delays 50→250 ms |
| `.stagger-fade-1..8` | 300 ms | delays 30→240 ms |
| Cambio de tab | 200–240 ms | `outCubic`, slide ±24 px |
| `.animate-pop` | 300 ms | `scale .4 → 1.25 → 1` |
| `.animate-row-flash` | 800 ms | verde 25 % → transparente |
| `.animate-timer-peak` | 800 ms ∞ | `opacity 1 → .4 → 1` |
| anime.js default | 300 ms | `outCubic`; stagger 40–50 ms |
| Confeti | 900 ms | 28 piezas, stagger ~13 ms |

Curvas preferidas: `ease-out`, `cubic-bezier(.22, 1, .36, 1)`. **Sin rebotes.**
`prefers-reduced-motion: reduce` desactiva todas las animaciones y los helpers aplican el estado
final (nunca dejan un elemento invisible).

---

## 11. Iconografía

- **lucide-react** exclusivamente. **Nunca emojis como iconos.**
- Tamaños: `size-4` (16), `size-5` (20), `size-[21px]` (tab bar).
- Trazo `2`; el tab activo histórico usaba `2.5`.
- Decorativos `aria-hidden="true"`; informativos con `aria-label`.
- Icono en círculo tenue: `flex size-9 items-center justify-center rounded-full bg-gold/10 text-gold`.

---

## 12. Imágenes

- Una sola superficie fotográfica: el héroe del home. El resto es tonal + tipografía.
- Portadas de rutina: tarjeta editorial con scrim (único velo, sin sombras), aprobada como
  Dirección E el 2026-10-24.
- Scrim: `180deg` `rgb(10 10 11 / .5) 0% → .1 26% → .16 46% → .72 78% → .95 100%`.
- Fotos de ejercicios: `public/exercises/<slug>/{0,1}.jpg`, con `runtimeCaching` de 60 días.

---

## 13. Accesibilidad

- Contraste: texto normal ≥ 4.5:1, grande ≥ 3:1. `success` como relleno/badge, no como texto pequeño
  sobre oscuro; en día se oscurece a `#15803d`.
- Foco: outline 2 px `--color-cta`, offset 2 px, radio 4 px. Nunca `outline:none` sin reemplazo.
- Touch ≥ 44×44 px reales; separación ≥ 8 px.
- Sheets: `role="dialog"`, `aria-modal`, foco al panel, Escape, sin scroll de fondo.
- Anillo: `role="progressbar"` con `aria-valuenow/valuemin/valuemax` y label.
- Calendario: cada celda es `<button>` con `aria-label` (fecha + valor + cumplimiento) y `aria-pressed`.
- Gráficos: `role="img"` + `aria-label` con el resumen; si el gráfico es la única vía al dato, agregar
  resumen textual.
- Skip link al contenido, visible al foco.
- `prefers-reduced-motion` obligatorio.

---

## 14. Do / Don't

### Do

- Un héroe por pantalla; el resto, secciones.
- `border-t border-border/40` + 20–28 px de aire como estructura.
- Dorado para progreso, verde para logro, rojo para error.
- Cifras en Oswald **300** con `tabular-nums`.
- Sheets para acciones y edición; `panel-floating` solo ahí.
- Probar en noche **y** día, con al menos dos paletas.
- Etiquetar «estimado» cuando corresponde.

### Don't

- No grillas 2×2 de tarjetas.
- No dos anillos en la misma vista.
- No verde para progreso.
- No más de un acento semántico por vista.
- No bordes dorados en superficies de contenido (solo toasts y borde superior de sheet).
- No sombras en secciones.
- No meses futuros ni horas inventadas como cero.
- No modales centrados en mobile.
- No emojis como iconos.
- No comprimir tipografía para que entre más contenido.
- No hardcodear colores: siempre variables (así las 6 paletas siguen funcionando).
- No crear un segundo documento de diseño.

---

## 15. Residuos conocidos (deuda, no pauta)

Verificado el 2026-12-07. **No replicar**; sirve para saber qué se puede borrar.

| Residuo | Estado |
|---|---|
| `.panel` | 1 uso (`ExercisePickerRow`) — migrar a hairline |
| `.panel-light` / `.panel-hero` / `.panel-chart` / `.panel-elevated` | 0 usos |
| `.hero-atmosphere` | 0 usos (reemplazada por `home-hero`) |
| `.gold-border-glow` / `.chip` / `.stat-value` | 0 usos |
| Rama `panel` de `ChartCard` | Nunca se renderiza: todos los consumidores usan `minimal` |
| `AppHeader` `h1` con `font-bold` | El canon pide 400–500 |
| `gold-gradient` / `gold-text` | 2 y 1 usos respectivamente: bien, son raros a propósito |

---

## 16. Cómo replicar el sistema en la web

La app vive en `app.gymlab.dev` (`noindex`); el sitio indexable es `gymlab.dev`. Deben verse hermanos:
mismos tokens, misma tipografía, misma jerarquía; distinta navegación.

### 16.1 Copiar tal cual

1. Las dos fuentes self-hosted (mismos `.woff2` y pesos).
2. La matriz de tokens de §3 y el script anti-flash de §3.5.
3. El gradiente metálico y las clases `.kicker` (y `panel-floating` solo para overlays).
4. La microtipografía de §4.3 — es la firma.
5. El grano al 5 % y los radiales del acento de §8.
6. El foco de 2 px en cta.

### 16.2 Adaptar

| App | Web |
|---|---|
| Tab bar inferior | Top nav sticky, hairline inferior, `bg-bg/95 backdrop-blur`, activo `text-cta` |
| Shell `max-w-lg` | Contenedor 1120 px; bloques de producto a 512 px |
| Safe-area insets | Solo si hay PWA instalable |
| Scroll por arrastre / scrollbars ocultas | Opcional en desktop, mantener en mobile |
| Bottom sheet | Sheet lateral en desktop, bottom sheet en mobile |
| `data-tour` | No aplica |

### 16.3 Estructura de landing concordante

```
[ header sticky: wordmark + nav + CTA primario único ]
[ hero: kicker dorado · H1 Oswald 300/400 clamp · subtítulo Barlow 16/1.5 · 1 primary + 1 ghost ]
[ prueba social: StatRow de 3 columnas con hairlines verticales ]
[ bloque producto: captura de app enmarcada a 512 px (única "tarjeta" admitida) ]
[ secciones: hairline superior + eyebrow 10 px + título Oswald 24 + cuerpo Barlow 15/1.6 ]
[ features: filas hairline con icono en círculo tenue (bg-gold/10 text-gold) ]
[ precios: 3 columnas con hairlines verticales, no 3 cards flotantes ]
[ footer: hairline superior, muted, 10–11 px ]
```

### 16.4 Regla de oro

> Si la pantalla se ve bien en **noche+gold**, **día+gold** y **noche+crimson**, está bien hecha.
> Si el layout depende del color para entenderse, no lo está.

### 16.5 Checklist de paridad

- [ ] Oswald + Barlow self-hosted, mismos pesos.
- [ ] Cero hex sueltos: todo sale de variables.
- [ ] Un solo CTA `primary` por vista.
- [ ] En día, el dorado brillante nunca es texto sobre blanco.
- [ ] Hairline `border-border/40` como separador por defecto; sin grilla de tarjetas.
- [ ] Cifras héroe en Oswald **300** + `tabular-nums`.
- [ ] Eyebrows 10 px, 600, mayúsculas, tracking .2em.
- [ ] Touch ≥ 44 px, gaps ≥ 8 px.
- [ ] Foco visible 2 px cta.
- [ ] `prefers-reduced-motion` respetado.
- [ ] Grano al 5 % + radiales del acento.
- [ ] Funciona en 6 paletas × 2 temas sin CSS por página.

---

## 17. CSS de referencia

`src/index.css` es la verdad ejecutable. Bloque mínimo para arrancar otra superficie (web) con
paridad:

```css
/* Fuentes (copiar los .woff2 desde gymlab-app/public/fonts/) */
@font-face { font-family:'Oswald'; font-style:normal; font-weight:500; font-display:swap;
  src:url('/fonts/oswald-500.woff2') format('woff2'); }
@font-face { font-family:'Oswald'; font-style:normal; font-weight:600; font-display:swap;
  src:url('/fonts/oswald-600.woff2') format('woff2'); }
@font-face { font-family:'Oswald'; font-style:normal; font-weight:700; font-display:swap;
  src:url('/fonts/oswald-700.woff2') format('woff2'); }
@font-face { font-family:'Barlow'; font-style:normal; font-weight:400; font-display:swap;
  src:url('/fonts/barlow-400.woff2') format('woff2'); }
@font-face { font-family:'Barlow'; font-style:normal; font-weight:500; font-display:swap;
  src:url('/fonts/barlow-500.woff2') format('woff2'); }
@font-face { font-family:'Barlow'; font-style:normal; font-weight:600; font-display:swap;
  src:url('/fonts/barlow-600.woff2') format('woff2'); }
@font-face { font-family:'Barlow'; font-style:normal; font-weight:700; font-display:swap;
  src:url('/fonts/barlow-700.woff2') format('woff2'); }

/* Tokens: gold + night */
@theme {
  --color-bg:#121214;            --color-bg-elevated:#242422;
  --color-fg:#f8fafc;            --color-accent:#d9b384;
  --color-accent-soft:#fdddb4;   --color-gold:#d9b384;
  --color-gold-bright:#fdddb4;   --color-cta:#d9b384;
  --color-cta-deep:#b99050;      --color-success:#22c55e;
  --color-warning:#f59e0b;       --color-danger:#ef4444;
  --color-info:#3b82f6;          --color-border:#3a352b;
  --color-muted:#a39b8c;         --color-on-gold:#121214;
  --font-display:'Oswald', sans-serif;
  --font-body:'Barlow', system-ui, sans-serif;
}

html[data-theme='day'] {
  --color-bg:#ffffff;            --color-bg-elevated:#f5f3ee;
  --color-fg:#17171a;            --color-accent:#7a4f10;
  --color-accent-soft:#8a6620;   --color-gold:#7a4f10;
  --color-gold-bright:#8a6620;   --color-cta:#7a4f10;
  --color-cta-deep:#5f4308;      --color-success:#15803d;
  --color-warning:#b45309;       --color-danger:#b91c1c;
  --color-info:#1d4ed8;          --color-border:#e3dacb;
  --color-muted:#6b6455;         --color-on-gold:#f8fafc;
}

/* Base */
body {
  margin:0; min-height:100dvh;
  background-color: var(--color-bg);
  background-image:
    radial-gradient(1100px 520px at 88% -12%, color-mix(in srgb, var(--color-cta) 9%, transparent), transparent 60%),
    radial-gradient(900px 480px at -12% 28%,  color-mix(in srgb, var(--color-cta) 6%, transparent), transparent 55%),
    radial-gradient(720px 520px at 50% 118%, color-mix(in srgb, var(--color-cta) 5%, transparent), transparent 60%);
  color: var(--color-fg);
  font-family: var(--font-body); font-size:16px; line-height:1.5;
}
h1,h2,h3,h4 { font-family: var(--font-display); font-weight:600; letter-spacing:.02em; }
:focus-visible { outline:2px solid var(--color-cta); outline-offset:2px; border-radius:4px; }

/* Superficie por defecto */
.hairline { border-top:1px solid color-mix(in srgb, var(--color-border) 40%, transparent); }
.eyebrow {
  font-size:10px; font-weight:600; text-transform:uppercase;
  letter-spacing:.2em; color: var(--color-muted);
}
.kicker { font-size:.65rem; font-weight:600; text-transform:uppercase;
  letter-spacing:.2em; color: var(--color-muted); }

/* Metal */
.gold-gradient { background-image:linear-gradient(135deg,
  var(--color-gold-bright) 0%, var(--color-cta) 60%, var(--color-cta-deep) 100%); }
.gold-text { background-image:linear-gradient(135deg,
  var(--color-gold-bright) 0%, var(--color-cta) 55%, var(--color-cta-deep) 100%);
  -webkit-background-clip:text; background-clip:text; color:transparent; }

/* Overlay (única tarjeta) */
.panel-floating {
  border-radius:1.25rem;
  border:1px solid color-mix(in srgb, var(--color-gold) 28%, transparent);
  background:linear-gradient(180deg,
    color-mix(in srgb, var(--color-bg-elevated) 92%, #ffffff 8%), var(--color-bg-elevated));
  box-shadow: inset 0 1px 0 color-mix(in srgb, #ffffff 7%, transparent),
              0 24px 48px -20px rgb(0 0 0 / .75);
}

/* Grano */
.app-grain {
  position:fixed; inset:0; z-index:70; pointer-events:none; opacity:.05;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.5'/%3E%3C/svg%3E");
}

/* Movimiento */
@keyframes page-in { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
.animate-page-in { animation: page-in .32s cubic-bezier(.22,.8,.32,1) backwards; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration:.01ms !important; animation-iteration-count:1 !important;
    transition-duration:.01ms !important;
  }
}
```

Las otras 5 paletas × 2 temas se copian de §3.2/§3.3 o, mejor, de `src/index.css`, que es la fuente
ejecutable.

---

## 18. Cómo re-verificar este documento

Si cambiás un token, una superficie o un componente, actualizá este archivo **y** corré:

```powershell
cd gymlab-app
# superficies y clases en uso
Select-String -Path (Get-ChildItem src -Recurse -File -Include *.tsx,*.ts) `
  -Pattern 'border-t border-border/40','panel-','hero-atmosphere','stat-value','gold-gradient'
# pesos reales de Oswald
Select-String -Path (Get-ChildItem src -Recurse -File -Include *.tsx) -Pattern 'font-display'
# microtipografía
Select-String -Path (Get-ChildItem src -Recurse -File -Include *.tsx) -Pattern 'text-\[(\d+)px\]' -AllMatches
```

Regla: **si un conteo contradice una afirmación de este documento, gana el conteo** y el documento se
corrige en el mismo commit.

---

## 19. Mapa de archivos

| Qué | Dónde |
|---|---|
| Tokens, paletas, temas, animaciones | `src/index.css` |
| **Este documento (fuente única de diseño)** | `docs/diseno.md` |
| Botones | `src/components/ui/Button.tsx` |
| Chips / filtros | `src/components/ui/{Chip,FilterChips}.tsx` |
| Header / shell / tab bar | `src/components/layout/{AppHeader,AppShell,TabBar,shellWidth}.ts` |
| Sheets | `src/components/ui/{BottomSheet,ConfirmSheet}.tsx` |
| Ring de progreso | `src/components/ui/ProgressRing.tsx` |
| Empty state | `src/components/ui/EmptyState.tsx` |
| Tabs internos | `src/components/ui/TabNav.tsx` |
| Primitivas de ajustes | `src/components/settings/SettingsUI.tsx` |
| Tema y paletas en runtime | `src/hooks/{useTheme,useThemeColors}.ts`, `src/components/settings/AppearanceSection.tsx` |
| Gráficos | `src/components/charts/{chartStyle,ChartCard,ChartTooltip,ChartCardVariant}.tsx` |
| Paleta de datos | `src/hooks/useDataColors.ts`, `src/domain/chartTokens.ts` |
| Medallas | `src/components/achievements/{medalPalette,medalEmblems}.ts` |
| Animaciones (anime.js) | `src/lib/animations.ts` |
| Fuentes | `public/fonts/*.woff2` |
| Fotos | `public/images/home-hero.jpg`, `public/images/routines/` |
| Meta / PWA | `index.html`, `vite.config.ts` |

---

## Design system

Tema **dual** (modo noche/día), acento dorado en ambos:

| Token | Noche | Día |
|-------|-------|-----|
| `--bg` | `#121214` | `#FFFFFF` |
| `--bg-elevated` | `#242422` | `#F5F3EE` |
| `--fg` | `#F8FAFC` | `#17171A` |
| `--accent` / `--cta` | `#D9B384` | `#B07F2E` (dorado oscuro p/ contraste) |
| `--accent-soft` | `#FDDDB4` | `#8A6620` |
| `--success` | `#22C55E` | `#15803D` |
| `--danger` | `#EF4444` | `#B91C1C` |
| `--border` | `#3A352B` | `#E3DACB` |

- Se aplica vía `data-theme="night|day"` en `<html>`; gold-gradient/text se mantienen dorados.
- Persistencia: `localStorage` (primer paint sin flash) + `meta.theme` (Dexie).

Oswald + Barlow · Lucide · motion 150–300ms · `prefers-reduced-motion`
