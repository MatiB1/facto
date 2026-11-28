# Graph Report - FACTO  (2026-11-28)

## Corpus Check
- 60 files · ~48,199 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: .woff2 3, (none) 2, .css 1)

## Summary
- 510 nodes · 1635 edges · 15 communities
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 102 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- config.js
- backup.test.js
- package.json
- config.js
- editor.js
- el
- mail.js
- registrar
- registrar
- pdf.js
- views/documentos.js
- crud.js
- aEuros
- views/documentos.js
- app.js

## God Nodes (most connected - your core abstractions)
1. `el()` - 72 edges
2. `registrar()` - 61 edges
3. `icono()` - 32 edges
4. `construir()` - 32 edges
5. `intentar()` - 30 edges
6. `boton()` - 29 edges
7. `tabla()` - 26 edges
8. `aEuros()` - 24 edges
9. `rellenar()` - 24 edges
10. `notificar()` - 23 edges

## Surprising Connections (you probably didn't know these)
- `entorno()` --calls--> `abrir()`  [EXTRACTED]
  test/helpers.js → src/db.js
- `factura()` --calls--> `emitir()`  [EXTRACTED]
  test/cobros.test.js → src/documentos.js
- `conFactura()` --calls--> `guardarSmtp()`  [EXTRACTED]
  test/mail.test.js → src/mail.js
- `navegar()` --calls--> `el()`  [EXTRACTED]
  renderer/app.js → renderer/ui.js
- `entorno()` --calls--> `guardar()`  [EXTRACTED]
  test/helpers.js → src/clientes.js

## Import Cycles
- None detected.

## Communities (15 total, 0 thin omitted)

### Community 0 - "config.js"
Cohesion: 0.10
Nodes (26): COLUMNAS, listar(), opcionalEntero(), t(), TIPOS_ID, validar(), ajuste(), AJUSTES (+18 more)

### Community 1 - "backup.test.js"
Cohesion: 0.12
Nodes (26): better-sqlite3@^13.2.0, better-sqlite3, archivosDe(), copiaAutomatica(), Database, esquemaDe(), esquemaEsperado(), exportar() (+18 more)

### Community 2 - "package.json"
Cohesion: 0.05
Nodes (47): buscarActualizacion(), author, build, appId, copyright, directories, files, nsis (+39 more)

### Community 3 - "config.js"
Cohesion: 0.10
Nodes (27): IVA, CABECERAS, CAMPO_POR_CABECERA, celdaCsv(), eurosTexto(), ExcelJS, exportarLibroCsv(), exportarLibroXlsx() (+19 more)

### Community 4 - "editor.js"
Cohesion: 0.19
Nodes (26): sumarDias(), campo(), campoArea(), campoBuscador(), confirmar(), dialogo(), envolver(), icono() (+18 more)

### Community 5 - "el"
Cohesion: 0.20
Nodes (27): ancho(), aviso(), campoOpciones(), campoRadios(), campoSegmentos(), casilla(), el(), ICONO_AVISO (+19 more)

### Community 6 - "mail.js"
Cohesion: 0.09
Nodes (39): leer(), crearTransporte(), emitido(), enviar(), enviarAutomatico(), enviarPrueba(), fallidos(), guardarSmtp() (+31 more)

### Community 7 - "registrar"
Cohesion: 0.15
Nodes (24): sumarDias(), activar(), borrar(), ejecutar(), enMes(), fila(), generarAhora(), generarUna() (+16 more)

### Community 8 - "registrar"
Cohesion: 0.06
Nodes (76): borrar(), guardar(), obtener(), borrar(), conEstado(), estadoCobro(), listar(), marcarCobrada() (+68 more)

### Community 9 - "pdf.js"
Cohesion: 0.06
Nodes (41): { app, BrowserWindow, ipcMain, safeStorage, nativeTheme, dialog }, path, api, { contextBridge, ipcRenderer, webFrame }, DOMINIOS, electron, calcular(), dividir() (+33 more)

### Community 10 - "views/documentos.js"
Cohesion: 0.16
Nodes (19): aFecha(), estado(), filtros(), menuAcciones(), ESTADOS_COBRO, METODOS, render(), tarjeta() (+11 more)

### Community 11 - "crud.js"
Cohesion: 0.36
Nodes (8): aCentimos(), aTextoEditable(), campoSelect(), num, controlCampo(), formulario(), tipoCampo(), vistaCrud()

### Community 12 - "aEuros"
Cohesion: 0.38
Nodes (9): aEuros(), barras(), comparar(), FECHA, graficoMeses(), MES, MES_LARGO, render() (+1 more)

### Community 14 - "views/documentos.js"
Cohesion: 0.20
Nodes (28): hoy(), accionesCabecera(), boton(), cargarEn(), rellenar(), tabla(), vacio(), crud (+20 more)

### Community 19 - "app.js"
Cohesion: 0.20
Nodes (8): contenido, enlace(), menu, MENU_DE, navegar(), porcentaje, SECCIONES, vistas

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `registrar()` connect `registrar` to `config.js`, `backup.test.js`, `config.js`, `mail.js`, `registrar`, `pdf.js`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.10160427807486631 - nodes in this community are weakly interconnected._
- **Why does `electron` connect `pdf.js` to `package.json`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Should `backup.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.11693548387096774 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.04698581560283688 - nodes in this community are weakly interconnected._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0967741935483871 - nodes in this community are weakly interconnected._
- **Should `mail.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08585858585858586 - nodes in this community are weakly interconnected._