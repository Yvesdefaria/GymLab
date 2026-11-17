# Avisos de terceros

## Geometría del mapa muscular — MuscleMap

El dibujo anatómico del mapa muscular (`gymlab-app/src/lib/body-paths.ts`) deriva de
[MuscleMap](https://github.com/melihcolpan/MuscleMap) de **Melih Colpan**, usado bajo
licencia **MIT**. MuscleMap distribuye sus trazos como código Swift; los paths se
convirtieron a un módulo TypeScript, se descartaron sus sub-grupos (upper-abs, lower-chest,
outer-quad…) y no se modificó nada más del artwork.

```
MIT License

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
SOFTWARE.
```

## Semilla de músculos por ejercicio — Free Exercise DB

`gymlab-app/scripts/data/free-exercise-db.trim.json` es un recorte de
[free-exercise-db](https://github.com/yuhonas/free-exercise-db) (dominio público,
**The Unlicense**). Solo se conservan los campos necesarios para la auditoría muscular
(`primaryMuscles`, `secondaryMuscles`, `mechanic`, `force`, `category`). No se distribuye
dentro de la app: es insumo de build.
