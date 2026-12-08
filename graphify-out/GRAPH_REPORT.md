# Graph Report - FACTO  (2026-12-08)

## Corpus Check
- 82 files · ~120,512 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 3, .woff2 3, .css 1)

## Summary
- 911 nodes · 2577 edges · 42 communities (41 shown, 1 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 241 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b4efd31d`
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
- descargar-modelo.js
- nsis
- asistente-datos.js
- asistente.test.js
- db.js
- crear
- registrar
- src/clientes.js
- app.js
- excel.js
- src/documentos.js
- ipc.js
- backup.test.js
- abrir
- evaluar-asistente.js
- entidades.test.js
- 2. Fases
- main.js
- verifactu.test.js
- 2. Fases
- publicar.js
- fechas.js
- preload.js
- 2. Fases
- Logo Facto (2a · La tecla grande)
- registrar
- CLAUDE.md
- src/clientes.js
- nifValido
- scripts
- devDependencies

## God Nodes (most connected - your core abstractions)
1. `el()` - 94 edges
2. `registrar()` - 74 edges
3. `boton()` - 42 edges
4. `intentar()` - 39 edges
5. `icono()` - 36 edges
6. `construir()` - 33 edges
7. `notificar()` - 30 edges
8. `campo()` - 29 edges
9. `rellenar()` - 29 edges
10. `cargarEn()` - 28 edges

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

## Communities (42 total, 1 thin omitted)

### Community 0 - "src/asistente.js"
Cohesion: 0.13
Nodes (10): fs, path, crypto, decodificar(), hashConocimiento(), PANTALLAS, PARAMETROS, punto() (+2 more)

### Community 1 - "ocr.js"
Cohesion: 0.14
Nodes (23): aFecha(), ANCLAS, aNif(), aNumero(), CAMPOS, coincide(), COLUMNAS, componentes() (+15 more)

### Community 2 - "package.json"
Cohesion: 0.12
Nodes (21): author, dependencies, better-sqlite3@^13.2.0, electron-updater@^6.8.11, exceljs@^4.4.0, @huggingface/transformers@4.3.2, nodemailer@^10.6.1, qrcode@^1.5.4 (+13 more)

### Community 3 - "config.js"
Cohesion: 0.08
Nodes (39): ajuste(), AJUSTES, ajustes(), DEFECTOS, DISENO, DISENO_DEFECTO, disenoValido(), errorPlantillaAlbaran() (+31 more)

### Community 4 - "consultas.js"
Cohesion: 0.08
Nodes (26): admite(), aFecha(), conCliente(), CONSULTAS, dias(), ejecutar(), euros(), falta() (+18 more)

### Community 5 - "entidades.js"
Cohesion: 0.17
Nodes (21): anio(), anioDe(), buscarNumero(), como(), DOMINIO, fecha(), finMes(), FORMAS (+13 more)

### Community 6 - "mail.js"
Cohesion: 0.09
Nodes (37): crearTransporte(), emitido(), enviar(), enviarAutomatico(), enviarPrueba(), guardarSmtp(), historial(), nodemailer (+29 more)

### Community 7 - "informes.test.js"
Cohesion: 0.15
Nodes (15): exportarLibroXlsx(), COLUMNAS, emitidas(), p2(), rango(), resumenTrimestral(), SUMABLES, assert (+7 more)

### Community 8 - "backup.test.js"
Cohesion: 0.15
Nodes (18): archivosDe(), copiaAutomatica(), Database, esquemaDe(), esquemaEsperado(), exportar(), fs, path (+10 more)

### Community 9 - "pdf.js"
Cohesion: 0.07
Nodes (49): Fase 3 — PDF y email, 0. Objetivo, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Motor y plantillas, Fase 2 — Configuración y vista previa, Fase 3 — Asistente y cierre, PLAN-DISENO — Diseño personalizable de facturas y documentos (+41 more)

### Community 10 - "el"
Cohesion: 0.05
Nodes (156): Fase 4 — Interfaz, 1. Decisiones ya tomadas, montarActualizacion(), contenido, enlace(), menu, MENU_DE, mostrar() (+148 more)

### Community 11 - "descargar-modelo.js"
Cohesion: 0.18
Nodes (8): crypto, fs, main(), MODELOS, path, sha256(), fs, path

### Community 12 - "nsis"
Cohesion: 0.08
Nodes (24): build, appId, asarUnpack, copyright, directories, extraResources, files, npmRebuild (+16 more)

### Community 13 - "asistente-datos.js"
Cohesion: 0.36
Nodes (10): conocido(), desconocidas(), extraer(), fichasDe(), numerosDe(), preguntar(), recientes(), resolverConsulta() (+2 more)

### Community 14 - "asistente.test.js"
Cohesion: 0.15
Nodes (12): Fase 1 — Motor de búsqueda e índice, assert, base, CLAVES, embeber(), fs, idx, parametros (+4 more)

### Community 15 - "db.js"
Cohesion: 0.33
Nodes (8): better-sqlite3, abrir(), Database, MIGRACIONES, migrar(), TRIGGERS, assert, test

### Community 16 - "crear"
Cohesion: 0.39
Nodes (8): crear(), buscar(), lexica(), mostrar(), relacionadasDe(), semantica(), vectorPregunta(), raices()

### Community 17 - "registrar"
Cohesion: 0.15
Nodes (27): Fase 2 — Lógica de negocio, 1.2 Las consultas: `src/consultas.js`, borrar(), conEstado(), estadoCobro(), listar(), marcarCobrada(), METODOS (+19 more)

### Community 18 - "src/clientes.js"
Cohesion: 0.07
Nodes (26): Aviso al instalar, Checklist manual en una instalación limpia, Cómo instalarlo, Desarrollo, Descargar, Facto, 0. Objetivo y alcance, 1. Reglas para el ejecutor (+18 more)

### Community 19 - "app.js"
Cohesion: 0.31
Nodes (11): montarAsistente(), abrir(), consultar(), cuerpoRespuesta(), pintarInicio(), pintarResultado(), sugerencias(), tarjeta() (+3 more)

### Community 20 - "excel.js"
Cohesion: 0.13
Nodes (19): CABECERAS, CAMPO_POR_CABECERA, celdaCsv(), eurosTexto(), ExcelJS, exportarLibroCsv(), fechaTexto(), fs (+11 more)

### Community 21 - "src/documentos.js"
Cohesion: 0.14
Nodes (34): guardar(), obtener(), obtener(), anular(), calcularDocumento(), CAMPOS, copiarLineas(), crearBorradorDesde() (+26 more)

### Community 22 - "ipc.js"
Cohesion: 0.12
Nodes (15): electron, { app }, destino, fs, logoDePrueba(), main(), os, path (+7 more)

### Community 23 - "backup.test.js"
Cohesion: 0.15
Nodes (24): activar(), borrar(), ejecutar(), enMes(), fila(), generarAhora(), generarUna(), guardar() (+16 more)

### Community 24 - "abrir"
Cohesion: 0.10
Nodes (20): 0. Reglas, 3. Cómo comprobar visualmente (sin abrir ventanas), 4. Fuera de alcance, A1 — Base: CSS, fuente, CSP, sprite, menú, mensajes flotantes, A3 — Listados (documentos, clientes, productos, recurrentes, cobros), A4 — Editor de documento ([editor.js](renderer/views/editor.js)) — la fase más delicada, A5 — Diálogos existentes, A6 — Inicio, Configuración, Informes, Verifactu (+12 more)

### Community 25 - "evaluar-asistente.js"
Cohesion: 0.25
Nodes (7): args, evaluar(), evaluarDatos(), path, pc(), validarOpciones(), numeroDocumento()

### Community 26 - "entidades.test.js"
Cohesion: 0.24
Nodes (8): clientes(), parciales(), parecida(), tipo(), assert, hallar(), lista, test

### Community 27 - "2. Fases"
Cohesion: 0.13
Nodes (14): 0. Objetivo, 1.1 Reconocer cliente, periodo y número: `src/entidades.js` (puro, sin BD), 1.3 Cómo se combina con la búsqueda (`src/asistente.js` + `src/ipc.js`), 1.4 Mejoras del buscador de uso (fase 1), 1. Decisiones ya tomadas, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Buscador de uso (+6 more)

### Community 28 - "main.js"
Cohesion: 0.38
Nodes (5): { app, BrowserWindow, ipcMain, safeStorage, nativeTheme }, avisarActualizacion(), buscarActualizacion(), instalarActualizacion(), path

### Community 29 - "verifactu.test.js"
Cohesion: 0.15
Nodes (12): cadenaHuella(), calcularHuella(), listar(), verificarCadena(), assert, fs, path, test (+4 more)

### Community 30 - "2. Fases"
Cohesion: 0.18
Nodes (10): 0. Qué se construye, 1. Decisiones ya tomadas, 2. Fases, 3. Supuestos (corregir si no encajan), Fase 0 — Viabilidad del modelo, Fase 2 — Calidad: evaluación y calibrado, Fase 3 — Proceso principal e IPC, Fase 5 — Empaquetado (+2 more)

### Community 31 - "publicar.js"
Cohesion: 0.29
Nodes (3): version, { execSync }, fs

### Community 32 - "fechas.js"
Cohesion: 0.47
Nodes (5): esFecha(), hoy(), pad(), sumarDias(), htmlEjemplo()

### Community 33 - "preload.js"
Cohesion: 0.40
Nodes (3): api, { contextBridge, ipcRenderer, webFrame }, DOMINIOS

### Community 34 - "2. Fases"
Cohesion: 0.22
Nodes (8): 0. Qué hace Contasimple (referencia) y qué copiamos, 1. Decisiones de diseño (ya tomadas), 2. Fases, 3. Supuestos (corregir si no encajan), Fase 1 — Base de datos (migración 9), Fase 4 — Interfaz, Fase 5 — Cierre, PLAN-ALBARANES — Albaranes e integración con la factura

### Community 35 - "Logo Facto (2a · La tecla grande)"
Cohesion: 0.33
Nodes (5): Colores, En la app, Logo Facto (2a · La tecla grande), Tipografía, Zona de respeto y tamaños

### Community 36 - "registrar"
Cohesion: 0.29
Nodes (8): sharp@^0.35.6, sharp, ajustarAfin(), ajustarRobusto(), aplicar(), cargarImagen(), registrar(), resolver()

### Community 38 - "src/clientes.js"
Cohesion: 0.36
Nodes (7): borrar(), COLUMNAS, listar(), opcionalEntero(), t(), TIPOS_ID, validar()

### Community 39 - "nifValido"
Cohesion: 0.43
Nodes (6): controlCif(), nifValido(), normalizar(), tipoNif(), assert, test

### Community 40 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, dist, evaluar-asistente, postinstall, publicar, start, test

### Community 41 - "devDependencies"
Cohesion: 0.33
Nodes (6): devDependencies, cross-env@^10.1.0, electron@^45.5.0, electron-builder@^26.18.0, cross-env, electron-builder

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `1.2 Las consultas: `src/consultas.js`` connect `registrar` to `el`, `2. Fases`, `src/documentos.js`, `informes.test.js`?**
  _High betweenness centrality (0.147) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `el()` (e.g. with `Fase 4 — Interfaz` and `Componentes reutilizados (`ui.js`)`) actually correct?**
  _`el()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `src/asistente.js` be split into smaller, more focused modules?**
  _Cohesion score 0.13071895424836602 - nodes in this community are weakly interconnected._
- **Why does `aEuros()` connect `el` to `registrar`, `2. Fases`?**
  _High betweenness centrality (0.139) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `intentar()` (e.g. with `Componentes reutilizados (`ui.js`)` and `SCREENS — inventario de pantallas`) actually correct?**
  _`intentar()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `ocr.js` be split into smaller, more focused modules?**
  _Cohesion score 0.14153846153846153 - nodes in this community are weakly interconnected._
- **Why does `registrar()` connect `registrar` to `fechas.js`, `ocr.js`, `package.json`, `config.js`, `src/clientes.js`, `informes.test.js`, `backup.test.js`, `mail.js`, `asistente-datos.js`, `asistente.test.js`, `crear`, `excel.js`, `src/documentos.js`, `ipc.js`, `backup.test.js`, `evaluar-asistente.js`, `main.js`, `verifactu.test.js`?**
  _High betweenness centrality (0.134) - this node is a cross-community bridge._