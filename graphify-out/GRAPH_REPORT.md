# Graph Report - FACTO  (2026-12-10)

## Corpus Check
- 85 files · ~125,513 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 3, .woff2 3, .css 1)

## Summary
- 958 nodes · 2727 edges · 40 communities (39 shown, 1 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 248 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `3cde1c0b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- src/asistente.js
- ocr.js
- dependencies
- config.test.js
- consultas.js
- entidades.js
- mail.js
- informes.test.js
- backup.test.js
- pdf.js
- el
- emitir
- nsis
- asistente-datos.js
- asistente.test.js
- nsis
- crear
- cobros.test.js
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
- locales.js
- consultas.test.js
- 2. Fases
- ref_node_path
- src/documentos.js
- package.json
- Logo Facto (2a · La tecla grande)
- evaluar-asistente.js
- CLAUDE.md
- src/clientes.js
- scripts
- preload.js

## God Nodes (most connected - your core abstractions)
1. `el()` - 98 edges
2. `registrar()` - 78 edges
3. `boton()` - 46 edges
4. `intentar()` - 40 edges
5. `icono()` - 38 edges
6. `construir()` - 33 edges
7. `rellenar()` - 32 edges
8. `campo()` - 31 edges
9. `notificar()` - 30 edges
10. `aviso()` - 29 edges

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

## Communities (40 total, 1 thin omitted)

### Community 0 - "src/asistente.js"
Cohesion: 0.11
Nodes (12): @huggingface/transformers@4.3.2, @huggingface/transformers, fs, path, cargarModelo(), crypto, decodificar(), PANTALLAS (+4 more)

### Community 1 - "ocr.js"
Cohesion: 0.07
Nodes (51): sharp, tesseract.js, AJUSTES, DEFECTOS, DISENO, DISENO_DEFECTO, disenoValido(), errorPlantillaAlbaran() (+43 more)

### Community 2 - "dependencies"
Cohesion: 0.17
Nodes (12): dependencies, better-sqlite3@^13.2.0, electron-updater@^6.8.11, nodemailer@^10.6.1, qrcode@^1.5.4, saxes@^5.0.1, sharp@^0.35.6, tesseract.js@^7.0.0 (+4 more)

### Community 3 - "config.test.js"
Cohesion: 0.26
Nodes (12): actualizar(), comprobarColision(), crear(), EJEMPLOS, errorFormato(), escapar(), formatear(), listar() (+4 more)

### Community 4 - "consultas.js"
Cohesion: 0.10
Nodes (19): aFecha(), conCliente(), CONSULTAS, dias(), ejecutar(), euros(), filaFactura(), fs (+11 more)

### Community 5 - "entidades.js"
Cohesion: 0.12
Nodes (31): extraer(), anio(), anioDe(), buscarNumero(), clientes(), como(), DOMINIO, fecha() (+23 more)

### Community 6 - "mail.js"
Cohesion: 0.07
Nodes (43): crypto, fs, main(), MODELOS, path, sha256(), crearTransporte(), emitido() (+35 more)

### Community 7 - "informes.test.js"
Cohesion: 0.16
Nodes (16): Fase 2 — Lógica de negocio, COLUMNAS, emitidas(), libroEmitidas(), p2(), rango(), resumenTrimestral(), SUMABLES (+8 more)

### Community 8 - "backup.test.js"
Cohesion: 0.07
Nodes (40): { app, BrowserWindow, ipcMain, safeStorage, nativeTheme, dialog }, avisarActualizacion(), buscarActualizacion(), instalarActualizacion(), path, 0. Qué hace Contasimple (referencia) y qué copiamos, 1. Decisiones de diseño (ya tomadas), 2. Fases (+32 more)

### Community 9 - "pdf.js"
Cohesion: 0.07
Nodes (49): 0. Objetivo, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Motor y plantillas, Fase 2 — Configuración y vista previa, Fase 3 — Asistente y cierre, PLAN-DISENO — Diseño personalizable de facturas y documentos, calcular() (+41 more)

### Community 10 - "el"
Cohesion: 0.05
Nodes (159): Fase 4 — Interfaz, 1. Decisiones ya tomadas, montarActualizacion(), contenido, enlace(), menu, MENU_DE, mostrar() (+151 more)

### Community 11 - "emitir"
Cohesion: 0.40
Nodes (11): guardar(), obtener(), calcularDocumento(), emitir(), guardar(), esFecha(), validar(), datos() (+3 more)

### Community 12 - "nsis"
Cohesion: 0.14
Nodes (14): build, appId, asarUnpack, copyright, directories, extraResources, files, npmRebuild (+6 more)

### Community 13 - "asistente-datos.js"
Cohesion: 0.39
Nodes (8): conocido(), desconocidas(), fichasDe(), recientes(), resolverConsulta(), normalizar(), admite(), palabrasDe()

### Community 14 - "asistente.test.js"
Cohesion: 0.15
Nodes (12): Fase 1 — Motor de búsqueda e índice, assert, base, CLAVES, embeber(), fs, idx, parametros (+4 more)

### Community 15 - "nsis"
Cohesion: 0.20
Nodes (10): nsis, allowToChangeInstallationDirectory, artifactName, createDesktopShortcut, createStartMenuShortcut, deleteAppDataOnUninstall, installerLanguages, language (+2 more)

### Community 16 - "crear"
Cohesion: 0.39
Nodes (8): crear(), buscar(), lexica(), mostrar(), relacionadasDe(), semantica(), vectorPregunta(), raices()

### Community 17 - "cobros.test.js"
Cohesion: 0.21
Nodes (17): 1.2 Las consultas: `src/consultas.js`, borrar(), conEstado(), estadoCobro(), listar(), marcarCobrada(), METODOS, pendientes() (+9 more)

### Community 18 - "src/clientes.js"
Cohesion: 0.07
Nodes (26): Aviso al instalar, Checklist manual en una instalación limpia, Cómo instalarlo, Desarrollo, Descargar, Facto, 0. Objetivo y alcance, 1. Reglas para el ejecutor (+18 more)

### Community 19 - "app.js"
Cohesion: 0.31
Nodes (11): montarAsistente(), abrir(), consultar(), cuerpoRespuesta(), pintarInicio(), pintarResultado(), sugerencias(), tarjeta() (+3 more)

### Community 20 - "lista-precios.js"
Cohesion: 0.16
Nodes (17): textoCelda(), CAMPOS, COMPARADOS, enPorcentaje(), ExcelJS, fs, importarProductos(), JSZip (+9 more)

### Community 21 - "pdf.test.js"
Cohesion: 0.13
Nodes (20): main(), ajustes(), guardar(), guardarAjustes(), obtener(), nuevo(), hoy(), pad() (+12 more)

### Community 22 - "clientes.test.js"
Cohesion: 0.17
Nodes (17): ajuste(), escribir(), leer(), plantillaClientes(), borrar(), guardar(), listar(), obtener() (+9 more)

### Community 23 - "backup.test.js"
Cohesion: 0.15
Nodes (25): registrar(), activar(), borrar(), ejecutar(), enMes(), fila(), generarAhora(), generarUna() (+17 more)

### Community 24 - "abrir"
Cohesion: 0.10
Nodes (21): vistaCrud(), 0. Reglas, 3. Cómo comprobar visualmente (sin abrir ventanas), 4. Fuera de alcance, A1 — Base: CSS, fuente, CSP, sprite, menú, mensajes flotantes, A3 — Listados (documentos, clientes, productos, recurrentes, cobros), A4 — Editor de documento ([editor.js](renderer/views/editor.js)) — la fase más delicada, A5 — Diálogos existentes (+13 more)

### Community 25 - "excel.js"
Cohesion: 0.20
Nodes (14): CABECERAS, CAMPO_POR_CABECERA, celdaCsv(), eurosTexto(), ExcelJS, exportarLibroCsv(), exportarLibroXlsx(), fechaTexto() (+6 more)

### Community 26 - "lista-precios.test.js"
Cohesion: 0.12
Nodes (11): exceljs@^4.4.0, jszip@^3.10.2, exceljs, jszip, assert, ExcelJS, fs, JSZip (+3 more)

### Community 27 - "2. Fases"
Cohesion: 0.13
Nodes (14): 0. Objetivo, 1.1 Reconocer cliente, periodo y número: `src/entidades.js` (puro, sin BD), 1.3 Cómo se combina con la búsqueda (`src/asistente.js` + `src/ipc.js`), 1.4 Mejoras del buscador de uso (fase 1), 1. Decisiones ya tomadas, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Buscador de uso (+6 more)

### Community 28 - "locales.js"
Cohesion: 0.38
Nodes (6): borrar(), COLUMNAS, guardar(), listar(), obtener(), t()

### Community 29 - "consultas.test.js"
Cohesion: 0.10
Nodes (18): falta(), cadenaHuella(), calcularHuella(), listar(), verificarCadena(), assert, fs, os (+10 more)

### Community 30 - "2. Fases"
Cohesion: 0.18
Nodes (10): 0. Qué se construye, 1. Decisiones ya tomadas, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 0 — Viabilidad del modelo, Fase 2 — Calidad: evaluación y calibrado, Fase 3 — Proceso principal e IPC, Fase 5 — Empaquetado (+2 more)

### Community 31 - "ref_node_path"
Cohesion: 0.09
Nodes (16): { app }, destino, fs, logoDePrueba(), os, path, { spawn }, temporal (+8 more)

### Community 32 - "src/documentos.js"
Cohesion: 0.18
Nodes (21): anular(), borrar(), CAMPOS, convertir(), copiarLineas(), crearBorradorDesde(), estadoPresupuesto(), facturarAlbaranes() (+13 more)

### Community 33 - "package.json"
Cohesion: 0.18
Nodes (13): author, description, devDependencies, cross-env@^10.1.0, electron@^45.5.0, electron-builder@^26.18.0, main, name (+5 more)

### Community 35 - "Logo Facto (2a · La tecla grande)"
Cohesion: 0.33
Nodes (5): Colores, En la app, Logo Facto (2a · La tecla grande), Tipografía, Zona de respeto y tamaños

### Community 36 - "evaluar-asistente.js"
Cohesion: 0.24
Nodes (9): args, evaluar(), evaluarDatos(), path, pc(), numerosDe(), preguntar(), validarOpciones() (+1 more)

### Community 39 - "src/clientes.js"
Cohesion: 0.36
Nodes (7): borrar(), COLUMNAS, listar(), opcionalEntero(), t(), TIPOS_ID, validar()

### Community 40 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, dist, evaluar-asistente, postinstall, publicar, start, test

### Community 41 - "preload.js"
Cohesion: 0.40
Nodes (3): api, { contextBridge, ipcRenderer, webFrame }, DOMINIOS

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `1.2 Las consultas: `src/consultas.js`` connect `cobros.test.js` to `src/documentos.js`, `informes.test.js`, `el`, `pdf.test.js`, `2. Fases`?**
  _High betweenness centrality (0.143) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `el()` (e.g. with `Fase 4 — Interfaz` and `Componentes reutilizados (`ui.js`)`) actually correct?**
  _`el()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `src/asistente.js` be split into smaller, more focused modules?**
  _Cohesion score 0.11428571428571428 - nodes in this community are weakly interconnected._
- **Why does `registrar()` connect `backup.test.js` to `src/asistente.js`, `ocr.js`, `config.test.js`, `mail.js`, `informes.test.js`, `backup.test.js`, `emitir`, `asistente.test.js`, `crear`, `cobros.test.js`, `lista-precios.js`, `pdf.test.js`, `clientes.test.js`, `excel.js`, `locales.js`, `consultas.test.js`, `ref_node_path`, `src/documentos.js`, `evaluar-asistente.js`, `src/clientes.js`?**
  _High betweenness centrality (0.138) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `intentar()` (e.g. with `Componentes reutilizados (`ui.js`)` and `SCREENS — inventario de pantallas`) actually correct?**
  _`intentar()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `ocr.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06641604010025062 - nodes in this community are weakly interconnected._
- **Why does `aEuros()` connect `el` to `cobros.test.js`, `2. Fases`?**
  _High betweenness centrality (0.135) - this node is a cross-community bridge._