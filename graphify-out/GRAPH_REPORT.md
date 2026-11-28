# Graph Report - FACTO  (2026-11-28)

## Corpus Check
- 76 files · ~93,870 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 3, .woff2 3, .css 1)

## Summary
- 676 nodes · 1958 edges · 23 communities
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 129 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9fdb6f33`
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
- informes.test.js
- recurrentes.test.js
- pdf.js
- el
- entorno
- nsis
- asistente-datos.js
- asistente.test.js
- entidades.test.js
- crear
- cobros.test.js
- ref_node_path
- app.js
- descargar-modelo.js
- src/documentos.js
- src/clientes.js

## God Nodes (most connected - your core abstractions)
1. `el()` - 83 edges
2. `icono()` - 34 edges
3. `boton()` - 33 edges
4. `construir()` - 32 edges
5. `intentar()` - 30 edges
6. `tabla()` - 26 edges
7. `aEuros()` - 24 edges
8. `cargarEn()` - 24 edges
9. `rellenar()` - 24 edges
10. `campo()` - 23 edges

## Surprising Connections (you probably didn't know these)
- `rango()` --calls--> `periodo()`  [EXTRACTED]
  test/entidades.test.js → src/entidades.js
- `evaluar()` --calls--> `crear()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/asistente.js
- `evaluarDatos()` --calls--> `crear()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/asistente.js
- `evaluarDatos()` --calls--> `abrir()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/db.js
- `evaluarDatos()` --calls--> `periodo()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/entidades.js

## Import Cycles
- None detected.

## Communities (23 total, 0 thin omitted)

### Community 0 - "src/asistente.js"
Cohesion: 0.10
Nodes (15): @huggingface/transformers@4.3.2, @huggingface/transformers, args, evaluar(), path, pc(), fs, path (+7 more)

### Community 1 - "backup.test.js"
Cohesion: 0.10
Nodes (28): { app, BrowserWindow, ipcMain, safeStorage, nativeTheme, dialog }, path, better-sqlite3@^13.2.0, better-sqlite3, archivosDe(), copiaAutomatica(), Database, esquemaDe() (+20 more)

### Community 2 - "package.json"
Cohesion: 0.06
Nodes (34): buscarActualizacion(), author, dependencies, electron-updater@^6.8.11, exceljs@^4.4.0, nodemailer@^10.6.1, qrcode@^1.5.4, description (+26 more)

### Community 3 - "config.js"
Cohesion: 0.15
Nodes (18): borrar(), ajuste(), AJUSTES, ajustes(), DEFECTOS, escribir(), guardar(), guardarAjustes() (+10 more)

### Community 4 - "consultas.js"
Cohesion: 0.08
Nodes (25): aFecha(), conCliente(), CONSULTAS, dias(), ejecutar(), euros(), falta(), filaFactura() (+17 more)

### Community 5 - "entidades.js"
Cohesion: 0.23
Nodes (16): anio(), anioDe(), como(), DOMINIO, fecha(), finMes(), FORMAS, iso() (+8 more)

### Community 6 - "mail.js"
Cohesion: 0.15
Nodes (23): leer(), crearTransporte(), emitido(), enviar(), enviarAutomatico(), enviarPrueba(), guardarSmtp(), historial() (+15 more)

### Community 7 - "informes.test.js"
Cohesion: 0.06
Nodes (42): IVA, CABECERAS, CAMPO_POR_CABECERA, celdaCsv(), eurosTexto(), ExcelJS, exportarLibroCsv(), exportarLibroXlsx() (+34 more)

### Community 8 - "recurrentes.test.js"
Cohesion: 0.16
Nodes (23): activar(), borrar(), ejecutar(), enMes(), fila(), generarAhora(), generarUna(), guardar() (+15 more)

### Community 9 - "pdf.js"
Cohesion: 0.07
Nodes (41): calcular(), dividir(), escalar(), RE_DECIMAS, TIPOS_IVA, validarLinea(), rellenarPlantilla(), construirHtml() (+33 more)

### Community 10 - "el"
Cohesion: 0.07
Nodes (120): enlace(), AYUDA, botonAyuda(), aCentimos(), aEuros(), aFecha(), aTextoEditable(), hoy() (+112 more)

### Community 11 - "entorno"
Cohesion: 0.15
Nodes (20): guardar(), obtener(), calcularDocumento(), emitir(), guardar(), validarIdentificacionCliente(), esFecha(), nombreArchivo() (+12 more)

### Community 12 - "nsis"
Cohesion: 0.09
Nodes (23): build, appId, asarUnpack, copyright, directories, extraResources, files, nsis (+15 more)

### Community 13 - "asistente-datos.js"
Cohesion: 0.25
Nodes (14): evaluarDatos(), conocido(), desconocidas(), extraer(), fichasDe(), preguntar(), recientes(), resolverConsulta() (+6 more)

### Community 14 - "asistente.test.js"
Cohesion: 0.16
Nodes (13): normalizar(), raices(), assert, base, CLAVES, embeber(), fs, idx (+5 more)

### Community 15 - "entidades.test.js"
Cohesion: 0.24
Nodes (8): clientes(), parciales(), parecida(), assert, hallar(), lista, rango(), test

### Community 16 - "crear"
Cohesion: 0.27
Nodes (10): crear(), buscar(), lexica(), mostrar(), relacionadasDe(), semantica(), vectorPregunta(), decodificar() (+2 more)

### Community 17 - "cobros.test.js"
Cohesion: 0.17
Nodes (19): borrar(), conEstado(), estadoCobro(), listar(), marcarCobrada(), METODOS, pendientes(), registrar() (+11 more)

### Community 18 - "ref_node_path"
Cohesion: 0.15
Nodes (11): { dialog, BrowserWindow, shell }, fs, os, path, registrar(), assert, fs, path (+3 more)

### Community 19 - "app.js"
Cohesion: 0.15
Nodes (19): contenido, menu, MENU_DE, mostrar(), navegar(), porcentaje, SECCIONES, montarAsistente() (+11 more)

### Community 20 - "descargar-modelo.js"
Cohesion: 0.25
Nodes (7): ARCHIVOS, crypto, DESTINO, fs, main(), path, sha256()

### Community 21 - "src/documentos.js"
Cohesion: 0.22
Nodes (17): borrar(), CAMPOS, convertir(), copiarLineas(), crearBorradorDesde(), estadoPresupuesto(), facturarAlbaranes(), fila() (+9 more)

### Community 22 - "src/clientes.js"
Cohesion: 0.18
Nodes (13): COLUMNAS, listar(), opcionalEntero(), t(), TIPOS_ID, validar(), IRPF, controlCif() (+5 more)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `clientes()` connect `entidades.test.js` to `el`, `entidades.js`, `asistente-datos.js`, `asistente.test.js`?**
  _High betweenness centrality (0.366) - this node is a cross-community bridge._
- **Should `src/asistente.js` be split into smaller, more focused modules?**
  _Cohesion score 0.10461538461538461 - nodes in this community are weakly interconnected._
- **Why does `normalizar()` connect `asistente.test.js` to `src/asistente.js`, `entidades.js`, `asistente-datos.js`, `entidades.test.js`?**
  _High betweenness centrality (0.092) - this node is a cross-community bridge._
- **Should `backup.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.10317460317460317 - nodes in this community are weakly interconnected._
- **Why does `build` connect `nsis` to `package.json`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.05853658536585366 - nodes in this community are weakly interconnected._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.14855072463768115 - nodes in this community are weakly interconnected._