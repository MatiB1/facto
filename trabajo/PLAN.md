# PLAN — FACTO: facturación de escritorio para autónomos (inspirada en ContaSimple)

> Plan de ejecución para Claude Sonnet. Léelo entero antes de empezar. Ejecuta las fases en orden; no pases a la siguiente sin que su verificación pase.

## 0. Objetivo y alcance

App de escritorio para Windows (instalador .exe) que replica **solo el módulo de facturación** de ContaSimple, para autónomos y pequeños negocios de **península** (IVA, no IGIC/IPSI). Se distribuirá a otros usuarios, así que necesita un asistente de primer arranque.

**Incluye:**
- Clientes y productos/servicios (catálogo), importar clientes desde Excel.
- Facturas, facturas rectificativas, presupuestos y proformas, todos sobre **un mismo modelo y un mismo editor**.
- Numeración automática por serie, cálculo automático de IVA, recargo de equivalencia e IRPF.
- Facturas recurrentes que se generan solas (y opcionalmente se envían por email).
- PDF de cualquier documento: descargarlo o enviarlo por email (SMTP del usuario).
- Control de cobros (pendiente / parcial / cobrada / vencida).
- Informes: libro de facturas emitidas (Excel/CSV) y resumen trimestral para los modelos 303 y 130.
- Copia de seguridad / restauración y copias automáticas.
- **Verifactu fase 1**: registros inalterables con huella (hash) encadenada, QR en el PDF y facturas no editables tras emitirlas. El envío a la AEAT queda para la fase 2 (sección 4).

**Fuera de alcance (no lo implementes):** gastos y facturas recibidas, contabilidad, presentación de modelos, multiempresa, IGIC/IPSI, suplidos, modelo 349, facturas simplificadas (tickets), multimoneda, sincronización en la nube, auto-actualización, **estética** (habrá un pase de diseño aparte con Claude Design).

**Sobre `morluto/rea`:** no se usa. Es una herramienta de ingeniería inversa de binarios y apps; ContaSimple es una web SaaS cuyas funciones están documentadas públicamente, así que hacerle ingeniería inversa no aporta nada a este plan y podría incumplir sus condiciones de uso.

## 1. Reglas para el ejecutor

1. **Reutiliza antes de escribir.** Un solo modelo `documentos` y un solo editor sirven para los 4 tipos de documento. Una sola plantilla HTML de PDF para todos. No dupliques pantallas por tipo.
2. **Dependencias cerradas.** Solo estas: `electron`, `electron-builder`, `better-sqlite3`, `qrcode`, `nodemailer`, `exceljs`, `cross-env` (dev). Si crees que hace falta otra, para y justifícalo antes de añadirla.
3. **Sin estética.** HTML semántico (`<form>`, `<label>`, `<table>`, `<nav>`, `<dialog>`), clases con nombres descriptivos (`.doc-editor`, `.doc-lines`, `.totals`) y un `style.css` mínimo para que se pueda usar (layout básico, nada de colores ni tipografías). Sin frameworks de UI ni paso de build: JS vanilla con módulos ES.
4. **Dinero en céntimos enteros** (`INTEGER`). Nunca `float` para importes guardados.
5. **Todo en español** (UI, mensajes de error, nombres de dominio en código: `factura`, `cliente`, `serie`…).
6. **Seguridad Electron:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, CSP estricta en `index.html`, IPC solo mediante una API explícita expuesta en `preload.js` (nada de exponer `ipcRenderer` en bruto).
7. **Tests con `node:test`** para toda la lógica de negocio pura (cálculos, NIF, huella, fechas de recurrentes, numeración). Como `better-sqlite3` se compila para el ABI de Electron, ejecuta los tests con Electron en modo Node: `"test": "cross-env ELECTRON_RUN_AS_NODE=1 electron --test test/"`. Comprueba en la fase 1 que esto funciona; si no, crea un `test/run.js` que importe los tests y ejecútalo con `cross-env ELECTRON_RUN_AS_NODE=1 electron test/run.js`.
8. Cuando dejes un atajo con límite conocido, coméntalo así: `// shortcut: <límite>, <cuándo mejorarlo>`.

## 2. Arquitectura

```
facto/
  package.json            # scripts: start, test, dist
  main.js                 # ventana, single-instance, IPC handlers, arranque del scheduler
  preload.js              # contextBridge.exposeInMainWorld('api', {...})
  src/
    db.js                 # conexión, migraciones con PRAGMA user_version, triggers
    nif.js                # validación DNI/NIE/CIF
    calc.js               # cálculo de líneas, desglose de impuestos y totales (puro)
    documentos.js         # crear, guardar borrador, emitir, rectificar, convertir, duplicar
    verifactu.js          # huella SHA-256, encadenamiento, URL del QR
    recurrentes.js        # cálculo de próxima fecha + generación idempotente
    pdf.js                # rellena templates/documento.html y usa webContents.printToPDF
    mail.js               # nodemailer + safeStorage para la contraseña
    informes.js           # libro de emitidas, resumen 303/130
    excel.js              # importar clientes, exportar libro (exceljs)
    backup.js             # db.backup(), restaurar, copias automáticas
  renderer/
    index.html, app.js    # router por hash (#/facturas, #/clientes/12…)
    views/*.js            # una vista por pantalla
    style.css             # mínimo funcional
  templates/
    documento.html        # plantilla única de PDF
  test/*.test.js
```

Datos en `app.getPath('userData')/facto.db`. Copias automáticas en `userData/backups/`.

`app.requestSingleInstanceLock()` es obligatorio: dos instancias abiertas generarían recurrentes duplicadas.

## 3. Fases

### Fase 1 — Esqueleto
- `npm init`, Electron, `better-sqlite3`, `electron-builder install-app-deps` en `postinstall`.
- `main.js` con ventana segura, bloqueo de instancia única, `preload.js` con un `api.ping()`.
- `db.js` con sistema de migraciones (`PRAGMA user_version`), `PRAGMA foreign_keys = ON`, `journal_mode = WAL`.
- Router por hash con menú: Inicio, Facturas, Presupuestos, Proformas, Recurrentes, Clientes, Productos, Cobros, Informes, Configuración.

**Verificación:** `npm start` abre la ventana y navega entre secciones vacías; `npm test` ejecuta un test trivial que abre una BD `:memory:` con `better-sqlite3`.

### Fase 2 — Configuración del emisor y asistente de primer arranque
Tabla `config` (clave/valor JSON) y tabla `series`.
- **Asistente** (si no hay emisor configurado): nombre o razón social, NIF, dirección completa (calle, CP, población, provincia), email, teléfono, IBAN, logo (imagen guardada como data URL en `config`), retención IRPF por defecto (0, 1, 7, 15 o 19 %), IVA por defecto (21 %), días de vencimiento por defecto (30).
- `nif.js`: valida DNI, NIE y CIF con su dígito de control. Se usa en emisor y clientes españoles.
- Series por defecto: `F` (facturas), `R` (rectificativas), `P` (presupuestos), `PF` (proformas). El usuario puede crear más (p. ej. una serie por actividad). Formato del número: `{prefijo}{año}-{contador de 4 dígitos}` → `F2026-0001`. El contador se reinicia cada año.
- Pantalla de Configuración que edita lo mismo que el asistente + SMTP (fase 9) + opción "Abrir al iniciar Windows" (fase 10).

**Verificación:** tests de `nif.js` con NIF válidos e inválidos de los tres tipos (incluye casos de letra minúscula y espacios); el asistente aparece solo en el primer arranque.

### Fase 3 — Clientes, productos e importación desde Excel
- `clientes`: nombre, NIF (o ID fiscal extranjero + país + tipo de ID), dirección, CP, población, provincia, país (por defecto ES), email, teléfono, `recargo_equivalencia` (bool), IRPF por defecto opcional, días de vencimiento opcionales, notas. CRUD con búsqueda.
- `productos`: descripción, precio unitario (céntimos), tipo de IVA por defecto. CRUD.
- **Importar clientes** (`excel.js`): `.xlsx` o `.csv`. Mapea columnas por nombre de cabecera sin distinguir mayúsculas ni acentos (`Nombre`, `NIF`, `Dirección`, `CP`, `Población`, `Provincia`, `País`, `Email`, `Teléfono`). Botón "Descargar plantilla". Valida cada fila (nombre obligatorio, NIF válido si el país es ES) e importa las válidas en una transacción. Muestra un informe con las filas rechazadas y el motivo. Detecta duplicados por NIF y los omite.

**Verificación:** test de importación con un `.xlsx` de ejemplo en `test/fixtures/` que tenga filas válidas, un NIF inválido y un duplicado.

### Fase 4 — Motor de cálculo (`calc.js`, puro y testeado)
Entrada: líneas + régimen fiscal + flags del cliente + % IRPF. Salida: líneas calculadas, desglose por tipo y totales.

- Línea: `cantidad` (hasta 3 decimales), `precio_unitario` (céntimos), `descuento_pct`, `tipo_iva`. `base_linea = round(cantidad × precio × (1 − dto/100))`.
- **Desglose:** agrupa las bases por tipo de IVA y calcula `cuota = round(suma_bases × tipo / 100)` por grupo (no por línea).
- **Tipos de IVA:** 21, 10, 4.
- **Recargo de equivalencia** (si el cliente lo tiene activo): 5,2 % sobre el 21, 1,4 % sobre el 10 y 0,5 % sobre el 4, por grupo.
- **IRPF:** `retencion = round(base_total × irpf / 100)`.
- `total = base + IVA + RE − IRPF`.
- **Régimen fiscal del documento** (un selector en el editor; guarda el código Verifactu):
  | Régimen | Código Verifactu | Efecto | Mención legal en el PDF |
  |---|---|---|---|
  | General | `S1` | IVA por línea | — |
  | Exenta art. 20 LIVA | `E1` | IVA 0 | "Operación exenta de IVA según art. 20 de la Ley 37/1992" (el usuario puede elegir el apartado) |
  | Entrega/servicio intracomunitario | `E5` (entregas) / `N2` (servicios) | IVA 0, exige NIF-IVA del cliente | "Exenta art. 25 LIVA" / "Inversión del sujeto pasivo, art. 84 LIVA" según el caso |
  | Exportación | `E2` | IVA 0 | "Exenta art. 21 LIVA" |
  | Inversión del sujeto pasivo nacional | `S2` | IVA 0 en factura | "Inversión del sujeto pasivo, art. 84.Uno.2º LIVA" |
  | No sujeta | `N1`/`N2` | IVA 0 | "Operación no sujeta a IVA" |

  Verifica cada código y cada artículo contra la documentación oficial de Verifactu de la AEAT (lista de valores L9/L10 de calificación y exención) antes de fijarlos. Si algún dato no cuadra, corrige la tabla y déjalo anotado.

**Verificación:** tests de redondeo (líneas con céntimos sueltos que den resultados distintos según se redondee por línea o por grupo), multitipo (21+10+4 en la misma factura), RE, IRPF 15 y 7, descuentos y cantidades decimales. Los totales deben cuadrar exactamente.

### Fase 5 — Documentos (núcleo, reutilizado por los 4 tipos)
Tablas:
- `documentos`: `id`, `tipo` (`factura` | `rectificativa` | `presupuesto` | `proforma`), `serie_id`, `numero` (NULL en borrador), `estado` (`borrador` | `emitida`; los presupuestos además tienen `aceptado` | `rechazado` en un campo aparte `estado_presupuesto`), `fecha_emision`, `fecha_operacion` (opcional), `fecha_vencimiento`, `cliente_id`, **`cliente_snapshot` JSON**, **`emisor_snapshot` JSON**, `regimen`, `irpf_pct`, `forma_pago`, `notas`, totales guardados (`base`, `cuota_iva`, `cuota_re`, `retencion`, `total`), `desglose` JSON, campos de rectificativa (`rectifica_id`, `tipo_rectificativa` R1–R4, `motivo`), `origen_id` (presupuesto/proforma de la que viene), `recurrente_id`.
- `lineas`: `documento_id`, `orden`, `producto_id` (opcional), `descripcion`, `cantidad`, `precio_unitario`, `descuento_pct`, `tipo_iva`, `base`.

Comportamiento:
- **Editor único**: cliente (buscador con alta rápida), líneas (añadir desde catálogo o a mano, reordenar, borrar), régimen, IRPF, fechas, forma de pago, notas. Los totales se recalculan en vivo llamando a `calc.js` (el mismo módulo en main y renderer, o vía IPC).
- **Borrador**: editable y borrable. No tiene número.
- **Emitir** (solo facturas y rectificativas tienen efectos fiscales), en **una transacción**:
  1. Valida: emisor y cliente con NIF válido (o ID extranjero en intracomunitarias/exportación), al menos una línea, fecha de emisión ≥ fecha de la última factura emitida en esa serie (obligatorio para que la numeración sea correlativa).
  2. Asigna el siguiente número de la serie y el año.
  3. Guarda los snapshots de cliente y emisor y los totales calculados.
  4. Crea el registro Verifactu (fase 6).
- **Inmutabilidad**: triggers SQLite `BEFORE UPDATE` y `BEFORE DELETE` en `documentos` y `lineas` que hacen `RAISE(ABORT, ...)` si el documento es una factura o rectificativa emitida. Por eso el estado de cobro vive en otra tabla (fase 8). Los presupuestos y proformas emitidos sí pueden cambiar `estado_presupuesto`.
- **Listados** por tipo con filtros (fecha, cliente, estado, texto) y acciones: abrir, duplicar como borrador nuevo, PDF, enviar por email.
- **Duplicar** copia cliente y líneas a un borrador nuevo (reutiliza la misma función que convertir y recurrentes: `crearBorradorDesde(documentoOrigen, overrides)`).

**Verificación:** tests de numeración (correlativa, reinicio anual, rechazo de fecha anterior a la última emitida), de que el trigger impide editar o borrar una factura emitida y de que editar un cliente no cambia una factura ya emitida.

### Fase 6 — Verifactu, fase 1 (`verifactu.js`)
Base legal: RD 1007/2023 y Orden HAC/1177/2024. Descarga y sigue las especificaciones técnicas de la sede de la AEAT ("Detalle de las especificaciones técnicas para generación de la huella o hash" y "Características del QR"). Obligatorio para autónomos desde el 1 de julio de 2027.

- Tabla `registros_facturacion` (solo inserciones; triggers que impiden UPDATE y DELETE): `id`, `documento_id`, `tipo_registro` (`alta`), `id_emisor` (NIF), `num_serie`, `fecha_expedicion` (dd-mm-aaaa), `tipo_factura` (`F1`, `R1`–`R4`), `cuota_total`, `importe_total`, `huella_anterior`, `huella`, `fecha_hora_huso` (ISO 8601 con zona, p. ej. `2026-11-28T10:15:00+01:00`), `payload` JSON con todos los datos que pedirá el XML (desglose por tipo, régimen y calificación, destinatario, descripción, factura rectificada…), `estado_envio` (`pendiente`; lo usará la fase 2).
- **Huella**: SHA-256 en hexadecimal mayúsculas de la cadena
  `IDEmisorFactura=…&NumSerieFactura=…&FechaExpedicionFactura=…&TipoFactura=…&CuotaTotal=…&ImporteTotal=…&Huella=<huella del registro anterior o vacío>&FechaHoraHusoGenRegistro=…`
  El formato de los importes debe ser exactamente el que irá en el XML. La cadena es única por emisor (no por serie) y se crea dentro de la misma transacción que la emisión.
- **QR** (librería `qrcode`): URL de cotejo con `nif`, `numserie`, `fecha` e `importe`. Usa la URL de **pruebas** de la AEAT mientras `config.verifactu_entorno = 'pruebas'` y la de producción si vale `'produccion'`. Toma ambas URLs de la especificación oficial. En el PDF: tamaño de 30×40 mm, encima del contenido, con el texto "QR tributario". La leyenda "VERI*FACTU" **no** aparece hasta la fase 2, cuando se envíen los registros.
- Pantalla "Registros Verifactu" de solo lectura, con un botón "Verificar cadena" que recalcula todas las huellas y señala el primer registro roto.

**Verificación:** test con el ejemplo oficial de la especificación (la cadena de entrada y la huella esperada que vienen en el documento de la AEAT); test de encadenamiento de 3 facturas; test de que "Verificar cadena" detecta un registro alterado (altéralo saltándote el trigger en una BD de test).

### Fase 7 — PDF (`pdf.js` + `templates/documento.html`)
- Una sola plantilla para los 4 tipos. El título cambia: "Factura", "Factura rectificativa", "Presupuesto", "Factura proforma" (esta con la nota "Documento sin validez fiscal").
- Se genera en una `BrowserWindow` oculta con `webContents.printToPDF` (A4). Sin dependencias extra.
- Contenido obligatorio (art. 6 RD 1619/2012): número y serie, fecha de emisión, fecha de operación si es distinta, nombre, NIF y domicilio de emisor y cliente (**siempre desde los snapshots**), descripción, cantidad, precio, base, tipo y cuota por tipo, RE, retención, total, mención legal del régimen. En rectificativas: número y fecha de la factura rectificada y el motivo. Además: forma de pago, IBAN si es transferencia, vencimiento, logo y QR (solo en facturas y rectificativas).
- Acciones: "Ver PDF" (lo abre con `shell.openPath` desde un archivo temporal) y "Guardar PDF como…" (`dialog.showSaveDialog`). Nombre por defecto: `F2026-0001 - Cliente.pdf`.

**Verificación:** generar un PDF de cada tipo y revisarlo a mano contra la lista de campos obligatorios.

### Fase 8 — Rectificativas, presupuestos, proformas y cobros
- **Rectificativa**: botón "Rectificar" en una factura emitida → `crearBorradorDesde(factura, { tipo: 'rectificativa', rectifica_id, lineas en negativo })`. Rectificación **por diferencias**: el usuario deja solo las líneas que corrige. Se piden `tipo_rectificativa` (R1 error fundado en derecho / R4 resto, con una explicación breve en la UI) y `motivo`. Serie `R`.
- **Presupuesto → factura** y **proforma → factura**: botón "Convertir en factura" → borrador de factura con `origen_id`. El presupuesto pasa a `aceptado`.
- **Cobros**: tabla `cobros` (`documento_id`, `fecha`, `importe`, `metodo`: transferencia, efectivo, tarjeta, bizum, domiciliación, `notas`). El estado se calcula, no se guarda: `cobrada` si cobrado ≥ total, `parcial` si > 0, `vencida` si hay pendiente y ha pasado la fecha de vencimiento, y `pendiente` en el resto de casos. Botón "Marcar como cobrada" que crea un cobro por el importe pendiente. Pantalla de Cobros con pendientes y vencidas, y su total.
- **Inicio**: facturado en el mes y en el trimestre, pendiente de cobro, vencidas, borradores generados por recurrentes pendientes de revisar y envíos fallidos.

**Verificación:** tests de estado de cobro (incluye cobro parcial y la frontera del día de vencimiento) y de que la rectificativa referencia bien la original.

### Fase 9 — Email (`mail.js`)
- Configuración SMTP: host, puerto, seguridad (SSL o STARTTLS), usuario, contraseña (cifrada con `safeStorage` de Electron; nunca en texto plano en la BD), remitente. Botón "Enviar email de prueba". En la UI, una nota de que Gmail y Outlook necesitan una contraseña de aplicación.
- Plantilla de asunto y cuerpo con variables `{numero}`, `{cliente}`, `{total}`, `{vencimiento}`, `{emisor}`.
- "Enviar por email": diálogo con destinatario (el email del cliente por defecto, editable), asunto y cuerpo, y el PDF adjunto.
- Tabla `envios` (`documento_id`, `fecha`, `destinatario`, `estado` ok o error, `error`). Si un envío falla, no se pierde nada: queda en el Inicio con botón "Reintentar".

**Verificación:** prueba manual con una cuenta SMTP real o con un servidor de pruebas como Ethereal (nodemailer puede crear la cuenta de prueba); fuerza un error con una contraseña mala y comprueba que aparece en el Inicio.

### Fase 10 — Facturas recurrentes (`recurrentes.js`)
- Tabla `recurrentes`: `nombre`, `cliente_id`, `serie_id`, `plantilla` JSON (líneas, régimen, IRPF, forma de pago, notas), `periodicidad` (mensual, trimestral, semestral, anual), `dia_del_mes`, `fecha_inicio`, `fecha_fin` (opcional), `proxima_fecha`, `modo` (`borrador` | `emitir`), `enviar_email` (bool, solo si el modo es emitir), `activa`.
- `siguienteFecha(fecha, periodicidad, dia)`: si el día no existe en ese mes, usa el último día del mes (31 → 28/29 de febrero, 31 → 30 de abril).
- **Ejecución**: al arrancar la app y cada hora mientras está abierta. Para cada recurrente activa con `proxima_fecha ≤ hoy`, en una transacción: crea el documento con `crearBorradorDesde`, lo emite si el modo es `emitir`, avanza `proxima_fecha` y guarda una referencia en el documento. Repite mientras queden fechas pendientes, así un PC apagado durante dos meses genera las dos facturas.
  - La **fecha de emisión es la de hoy**, no la programada. Así no se rompe el orden correlativo de la serie. En las notas se indica el periodo facturado, con una variable de plantilla `{periodo}` (p. ej. "noviembre 2026").
  - `// shortcut: solo genera con la app abierta; si hace falta puntualidad exacta, añadir un servicio o una tarea programada de Windows`.
- Envío por email tras emitir, fuera de la transacción. Si falla, queda en `envios` con error.
- Texto variable en las descripciones de las líneas: `{mes}`, `{año}`, `{periodo}`.
- Configuración → "Abrir al iniciar Windows (minimizada)" con `app.setLoginItemSettings({ openAtLogin, args: ['--minimizada'] })`.
- Pantalla de Recurrentes: lista con próxima fecha, activar o pausar, editar (reutiliza el editor de documentos en modo plantilla) y "Generar ahora".

**Verificación:** tests de `siguienteFecha` (fin de mes, febrero bisiesto, trimestral, anual) y de idempotencia: ejecutar el generador dos veces seguidas no duplica documentos.

### Fase 11 — Informes (`informes.js`)
- **Libro de facturas emitidas**: filtro por fechas o trimestre. Columnas: fecha, número, cliente, NIF, base por tipo de IVA, cuotas, RE, retención y total. Incluye las rectificativas con importes negativos. Exporta a `.xlsx` (exceljs) y `.csv` (separador `;`, coma decimal y BOM UTF-8 para que el Excel español lo abra bien).
- **Resumen trimestral**:
  - Modelo 303 (IVA repercutido): base y cuota por tipo (21, 10, 4), RE, y bases de operaciones exentas, intracomunitarias, exportaciones e ISP por separado.
  - Modelo 130: ingresos acumulados desde el 1 de enero hasta el fin del trimestre y retenciones soportadas acumuladas. Avisa en pantalla de que los gastos no están en la app y que hay que añadirlos para calcular el pago fraccionado.
  - Solo cuentan facturas y rectificativas emitidas (ni borradores, ni presupuestos, ni proformas).

**Verificación:** test con un conjunto de facturas de distintos tipos, una rectificativa y una de otro trimestre; los totales del informe deben coincidir con la suma manual.

### Fase 12 — Copias de seguridad (`backup.js`)
- "Exportar copia": `db.backup(ruta)` a un `.facto-backup` elegido por el usuario.
- "Restaurar copia": valida que el archivo es SQLite con las tablas esperadas y un `user_version` ≤ al actual. Antes de nada hace una copia automática de la BD actual, sustituye el archivo, aplica migraciones y reinicia la app (`app.relaunch()`). Pide confirmación explicando que se reemplazan todos los datos.
- **Copia automática** al cerrar la app, como máximo una al día, en `userData/backups/`. Conserva las 10 últimas.

**Verificación:** exportar, crear una factura, restaurar y comprobar que la factura nueva ya no está y que existe la copia automática previa a la restauración.

### Fase 13 — Empaquetado
- `electron-builder` con target `nsis`: instalador por usuario (sin admin), acceso directo en el escritorio y en el menú inicio, `appId`, `productName: "Facto"`, idioma español. La desinstalación **no** borra `userData`.
- `npm run dist` genera `dist/Facto Setup x.y.z.exe`.
- Checklist manual en una instalación limpia: asistente → cliente → factura → emitir → PDF con QR → email → cobro → recurrente → informe → copia de seguridad → desinstalar y reinstalar conserva los datos.
- Nota para el README: sin firma de código, Windows SmartScreen mostrará un aviso al instalar (fase 2).

### Fase 14 — Inventario para el pase de diseño
Crea `SCREENS.md`: lista de pantallas, qué datos muestra cada una, sus acciones y estados (vacío, error, cargando), y los componentes reutilizados (editor de documento, tabla de listado, buscador de cliente, diálogo de email). Servirá como entrada del prompt de Claude Design. Máximo 2 páginas.

## 4. Fase 2 del producto (NO implementar ahora; solo dejar preparado)
Debe estar terminada **antes del 1 de julio de 2027** para poder seguir facturando con la app.
- Envío de registros a la AEAT (modo VERI*FACTU): servicio SOAP con el certificado digital del usuario (.p12/.pfx), primero en el entorno de pruebas. Con `payload` y `estado_envio` ya guardados, solo falta serializar el XML y enviarlo. Gestionar errores, reintentos y la cola de pendientes.
- Registros de anulación y de subsanación.
- Leyenda "VERI*FACTU" en el QR.
- Declaración responsable del productor del software (obligatoria al distribuirla a terceros).
- Firma de código del instalador y auto-actualización (`electron-updater`).

## 5. Supuestos tomados (corregir si no encajan)
- Un único emisor por instalación.
- Moneda EUR y precios sin IVA incluido.
- Rectificativas solo por diferencias.
- Las recurrentes se emiten con la fecha del día en que se generan.
- Facturas simplificadas (tickets) fuera por ahora.
