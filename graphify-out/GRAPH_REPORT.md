# Graph Report - facto  (2026-12-05)

## Corpus Check
- 90 files · ~101,678 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: (none) 3, .woff2 3, .csv 1)

## Summary
- 835 nodes · 2335 edges · 41 communities (40 shown, 1 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 217 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `97e91a1b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- src/asistente.js
- descargar-modelo.js
- devDependencies
- config.js
- consultas.js
- entidades.js
- mail.test.js
- informes.test.js
- fechas.js
- pdf.js
- el
- src/verifactu.js
- build
- asistente-datos.js
- asistente.test.js
- entidades.test.js
- crear
- cobros.test.js
- 3. Fases
- app.js
- backup.test.js
- src/documentos.js
- muestras-pdf.js
- registrar
- PARTE B — Lo que muestran las maquetas y falta en la app
- ipc.js
- excel.js
- 2. Fases
- clientes.test.js
- src/clientes.js
- 2. Fases
- nsis
- dependencies
- electron
- scripts
- Logo Facto (2a · La tecla grande)
- SCREENS — inventario de pantallas
- CLAUDE.md
- src/clientes.js
- main.js
- publicar.js

## God Nodes (most connected - your core abstractions)
1. `el()` - 90 edges
2. `registrar()` - 70 edges
3. `boton()` - 39 edges
4. `icono()` - 36 edges
5. `intentar()` - 35 edges
6. `construir()` - 32 edges
7. `notificar()` - 29 edges
8. `cargarEn()` - 28 edges
9. `tabla()` - 27 edges
10. `aEuros()` - 26 edges

## Surprising Connections (you probably didn't know these)
- `1. Decisiones ya tomadas` --references--> `aEuros()`  [INFERRED]
  PLAN-ASISTENTE.md → renderer/format.js
- `Panel del asistente (`renderer/asistente.js`, global: vive fuera de `#contenido`)` --references--> `cargarEn()`  [INFERRED]
  SCREENS.md → renderer/ui.js
- `0. Reglas` --references--> `el()`  [INFERRED]
  trabajo/PLAN-ESTETICA.md → renderer/ui.js
- `A5 — Diálogos existentes` --references--> `notificar()`  [INFERRED]
  trabajo/PLAN-ESTETICA.md → renderer/ui.js
- `B6 — Diálogo «Añadir desde mis productos»` --references--> `notificar()`  [INFERRED]
  trabajo/PLAN-ESTETICA.md → renderer/ui.js

## Import Cycles
- None detected.

## Communities (41 total, 1 thin omitted)

### Community 0 - "src/asistente.js"
Cohesion: 0.09
Nodes (17): @huggingface/transformers@4.3.2, @huggingface/transformers, args, evaluar(), path, pc(), fs, path (+9 more)

### Community 1 - "descargar-modelo.js"
Cohesion: 0.25
Nodes (7): ARCHIVOS, crypto, DESTINO, fs, main(), path, sha256()

### Community 2 - "devDependencies"
Cohesion: 0.33
Nodes (6): devDependencies, cross-env@^10.1.0, electron@^45.5.0, electron-builder@^26.18.0, cross-env, electron-builder

### Community 3 - "config.js"
Cohesion: 0.13
Nodes (17): ajuste(), AJUSTES, ajustes(), DEFECTOS, DISENO, DISENO_DEFECTO, escribir(), guardarAjustes() (+9 more)

### Community 4 - "consultas.js"
Cohesion: 0.08
Nodes (26): admite(), aFecha(), conCliente(), CONSULTAS, dias(), ejecutar(), euros(), falta() (+18 more)

### Community 5 - "entidades.js"
Cohesion: 0.23
Nodes (16): anio(), anioDe(), como(), DOMINIO, fecha(), finMes(), FORMAS, iso() (+8 more)

### Community 6 - "mail.test.js"
Cohesion: 0.25
Nodes (5): assert, cifrado, conFactura(), SMTP, test

### Community 7 - "informes.test.js"
Cohesion: 0.20
Nodes (9): exportarLibroXlsx(), assert, EMIT, ExcelJS, fs, linea(), os, path (+1 more)

### Community 8 - "fechas.js"
Cohesion: 0.47
Nodes (5): esFecha(), hoy(), pad(), sumarDias(), htmlEjemplo()

### Community 9 - "pdf.js"
Cohesion: 0.07
Nodes (39): 0. Objetivo, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Motor y plantillas, Fase 2 — Configuración y vista previa, Fase 3 — Asistente y cierre, PLAN-DISENO — Diseño personalizable de facturas y documentos, calcular() (+31 more)

### Community 10 - "el"
Cohesion: 0.07
Nodes (133): Fase 4 — Interfaz, 1. Decisiones ya tomadas, montarActualizacion(), enlace(), AYUDA, botonAyuda(), aCentimos(), aEuros() (+125 more)

### Community 11 - "src/verifactu.js"
Cohesion: 0.10
Nodes (39): crearTransporte(), emitido(), enviar(), enviarAutomatico(), enviarPrueba(), guardarSmtp(), nodemailer, obtenerSmtp() (+31 more)

### Community 12 - "build"
Cohesion: 0.15
Nodes (13): build, appId, asarUnpack, copyright, directories, extraResources, files, productName (+5 more)

### Community 13 - "asistente-datos.js"
Cohesion: 0.22
Nodes (18): evaluarDatos(), conocido(), desconocidas(), extraer(), fichasDe(), preguntar(), recientes(), resolverConsulta() (+10 more)

### Community 14 - "asistente.test.js"
Cohesion: 0.15
Nodes (12): Fase 1 — Motor de búsqueda e índice, assert, base, CLAVES, embeber(), fs, idx, parametros (+4 more)

### Community 15 - "entidades.test.js"
Cohesion: 0.29
Nodes (5): assert, hallar(), lista, rango(), test

### Community 16 - "crear"
Cohesion: 0.39
Nodes (8): crear(), buscar(), lexica(), mostrar(), relacionadasDe(), semantica(), vectorPregunta(), raices()

### Community 17 - "cobros.test.js"
Cohesion: 0.14
Nodes (28): Fase 2 — Lógica de negocio, 1.2 Las consultas: `src/consultas.js`, borrar(), conEstado(), estadoCobro(), listar(), marcarCobrada(), METODOS (+20 more)

### Community 18 - "3. Fases"
Cohesion: 0.07
Nodes (26): Aviso al instalar, Checklist manual en una instalación limpia, Cómo instalarlo, Desarrollo, Descargar, Facto, 0. Objetivo y alcance, 1. Reglas para el ejecutor (+18 more)

### Community 19 - "app.js"
Cohesion: 0.13
Nodes (20): contenido, menu, MENU_DE, mostrar(), navegar(), porcentaje, SECCIONES, ANCHO (+12 more)

### Community 20 - "backup.test.js"
Cohesion: 0.08
Nodes (35): better-sqlite3@^13.2.0, 0. Qué hace Contasimple (referencia) y qué copiamos, 1. Decisiones de diseño (ya tomadas), 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Base de datos (migración 9), Fase 3 — PDF y email, Fase 4 — Interfaz (+27 more)

### Community 21 - "src/documentos.js"
Cohesion: 0.28
Nodes (14): borrar(), CAMPOS, convertir(), copiarLineas(), crearBorradorDesde(), estadoPresupuesto(), facturarAlbaranes(), fila() (+6 more)

### Community 22 - "muestras-pdf.js"
Cohesion: 0.22
Nodes (8): { app }, destino, fs, logoDePrueba(), os, path, { spawn }, temporal

### Community 23 - "registrar"
Cohesion: 0.16
Nodes (23): activar(), borrar(), ejecutar(), enMes(), fila(), generarAhora(), generarUna(), guardar() (+15 more)

### Community 24 - "PARTE B — Lo que muestran las maquetas y falta en la app"
Cohesion: 0.10
Nodes (20): historial(), 0. Reglas, 3. Cómo comprobar visualmente (sin abrir ventanas), 4. Fuera de alcance, A1 — Base: CSS, fuente, CSP, sprite, menú, mensajes flotantes, A3 — Listados (documentos, clientes, productos, recurrentes, cobros), A4 — Editor de documento ([editor.js](renderer/views/editor.js)) — la fase más delicada, A5 — Diálogos existentes (+12 more)

### Community 25 - "ipc.js"
Cohesion: 0.15
Nodes (10): { dialog, BrowserWindow, shell }, fs, os, path, assert, fs, path, test (+2 more)

### Community 26 - "excel.js"
Cohesion: 0.21
Nodes (14): CABECERAS, CAMPO_POR_CABECERA, celdaCsv(), eurosTexto(), ExcelJS, exportarLibroCsv(), fechaTexto(), fs (+6 more)

### Community 27 - "2. Fases"
Cohesion: 0.13
Nodes (14): 0. Objetivo, 1.1 Reconocer cliente, periodo y número: `src/entidades.js` (puro, sin BD), 1.3 Cómo se combina con la búsqueda (`src/asistente.js` + `src/ipc.js`), 1.4 Mejoras del buscador de uso (fase 1), 1. Decisiones ya tomadas, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Buscador de uso (+6 more)

### Community 28 - "clientes.test.js"
Cohesion: 0.20
Nodes (12): IVA, plantillaClientes(), borrar(), guardar(), listar(), obtener(), t(), validar() (+4 more)

### Community 29 - "src/clientes.js"
Cohesion: 0.15
Nodes (23): main(), guardar(), obtener(), guardar(), calcularDocumento(), emitir(), guardar(), nuevo() (+15 more)

### Community 30 - "2. Fases"
Cohesion: 0.18
Nodes (10): 0. Qué se construye, 1. Decisiones ya tomadas, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 0 — Viabilidad del modelo, Fase 2 — Calidad: evaluación y calibrado, Fase 3 — Proceso principal e IPC, Fase 5 — Empaquetado (+2 more)

### Community 31 - "nsis"
Cohesion: 0.20
Nodes (10): nsis, allowToChangeInstallationDirectory, artifactName, createDesktopShortcut, createStartMenuShortcut, deleteAppDataOnUninstall, installerLanguages, language (+2 more)

### Community 32 - "dependencies"
Cohesion: 0.17
Nodes (14): author, dependencies, electron-updater@^6.8.11, exceljs@^4.4.0, nodemailer@^10.6.1, qrcode@^1.5.4, description, main (+6 more)

### Community 33 - "electron"
Cohesion: 0.40
Nodes (3): api, { contextBridge, ipcRenderer, webFrame }, DOMINIOS

### Community 34 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, dist, evaluar-asistente, postinstall, publicar, start, test

### Community 35 - "Logo Facto (2a · La tecla grande)"
Cohesion: 0.33
Nodes (5): Colores, En la app, Logo Facto (2a · La tecla grande), Tipografía, Zona de respeto y tamaños

### Community 36 - "SCREENS — inventario de pantallas"
Cohesion: 0.33
Nodes (5): Configuración → Diseño de los documentos (`views/diseno.js`, `#/configuracion?seccion=diseno`), Panel del asistente (`renderer/asistente.js`, global: vive fuera de `#contenido`), Pantallas, PDF (plantilla única `templates/documento.html`; 4 estilos con `<body class="plantilla-…">` y variables CSS `--acento`, `--acento-texto`, `--sobre-acento`, `--fuente`, `--alto-logo`), SCREENS — inventario de pantallas

### Community 38 - "src/clientes.js"
Cohesion: 0.20
Nodes (14): borrar(), COLUMNAS, listar(), opcionalEntero(), t(), TIPOS_ID, validar(), IRPF (+6 more)

### Community 39 - "main.js"
Cohesion: 0.21
Nodes (10): { app, BrowserWindow, ipcMain, safeStorage, nativeTheme }, avisarActualizacion(), buscarActualizacion(), instalarActualizacion(), path, electron, capturarHtml(), construirHtml() (+2 more)

### Community 40 - "publicar.js"
Cohesion: 0.29
Nodes (3): version, { execSync }, fs

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `1.2 Las consultas: `src/consultas.js`` connect `cobros.test.js` to `2. Fases`, `el`, `config.js`, `src/documentos.js`?**
  _High betweenness centrality (0.148) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `el()` (e.g. with `Fase 4 — Interfaz` and `Componentes reutilizados (`ui.js`)`) actually correct?**
  _`el()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `src/asistente.js` be split into smaller, more focused modules?**
  _Cohesion score 0.09359605911330049 - nodes in this community are weakly interconnected._
- **Why does `aEuros()` connect `el` to `cobros.test.js`, `2. Fases`?**
  _High betweenness centrality (0.140) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `icono()` (e.g. with `Fase 4 — Interfaz` and `Componentes reutilizados (`ui.js`)`) actually correct?**
  _`icono()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `config.js` be split into smaller, more focused modules?**
  _Cohesion score 0.13438735177865613 - nodes in this community are weakly interconnected._
- **Why does `registrar()` connect `cobros.test.js` to `src/asistente.js`, `config.js`, `src/clientes.js`, `main.js`, `informes.test.js`, `fechas.js`, `src/verifactu.js`, `asistente-datos.js`, `asistente.test.js`, `crear`, `backup.test.js`, `src/documentos.js`, `registrar`, `PARTE B — Lo que muestran las maquetas y falta en la app`, `ipc.js`, `excel.js`, `clientes.test.js`, `src/clientes.js`?**
  _High betweenness centrality (0.122) - this node is a cross-community bridge._