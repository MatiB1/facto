# Graph Report - FACTO  (2026-11-28)

## Corpus Check
- 79 files · ~100,791 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 3, .woff2 3, .css 1)

## Summary
- 720 nodes · 2163 edges · 29 communities (28 shown, 1 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 142 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `929d8aa5`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- src/asistente.js
- ref_node_path
- package.json
- config.js
- consultas.js
- entidades.js
- mail.js
- informes.test.js
- main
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
- backup.js
- src/documentos.js
- muestras-pdf.js
- backup.test.js
- abrir
- main.js
- publicar.js
- evaluarDatos
- pdf.test.js

## God Nodes (most connected - your core abstractions)
1. `el()` - 88 edges
2. `registrar()` - 70 edges
3. `boton()` - 38 edges
4. `icono()` - 34 edges
5. `intentar()` - 33 edges
6. `construir()` - 32 edges
7. `rellenar()` - 26 edges
8. `tabla()` - 26 edges
9. `notificar()` - 25 edges
10. `aEuros()` - 24 edges

## Surprising Connections (you probably didn't know these)
- `factura()` --calls--> `emitir()`  [EXTRACTED]
  test/cobros.test.js → src/documentos.js
- `evaluar()` --calls--> `crear()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/asistente.js
- `evaluarDatos()` --calls--> `crear()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/asistente.js
- `evaluarDatos()` --calls--> `preguntar()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/asistente-datos.js
- `evaluarDatos()` --calls--> `abrir()`  [EXTRACTED]
  scripts/evaluar-asistente.js → src/db.js

## Import Cycles
- None detected.

## Communities (29 total, 1 thin omitted)

### Community 0 - "src/asistente.js"
Cohesion: 0.11
Nodes (13): @huggingface/transformers@4.3.2, @huggingface/transformers, fs, path, cargarModelo(), crypto, decodificar(), hashConocimiento() (+5 more)

### Community 1 - "ref_node_path"
Cohesion: 0.16
Nodes (9): ARCHIVOS, crypto, DESTINO, fs, main(), path, sha256(), fs (+1 more)

### Community 2 - "package.json"
Cohesion: 0.07
Nodes (33): author, dependencies, better-sqlite3@^13.2.0, electron-updater@^6.8.11, exceljs@^4.4.0, nodemailer@^10.6.1, qrcode@^1.5.4, description (+25 more)

### Community 3 - "config.js"
Cohesion: 0.13
Nodes (20): borrar(), ajuste(), AJUSTES, ajustes(), DEFECTOS, DISENO, DISENO_DEFECTO, escribir() (+12 more)

### Community 4 - "consultas.js"
Cohesion: 0.08
Nodes (26): admite(), aFecha(), conCliente(), CONSULTAS, dias(), ejecutar(), euros(), falta() (+18 more)

### Community 5 - "entidades.js"
Cohesion: 0.21
Nodes (17): anio(), anioDe(), como(), DOMINIO, fecha(), finMes(), FORMAS, iso() (+9 more)

### Community 6 - "mail.js"
Cohesion: 0.08
Nodes (47): leer(), crearTransporte(), emitido(), enviar(), enviarAutomatico(), enviarPrueba(), fallidos(), guardarSmtp() (+39 more)

### Community 7 - "informes.test.js"
Cohesion: 0.06
Nodes (42): IVA, CABECERAS, CAMPO_POR_CABECERA, celdaCsv(), eurosTexto(), ExcelJS, exportarLibroCsv(), exportarLibroXlsx() (+34 more)

### Community 8 - "main"
Cohesion: 0.22
Nodes (12): main(), hoy(), pad(), sumarDias(), capturarHtml(), construirHtml(), generarPdf(), htmlEjemplo() (+4 more)

### Community 9 - "pdf.js"
Cohesion: 0.06
Nodes (51): calcular(), dividir(), escalar(), RE_DECIMAS, TIPOS_IVA, validarLinea(), disenoValido(), { dialog, BrowserWindow, shell } (+43 more)

### Community 10 - "el"
Cohesion: 0.06
Nodes (137): montarActualizacion(), contenido, enlace(), menu, MENU_DE, mostrar(), navegar(), porcentaje (+129 more)

### Community 11 - "verifactu.test.js"
Cohesion: 0.14
Nodes (11): listar(), assert, fs, path, test, assert, test, AHORA (+3 more)

### Community 12 - "nsis"
Cohesion: 0.09
Nodes (23): build, appId, asarUnpack, copyright, directories, extraResources, files, nsis (+15 more)

### Community 13 - "asistente-datos.js"
Cohesion: 0.40
Nodes (9): conocido(), desconocidas(), extraer(), fichasDe(), preguntar(), recientes(), resolverConsulta(), normalizar() (+1 more)

### Community 14 - "asistente.test.js"
Cohesion: 0.17
Nodes (11): assert, base, CLAVES, embeber(), fs, idx, parametros, path (+3 more)

### Community 15 - "entidades.test.js"
Cohesion: 0.24
Nodes (8): clientes(), parciales(), parecida(), tipo(), assert, hallar(), lista, test

### Community 16 - "crear"
Cohesion: 0.39
Nodes (8): crear(), buscar(), lexica(), mostrar(), relacionadasDe(), semantica(), vectorPregunta(), raices()

### Community 17 - "cobros.test.js"
Cohesion: 0.24
Nodes (17): borrar(), conEstado(), estadoCobro(), listar(), marcarCobrada(), METODOS, pendientes(), registrar() (+9 more)

### Community 18 - "src/clientes.js"
Cohesion: 0.24
Nodes (12): COLUMNAS, listar(), opcionalEntero(), t(), TIPOS_ID, validar(), IRPF, validarIdentificacionCliente() (+4 more)

### Community 19 - "app.js"
Cohesion: 0.31
Nodes (11): montarAsistente(), abrir(), consultar(), cuerpoRespuesta(), pintarInicio(), pintarResultado(), sugerencias(), tarjeta() (+3 more)

### Community 20 - "backup.js"
Cohesion: 0.33
Nodes (10): archivosDe(), Database, esquemaDe(), esquemaEsperado(), exportar(), fs, path, podar() (+2 more)

### Community 21 - "src/documentos.js"
Cohesion: 0.22
Nodes (17): borrar(), CAMPOS, convertir(), copiarLineas(), crearBorradorDesde(), estadoPresupuesto(), facturarAlbaranes(), fila() (+9 more)

### Community 22 - "muestras-pdf.js"
Cohesion: 0.20
Nodes (8): { app }, destino, fs, logoDePrueba(), os, path, { spawn }, temporal

### Community 23 - "backup.test.js"
Cohesion: 0.20
Nodes (7): assert, Database, EMIT, fs, os, path, test

### Community 24 - "abrir"
Cohesion: 0.39
Nodes (7): better-sqlite3, abrir(), Database, MIGRACIONES, migrar(), assert, test

### Community 25 - "main.js"
Cohesion: 0.36
Nodes (6): { app, BrowserWindow, ipcMain, safeStorage, nativeTheme }, avisarActualizacion(), buscarActualizacion(), instalarActualizacion(), path, copiaAutomatica()

### Community 28 - "evaluarDatos"
Cohesion: 0.22
Nodes (9): args, evaluar(), evaluarDatos(), path, pc(), validarOpciones(), buscarNumero(), numeroDocumento() (+1 more)

### Community 29 - "pdf.test.js"
Cohesion: 0.22
Nodes (16): guardar(), obtener(), calcularDocumento(), emitir(), guardar(), esFecha(), nombreArchivo(), validar() (+8 more)

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `clientes()` connect `entidades.test.js` to `el`, `entidades.js`, `asistente-datos.js`?**
  _High betweenness centrality (0.368) - this node is a cross-community bridge._
- **Should `src/asistente.js` be split into smaller, more focused modules?**
  _Cohesion score 0.11428571428571428 - nodes in this community are weakly interconnected._
- **Why does `normalizar()` connect `asistente-datos.js` to `src/asistente.js`, `entidades.js`, `asistente.test.js`, `entidades.test.js`, `crear`?**
  _High betweenness centrality (0.108) - this node is a cross-community bridge._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06666666666666667 - nodes in this community are weakly interconnected._
- **Why does `registrar()` connect `cobros.test.js` to `src/asistente.js`, `config.js`, `mail.js`, `informes.test.js`, `main`, `pdf.js`, `verifactu.test.js`, `asistente-datos.js`, `asistente.test.js`, `crear`, `src/clientes.js`, `backup.js`, `src/documentos.js`, `main.js`, `evaluarDatos`, `pdf.test.js`?**
  _High betweenness centrality (0.092) - this node is a cross-community bridge._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.13230769230769232 - nodes in this community are weakly interconnected._
- **Should `consultas.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0773109243697479 - nodes in this community are weakly interconnected._