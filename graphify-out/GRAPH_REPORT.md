# Graph Report - FACTO  (2026-11-28)

## Corpus Check
- 77 files · ~94,904 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 3, .woff2 3, .css 1)

## Summary
- 683 nodes · 1971 edges · 30 communities
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 130 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `66176e4e`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- src/asistente.js
- backup.test.js
- package.json
- config.js
- consultas.js
- entidades.js
- mail.js
- excel.js
- recurrentes.test.js
- pdf.js
- el
- verifactu.test.js
- nsis
- asistente-datos.js
- asistente.test.js
- entidades.test.js
- crear
- cobros.test.js
- src/clientes.js
- app.js
- informes.test.js
- src/documentos.js
- ref_node_test
- calc.js
- consultas.test.js
- nsis
- dependencies
- scripts
- evaluarDatos
- pdf.test.js

## God Nodes (most connected - your core abstractions)
1. `el()` - 85 edges
2. `boton()` - 35 edges
3. `icono()` - 34 edges
4. `construir()` - 32 edges
5. `intentar()` - 30 edges
6. `tabla()` - 26 edges
7. `aEuros()` - 24 edges
8. `cargarEn()` - 24 edges
9. `rellenar()` - 24 edges
10. `campo()` - 23 edges

## Surprising Connections (you probably didn't know these)
- `factura()` --calls--> `emitir()`  [EXTRACTED]
  test/cobros.test.js → src/documentos.js
- `rango()` --calls--> `periodo()`  [EXTRACTED]
  test/entidades.test.js → src/entidades.js
- `evaluar()` --calls--> `crear()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/asistente.js
- `evaluarDatos()` --calls--> `abrir()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/db.js
- `entorno()` --calls--> `abrir()`  [EXTRACTED]
  test/helpers.js → src/db.js

## Import Cycles
- None detected.

## Communities (30 total, 0 thin omitted)

### Community 0 - "src/asistente.js"
Cohesion: 0.10
Nodes (16): @huggingface/transformers@4.3.2, @huggingface/transformers, args, path, fs, path, cargarModelo(), crypto (+8 more)

### Community 1 - "backup.test.js"
Cohesion: 0.06
Nodes (41): { app, BrowserWindow, ipcMain, safeStorage, nativeTheme }, avisarActualizacion(), buscarActualizacion(), instalarActualizacion(), path, better-sqlite3, ARCHIVOS, crypto (+33 more)

### Community 2 - "package.json"
Cohesion: 0.20
Nodes (11): author, description, devDependencies, cross-env@^10.1.0, electron-builder@^26.18.0, main, name, private (+3 more)

### Community 3 - "config.js"
Cohesion: 0.11
Nodes (24): ajuste(), AJUSTES, ajustes(), DEFECTOS, escribir(), guardar(), guardarAjustes(), ibanValido() (+16 more)

### Community 4 - "consultas.js"
Cohesion: 0.11
Nodes (16): aFecha(), conCliente(), CONSULTAS, dias(), euros(), filaFactura(), fs, NOMBRE_TIPO (+8 more)

### Community 5 - "entidades.js"
Cohesion: 0.23
Nodes (16): anio(), anioDe(), como(), DOMINIO, fecha(), finMes(), FORMAS, iso() (+8 more)

### Community 6 - "mail.js"
Cohesion: 0.11
Nodes (31): COLUMNAS, emitidas(), libroEmitidas(), p2(), rango(), resumenTrimestral(), SUMABLES, resumen() (+23 more)

### Community 7 - "excel.js"
Cohesion: 0.18
Nodes (16): CABECERAS, CAMPO_POR_CABECERA, celdaCsv(), eurosTexto(), ExcelJS, exportarLibroCsv(), exportarLibroXlsx(), fechaTexto() (+8 more)

### Community 8 - "recurrentes.test.js"
Cohesion: 0.12
Nodes (28): esFecha(), hoy(), pad(), sumarDias(), activar(), borrar(), ejecutar(), enMes() (+20 more)

### Community 9 - "pdf.js"
Cohesion: 0.07
Nodes (43): electron@^45.5.0, api, { contextBridge, ipcRenderer, webFrame }, DOMINIOS, electron, { dialog, BrowserWindow, shell }, fs, os (+35 more)

### Community 10 - "el"
Cohesion: 0.07
Nodes (121): montarActualizacion(), ANCHO, AYUDA, botonAyuda(), aCentimos(), aEuros(), aFecha(), aTextoEditable() (+113 more)

### Community 11 - "verifactu.test.js"
Cohesion: 0.18
Nodes (8): assert, fs, path, test, AHORA, assert, HOY, test

### Community 12 - "nsis"
Cohesion: 0.15
Nodes (13): build, appId, asarUnpack, copyright, directories, extraResources, files, productName (+5 more)

### Community 13 - "asistente-datos.js"
Cohesion: 0.40
Nodes (9): conocido(), desconocidas(), extraer(), fichasDe(), preguntar(), recientes(), resolverConsulta(), normalizar() (+1 more)

### Community 14 - "asistente.test.js"
Cohesion: 0.15
Nodes (12): registrar(), assert, base, CLAVES, embeber(), fs, idx, parametros (+4 more)

### Community 15 - "entidades.test.js"
Cohesion: 0.22
Nodes (9): clientes(), parciales(), parecida(), tipo(), assert, hallar(), lista, rango() (+1 more)

### Community 16 - "crear"
Cohesion: 0.39
Nodes (8): crear(), buscar(), lexica(), mostrar(), relacionadasDe(), semantica(), vectorPregunta(), raices()

### Community 17 - "cobros.test.js"
Cohesion: 0.20
Nodes (16): borrar(), conEstado(), estadoCobro(), listar(), marcarCobrada(), METODOS, pendientes(), registrar() (+8 more)

### Community 18 - "src/clientes.js"
Cohesion: 0.19
Nodes (12): COLUMNAS, guardar(), listar(), obtener(), opcionalEntero(), t(), TIPOS_ID, validar() (+4 more)

### Community 19 - "app.js"
Cohesion: 0.13
Nodes (20): contenido, enlace(), menu, MENU_DE, mostrar(), navegar(), porcentaje, SECCIONES (+12 more)

### Community 20 - "informes.test.js"
Cohesion: 0.21
Nodes (12): emitir(), entorno(), assert, datos(), EMIT, ExcelJS, fs, linea() (+4 more)

### Community 21 - "src/documentos.js"
Cohesion: 0.20
Nodes (20): borrar(), borrar(), calcularDocumento(), CAMPOS, convertir(), copiarLineas(), crearBorradorDesde(), estadoPresupuesto() (+12 more)

### Community 22 - "ref_node_test"
Cohesion: 0.31
Nodes (7): validarIdentificacionCliente(), controlCif(), nifValido(), normalizar(), tipoNif(), assert, test

### Community 23 - "calc.js"
Cohesion: 0.24
Nodes (8): calcular(), dividir(), escalar(), RE_DECIMAS, TIPOS_IVA, validarLinea(), assert, test

### Community 24 - "consultas.test.js"
Cohesion: 0.20
Nodes (9): ejecutar(), falta(), assert, datos(), fs, os, path, run() (+1 more)

### Community 25 - "nsis"
Cohesion: 0.20
Nodes (10): nsis, allowToChangeInstallationDirectory, artifactName, createDesktopShortcut, createStartMenuShortcut, deleteAppDataOnUninstall, installerLanguages, language (+2 more)

### Community 26 - "dependencies"
Cohesion: 0.20
Nodes (10): dependencies, better-sqlite3@^13.2.0, electron-updater@^6.8.11, exceljs@^4.4.0, nodemailer@^10.6.1, qrcode@^1.5.4, electron-updater, exceljs (+2 more)

### Community 27 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, dist, evaluar-asistente, postinstall, publicar, start, test

### Community 28 - "evaluarDatos"
Cohesion: 0.38
Nodes (7): evaluar(), evaluarDatos(), pc(), validarOpciones(), buscarNumero(), numeroDocumento(), sinNumero()

### Community 29 - "pdf.test.js"
Cohesion: 0.33
Nodes (4): nombreArchivo(), assert, HOY, test

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `clientes()` connect `entidades.test.js` to `el`, `entidades.js`, `asistente-datos.js`?**
  _High betweenness centrality (0.370) - this node is a cross-community bridge._
- **Should `src/asistente.js` be split into smaller, more focused modules?**
  _Cohesion score 0.09971509971509972 - nodes in this community are weakly interconnected._
- **Why does `normalizar()` connect `asistente-datos.js` to `src/asistente.js`, `entidades.js`, `asistente.test.js`, `entidades.test.js`, `crear`?**
  _High betweenness centrality (0.098) - this node is a cross-community bridge._
- **Should `backup.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.056866303690260134 - nodes in this community are weakly interconnected._
- **Why does `build` connect `nsis` to `nsis`, `package.json`?**
  _High betweenness centrality (0.063) - this node is a cross-community bridge._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.11494252873563218 - nodes in this community are weakly interconnected._
- **Should `consultas.js` be split into smaller, more focused modules?**
  _Cohesion score 0.11231884057971014 - nodes in this community are weakly interconnected._