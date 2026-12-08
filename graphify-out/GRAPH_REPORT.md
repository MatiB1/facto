# Graph Report - FACTO  (2026-12-08)

## Corpus Check
- 84 files · ~123,992 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 3, .woff2 3, .css 1)

## Summary
- 947 nodes · 2691 edges · 38 communities (37 shown, 1 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 246 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `64ed1258`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- src/asistente.js
- ocr.js
- package.json
- config.js
- consultas.js
- entidades.js
- mail.js
- informes.test.js
- backup.test.js
- pdf.js
- el
- ipc.js
- nsis
- asistente-datos.js
- asistente.test.js
- registrar
- crear
- registrar
- src/clientes.js
- app.js
- lista-precios.js
- pdf.test.js
- clientes.test.js
- backup.test.js
- abrir
- excel.js
- lista-precios.test.js
- 2. Fases
- publicar.js
- ipc.js
- 2. Fases
- muestras-pdf.js
- guardar
- preload.js
- Logo Facto (2a · La tecla grande)
- CLAUDE.md
- src/clientes.js
- scripts

## God Nodes (most connected - your core abstractions)
1. `el()` - 97 edges
2. `registrar()` - 75 edges
3. `boton()` - 45 edges
4. `intentar()` - 39 edges
5. `icono()` - 38 edges
6. `construir()` - 33 edges
7. `rellenar()` - 31 edges
8. `notificar()` - 30 edges
9. `aviso()` - 29 edges
10. `campo()` - 29 edges

## Surprising Connections (you probably didn't know these)
- `1. Decisiones ya tomadas` --references--> `aEuros()`  [INFERRED]
  PLAN-ASISTENTE.md → renderer/format.js
- `0. Reglas` --references--> `el()`  [INFERRED]
  trabajo/PLAN-ESTETICA.md → renderer/ui.js
- `A5 — Diálogos existentes` --references--> `notificar()`  [INFERRED]
  trabajo/PLAN-ESTETICA.md → renderer/ui.js
- `B6 — Diálogo «Añadir desde mis productos»` --references--> `notificar()`  [INFERRED]
  trabajo/PLAN-ESTETICA.md → renderer/ui.js
- `Fase 4 — Interfaz` --references--> `insigniaEstado()`  [INFERRED]
  PLAN-ALBARANES.md → renderer/views/documentos.js

## Import Cycles
- None detected.

## Communities (38 total, 1 thin omitted)

### Community 0 - "src/asistente.js"
Cohesion: 0.12
Nodes (13): args, evaluar(), path, pc(), fs, path, cargarModelo(), crypto (+5 more)

### Community 1 - "ocr.js"
Cohesion: 0.13
Nodes (24): PLANTILLA_ALBARAN_DEFECTO, aFecha(), ANCLAS, aNif(), aNumero(), CAMPOS, coincide(), COLUMNAS (+16 more)

### Community 2 - "package.json"
Cohesion: 0.11
Nodes (24): author, dependencies, better-sqlite3@^13.2.0, electron-updater@^6.8.11, exceljs@^4.4.0, @huggingface/transformers@4.3.2, jszip@^3.10.2, nodemailer@^10.6.1 (+16 more)

### Community 3 - "config.js"
Cohesion: 0.11
Nodes (32): ajuste(), AJUSTES, ajustes(), DEFECTOS, DISENO, DISENO_DEFECTO, disenoValido(), errorPlantillaAlbaran() (+24 more)

### Community 4 - "consultas.js"
Cohesion: 0.08
Nodes (26): admite(), aFecha(), conCliente(), CONSULTAS, dias(), ejecutar(), euros(), falta() (+18 more)

### Community 5 - "entidades.js"
Cohesion: 0.13
Nodes (26): anio(), anioDe(), clientes(), como(), DOMINIO, fecha(), finMes(), FORMAS (+18 more)

### Community 6 - "mail.js"
Cohesion: 0.15
Nodes (23): Fase 3 — PDF y email, crearTransporte(), emitido(), enviar(), enviarAutomatico(), enviarPrueba(), guardarSmtp(), historial() (+15 more)

### Community 7 - "informes.test.js"
Cohesion: 0.16
Nodes (16): exportarLibroXlsx(), COLUMNAS, emitidas(), libroEmitidas(), p2(), rango(), resumenTrimestral(), SUMABLES (+8 more)

### Community 8 - "backup.test.js"
Cohesion: 0.07
Nodes (39): { app, BrowserWindow, ipcMain, safeStorage, nativeTheme, dialog }, avisarActualizacion(), buscarActualizacion(), instalarActualizacion(), path, 0. Qué hace Contasimple (referencia) y qué copiamos, 1. Decisiones de diseño (ya tomadas), 2. Fases (+31 more)

### Community 9 - "pdf.js"
Cohesion: 0.07
Nodes (49): 0. Objetivo, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Motor y plantillas, Fase 2 — Configuración y vista previa, Fase 3 — Asistente y cierre, PLAN-DISENO — Diseño personalizable de facturas y documentos, calcular() (+41 more)

### Community 10 - "el"
Cohesion: 0.06
Nodes (149): Fase 4 — Interfaz, 1. Decisiones ya tomadas, montarActualizacion(), enlace(), ANCHO, AYUDA, botonAyuda(), aCentimos() (+141 more)

### Community 11 - "ipc.js"
Cohesion: 0.16
Nodes (10): { dialog, BrowserWindow, shell }, fs, os, path, assert, fs, path, test (+2 more)

### Community 12 - "nsis"
Cohesion: 0.08
Nodes (24): build, appId, asarUnpack, copyright, directories, extraResources, files, npmRebuild (+16 more)

### Community 13 - "asistente-datos.js"
Cohesion: 0.25
Nodes (16): evaluarDatos(), conocido(), desconocidas(), extraer(), fichasDe(), numerosDe(), preguntar(), recientes() (+8 more)

### Community 14 - "asistente.test.js"
Cohesion: 0.15
Nodes (12): Fase 1 — Motor de búsqueda e índice, assert, base, CLAVES, embeber(), fs, idx, parametros (+4 more)

### Community 15 - "registrar"
Cohesion: 0.29
Nodes (8): sharp@^0.35.6, sharp, ajustarAfin(), ajustarRobusto(), aplicar(), cargarImagen(), registrar(), resolver()

### Community 16 - "crear"
Cohesion: 0.29
Nodes (10): crear(), buscar(), lexica(), mostrar(), relacionadasDe(), semantica(), vectorPregunta(), decodificar() (+2 more)

### Community 17 - "registrar"
Cohesion: 0.14
Nodes (36): Fase 2 — Lógica de negocio, 1.2 Las consultas: `src/consultas.js`, borrar(), conEstado(), estadoCobro(), listar(), marcarCobrada(), METODOS (+28 more)

### Community 18 - "src/clientes.js"
Cohesion: 0.07
Nodes (26): Aviso al instalar, Checklist manual en una instalación limpia, Cómo instalarlo, Desarrollo, Descargar, Facto, 0. Objetivo y alcance, 1. Reglas para el ejecutor (+18 more)

### Community 19 - "app.js"
Cohesion: 0.14
Nodes (19): contenido, menu, MENU_DE, mostrar(), navegar(), porcentaje, SECCIONES, montarAsistente() (+11 more)

### Community 20 - "lista-precios.js"
Cohesion: 0.18
Nodes (16): textoCelda(), CAMPOS, COMPARADOS, enPorcentaje(), ExcelJS, fs, importarProductos(), JSZip (+8 more)

### Community 21 - "pdf.test.js"
Cohesion: 0.20
Nodes (9): nuevo(), serieDeTipo(), entorno(), conFactura(), ALBARAN_DISENO, assert, CAMPOS_OBLIGATORIOS, HOY (+1 more)

### Community 22 - "clientes.test.js"
Cohesion: 0.18
Nodes (14): IVA, plantillaClientes(), borrar(), guardar(), listar(), obtener(), opcional(), t() (+6 more)

### Community 23 - "backup.test.js"
Cohesion: 0.14
Nodes (26): emitir(), activar(), borrar(), ejecutar(), enMes(), fila(), generarAhora(), generarUna() (+18 more)

### Community 24 - "abrir"
Cohesion: 0.09
Nodes (22): vistaCrud(), 0. Reglas, 3. Cómo comprobar visualmente (sin abrir ventanas), 4. Fuera de alcance, A1 — Base: CSS, fuente, CSP, sprite, menú, mensajes flotantes, A3 — Listados (documentos, clientes, productos, recurrentes, cobros), A4 — Editor de documento ([editor.js](renderer/views/editor.js)) — la fase más delicada, A5 — Diálogos existentes (+14 more)

### Community 25 - "excel.js"
Cohesion: 0.22
Nodes (13): CABECERAS, CAMPO_POR_CABECERA, celdaCsv(), eurosTexto(), ExcelJS, exportarLibroCsv(), fechaTexto(), fs (+5 more)

### Community 26 - "lista-precios.test.js"
Cohesion: 0.17
Nodes (7): assert, ExcelJS, fs, JSZip, os, path, test

### Community 27 - "2. Fases"
Cohesion: 0.13
Nodes (14): 0. Objetivo, 1.1 Reconocer cliente, periodo y número: `src/entidades.js` (puro, sin BD), 1.3 Cómo se combina con la búsqueda (`src/asistente.js` + `src/ipc.js`), 1.4 Mejoras del buscador de uso (fase 1), 1. Decisiones ya tomadas, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Buscador de uso (+6 more)

### Community 28 - "publicar.js"
Cohesion: 0.29
Nodes (3): version, { execSync }, fs

### Community 29 - "ipc.js"
Cohesion: 0.10
Nodes (28): crypto, fs, main(), MODELOS, path, sha256(), cadenaHuella(), calcularHuella() (+20 more)

### Community 30 - "2. Fases"
Cohesion: 0.18
Nodes (10): 0. Qué se construye, 1. Decisiones ya tomadas, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 0 — Viabilidad del modelo, Fase 2 — Calidad: evaluación y calibrado, Fase 3 — Proceso principal e IPC, Fase 5 — Empaquetado (+2 more)

### Community 31 - "muestras-pdf.js"
Cohesion: 0.20
Nodes (8): { app }, destino, fs, logoDePrueba(), os, path, { spawn }, temporal

### Community 32 - "guardar"
Cohesion: 0.20
Nodes (14): main(), obtener(), calcularDocumento(), guardar(), esFecha(), hoy(), pad(), sumarDias() (+6 more)

### Community 33 - "preload.js"
Cohesion: 0.17
Nodes (10): devDependencies, cross-env@^10.1.0, electron@^45.5.0, electron-builder@^26.18.0, api, { contextBridge, ipcRenderer, webFrame }, DOMINIOS, cross-env (+2 more)

### Community 35 - "Logo Facto (2a · La tecla grande)"
Cohesion: 0.33
Nodes (5): Colores, En la app, Logo Facto (2a · La tecla grande), Tipografía, Zona de respeto y tamaños

### Community 38 - "src/clientes.js"
Cohesion: 0.16
Nodes (17): borrar(), COLUMNAS, guardar(), listar(), opcionalEntero(), t(), TIPOS_ID, validar() (+9 more)

### Community 40 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, dist, evaluar-asistente, postinstall, publicar, start, test

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `1.2 Las consultas: `src/consultas.js`` connect `registrar` to `2. Fases`, `el`, `config.js`, `informes.test.js`?**
  _High betweenness centrality (0.143) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `el()` (e.g. with `Fase 4 — Interfaz` and `Componentes reutilizados (`ui.js`)`) actually correct?**
  _`el()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `src/asistente.js` be split into smaller, more focused modules?**
  _Cohesion score 0.11594202898550725 - nodes in this community are weakly interconnected._
- **Why does `aEuros()` connect `el` to `registrar`, `2. Fases`?**
  _High betweenness centrality (0.135) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `intentar()` (e.g. with `Componentes reutilizados (`ui.js`)` and `SCREENS — inventario de pantallas`) actually correct?**
  _`intentar()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `ocr.js` be split into smaller, more focused modules?**
  _Cohesion score 0.12698412698412698 - nodes in this community are weakly interconnected._
- **Why does `registrar()` connect `registrar` to `src/asistente.js`, `guardar`, `ocr.js`, `config.js`, `src/clientes.js`, `informes.test.js`, `backup.test.js`, `mail.js`, `ipc.js`, `asistente-datos.js`, `asistente.test.js`, `crear`, `lista-precios.js`, `pdf.test.js`, `clientes.test.js`, `backup.test.js`, `excel.js`, `ipc.js`?**
  _High betweenness centrality (0.132) - this node is a cross-community bridge._