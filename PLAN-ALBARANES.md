# PLAN-ALBARANES — Albaranes e integración con la factura

> Plan de ejecución para Claude Sonnet. Léelo entero antes de empezar. Ejecuta las fases en orden y encadénalas sin pedir permiso entre ellas; para solo si la verificación de una fase falla y no sabes arreglarla, o si dudas de verdad. Las reglas de `trabajo/PLAN.md` (sección 1) siguen vigentes: un solo modelo `documentos`, un solo editor, una sola plantilla de PDF, dinero en céntimos, todo en español, tests con `node:test`, atajos comentados con `// shortcut: …`.
> Antes de la primera búsqueda en el código: `graphify query "<pregunta>"` (regla de `CLAUDE.md`). Al terminar cada fase que toque código: `graphify update .`.
> Pruebas visuales: **siempre** con `FACTO_OCULTA=1` (nunca abrir ventanas visibles).

## 0. Qué hace Contasimple (referencia) y qué copiamos

Según su documentación pública ([crear albaranes](https://blog.contasimple.com/2019/11/como-crear-albaranes/), [gestionar albaranes y presupuestos](https://www.contasimple.com/academia/como-gestionar-albaranes-y-presupuestos/), [precios](https://www.contasimple.com/precios/)):

| Función de Contasimple | En Facto |
|---|---|
| Sección "Albaranes" con "Nuevo albarán", número automático y correlativo, varias líneas | **Sí**: nuevo tipo `albaran`, serie `A`, formato `A2026-0001` |
| Estado **Pendiente / Facturado** | **Sí** (derivado de un enlace albarán → factura) |
| "Facturar albarán": crea la factura y el albarán pasa a Facturado | **Sí** |
| Facturar parcialmente: editas la factura nueva antes de emitirla | **Sí** (la factura nace en borrador, ya editable) |
| Seleccionar varios albaranes y "Facturar albaranes seleccionados" → una sola factura | **Sí**, con la restricción de mismo cliente (ver 2.3) |
| PDF y envío por email del albarán | **Sí** (gratis: lo da el modelo único de documento) |
| Control de stock al facturar | **No** (Facto no tiene stock) |

**Fuera de alcance (no lo implementes, solo menciónalo en el informe final):** stock, albarán sin precios ("sin valorar"), presupuesto → albarán, deshacer el estado "Facturado" a mano, albaranes de proveedor, firma/conformidad de entrega.

## 1. Decisiones de diseño (ya tomadas)

1. **Albarán = un `documentos` más**, `tipo = 'albaran'`, no fiscal (igual que presupuesto/proforma): sin NIF obligatorio, sin Verifactu, sin triggers de inmutabilidad, sin cobros. `FISCALES` **no** cambia. `emitir` ya lo trata bien; al emitir recibe número y snapshots. Un albarán emitido no se edita (igual que un presupuesto): para cambios, "Duplicar como borrador".
2. **El enlace vive en el albarán**: columna nueva `documentos.factura_id INTEGER REFERENCES documentos(id) ON DELETE SET NULL`. Estado derivado: `factura_id IS NULL` → pendiente; si no → facturado. No se reutiliza `origen_id` (es 1:1 para presupuestos; aquí hay N albaranes → 1 factura).
   - Se enlaza **al crear el borrador** de factura (como `convertir` marca el presupuesto como aceptado al instante).
   - `ON DELETE SET NULL` hace que borrar el borrador de factura devuelva los albaranes a *pendiente* sin código extra. Una factura emitida no se puede borrar (trigger), así que el enlace queda fijo.
3. **Trazabilidad en la factura**: la factura creada lleva en `notas` la línea `Albaranes: A2026-0001, A2026-0002` (antes de las notas del primer albarán, si las hay). Sin líneas-cabecera ni columnas nuevas.
4. **El albarán es valorado** (con precios, base, IVA y total), porque la factura copia esas líneas.

## 2. Fases

### Fase 1 — Base de datos (migración 9)

SQLite no permite cambiar un `CHECK`, y `documentos`/`series` los tienen sobre `tipo`. Hay que **reconstruir ambas tablas** (procedimiento oficial de 12 pasos de SQLite).

1. **`src/db.js`, función `migrar`**: ahora cada migración corre dentro de `db.transaction`, y `PRAGMA foreign_keys` es un no-op dentro de una transacción. Cambia `migrar` así: antes del bucle `db.pragma('foreign_keys = OFF')`; dentro de cada transacción, tras `db.exec`, ejecuta `db.pragma('foreign_key_check')` y lanza si devuelve filas; en un `finally` tras el bucle, `db.pragma('foreign_keys = ON')`. **Sin esto, `DROP TABLE documentos` borraría en cascada todas las líneas** (`lineas.documento_id ... ON DELETE CASCADE`). `abrir` debe seguir dejando `foreign_keys = 1` (lo comprueba `test/db.test.js`).
2. **Añade al final de `MIGRACIONES`** (nunca edites las existentes) un script que:
   - Reconstruye `series` (`CREATE TABLE series_nueva` con el `CHECK` ampliado a `'albaran'`, copiar, `DROP`, `RENAME`) e inserta `('albaran','A','Albaranes')`.
   - Reconstruye `documentos` igual: mismas columnas que hoy **más** `factura_id INTEGER REFERENCES documentos(id) ON DELETE SET NULL`, `CHECK` de `tipo` ampliado. Copia con `INSERT INTO documentos_nueva (<columnas explícitas>) SELECT <columnas explícitas> FROM documentos`.
   - Recrea lo que el `DROP` se lleva: los índices `documentos_numero` y `documentos_cliente` y los **dos triggers** `documentos_emitidos_no_update` / `_no_delete` (copia el texto exacto de la migración 4). Los triggers de `lineas` y las FKs de otras tablas no se tocan (se resuelven por nombre).
3. **Tests** (`test/db.test.js`, y uno nuevo si hace falta): crea una BD, aplica a mano `MIGRACIONES.slice(0, 8)` con `user_version = 8`, inserta una factura **emitida con 2 líneas, un cobro y un registro Verifactu**, llama a `migrar` y comprueba: `user_version = 9`, las líneas/cobro/registro siguen ahí con sus datos, el trigger sigue impidiendo editar la factura emitida, existe la serie `A`, se puede insertar un documento `tipo = 'albaran'`, y `PRAGMA foreign_key_check` vacío.

**Verificación:** `npm test` en verde, incluido el test de migración con datos.

### Fase 2 — Lógica de negocio

1. **`src/series.js`**: añade `'albaran'` a `TIPOS`. **`src/documentos.js`**: añade `'albaran'` a `TIPOS` (no a `FISCALES`; no a `CAMPOS`: `factura_id` no lo edita el usuario ni lo copia `crearBorradorDesde`).
2. **`obtener`**: añade `factura_numero` (subconsulta al número de la factura enlazada) para que la UI pueda enlazarla. **`listar`**: añade `d.factura_id` y `factura_numero` al `SELECT`, y un filtro `estado_albaran` (`'pendiente'` → `d.factura_id IS NULL`, `'facturado'` → `IS NOT NULL`) con el mismo estilo que los filtros existentes.
3. **`facturarAlbaranes(db, ids, opciones)`** (exportarla), todo en una transacción:
   - Valida: al menos un id; todos existen, son `albaran`, están `emitida` y tienen `factura_id` nulo (mensaje que nombre el albarán problemático: `El albarán A2026-0002 ya está facturado en F2026-0007`); **mismo `cliente_id`**; mismos `regimen`, `apartado_exencion` e `irpf_pct` (si no, error claro: no mezclar regímenes en una factura).
   - Crea el borrador con `crearBorradorDesde(db, ids[0], { tipo: 'factura', lineas: <líneas de todos, en orden de fecha y luego id, vía copiarLineas>, notas: <'Albaranes: …' + notas del primero> , origen_id: null }, opciones)`. Comprueba que `crearBorradorDesde` ya pone la serie de facturas, el vencimiento del cliente y copia régimen/IRPF/forma de pago.
   - `UPDATE documentos SET factura_id = ? WHERE id IN (…)` y devuelve la factura.
4. **`src/ipc.js`**: canal `'documentos:facturarAlbaranes': (ids) => documentos.facturarAlbaranes(db, ids)`. **`preload.js`**: añade `'facturarAlbaranes'` a la lista de `documentos` (`test/ipc.test.js` comprueba que coinciden).
5. **Tests** (`test/albaranes.test.js`; añádelo a `test/run.js` si ese archivo no lo descubre solo). Usa `entorno()` de `test/helpers.js`: `emitir('2026-11-01', {}, 'albaran')`.
   - Numeración `A2026-0001`, `A2026-0002`; emitir un albarán a un cliente **sin NIF** funciona; no genera registro en `registros_facturacion`.
   - Facturar 2 albaranes del mismo cliente → 1 borrador de factura con las líneas de ambos y los totales correctos; ambos albaranes con `factura_id`; `notas` contiene los dos números.
   - Rechazos: cliente distinto, albarán ya facturado, albarán en borrador, lista vacía, régimen o IRPF distintos.
   - Borrar el borrador de factura → los albaranes vuelven a pendiente. Emitir la factura → los albaranes siguen facturados y la factura es inmutable (trigger).
   - Duplicar un albarán facturado → el duplicado es pendiente.
   - Un albarán emitido **no** aparece en `informes.libroEmitidas`, ni en `cobros.pendientes`, ni en el resumen de `inicio`.

**Verificación:** `npm test` en verde.

### Fase 3 — PDF y email

- **`src/pdf.js`**: `TITULOS.albaran = 'Albarán'`; sin QR (ya sale solo en `fiscal`), sin aviso de "sin validez fiscal" (es un albarán, no una proforma). Revisa `pagoHtml` y `templates/documento.html`: para un albarán no debe salir el bloque de forma de pago / vencimiento / IBAN (condiciona por tipo en `pdf.js`, no dupliques la plantilla). Comprueba `nombreArchivo` (`A2026-0001 - Cliente.pdf`).
- **`src/mail.js`**: mira cómo `preparar` redacta asunto y cuerpo por defecto; si dice "factura" fijo, haz que respete el tipo (como ya haga con presupuesto/proforma; si no distingue ninguno, déjalo y anótalo en el informe).
- Añade a `test/pdf.test.js` un caso: el HTML de un albarán tiene el título "Albarán", sus líneas y total, y no contiene el QR.

**Verificación:** `npm test`; genera el PDF de un albarán con la app oculta (`FACTO_OCULTA=1`) o con el test de `pdf.test.js` y revísalo a mano.

### Fase 4 — Interfaz

Busca todos los sitios con `grep -rn "proforma" renderer src templates test preload.js SCREENS.md` y revisa cada uno; esto es lo conocido:

1. **`renderer/app.js`**: entrada de menú `['albaranes', 'Albaranes', <icono>]` entre Presupuestos y Proformas. Reutiliza un icono ya existente del sprite de `index.html` (no dibujes uno nuevo). **`renderer/views/index.js`**: `albaranes: vistaDocumentos({ ruta: 'albaranes', tipos: ['albaran'], tipoNuevo: 'albaran', nombre: 'albarán', nuevo: 'Nuevo albarán' })`. Revisa que el plural `albaranes` y el texto "Todavía no hay albaranes" salgan bien en `documentos.js` (usa `def.ruta`).
2. **`renderer/views/clientes.js`**: `RUTA_DE.albaran = 'albaranes'` (documentos del cliente).
3. **`renderer/views/editor.js`**: `NOMBRES.albaran = 'Albarán'`, `MASCULINO.albaran = true`, `SECCIONES.albaranes = 'Albaranes'`. Deja los campos como están (vencimiento y forma de pago quedan visibles; no es un problema funcional). Para un albarán **emitido**:
   - Insignia de cabecera: pendiente → `estado('pendiente', 'Pendiente de facturar')`; facturado → `estado('aceptado', 'Facturado')` (reutiliza los estilos que ya existen; no añadas CSS) y un enlace `#/facturas/<factura_id>` con `factura_numero` (o "Factura en borrador").
   - Acción principal "Facturar albarán" (solo si `!factura_id`): `window.api.documentos.facturarAlbaranes([doc.id])` y navegar a `#/facturas/<id>`, igual que `convertir`.
4. **`renderer/views/documentos.js`** (listado) cuando `def.tipos` incluye `albaran`:
   - Filtro "Estado": Todos / Borrador / Emitida / **Pendiente de facturar** / **Facturado**; en `leerFiltro`, los dos últimos viajan como `estado_albaran` (hoy lo no-borrador/emitida se envía como `estado_cobro`: no lo rompas).
   - Columna "Facturación" con la insignia (pendiente / facturado + número de factura enlazado) en lugar de "Cobro".
   - Primera columna con casillas, **solo habilitadas** en albaranes emitidos y sin facturar. Botón de cabecera "Facturar seleccionados" (deshabilitado sin selección) que llama a `facturarAlbaranes(ids)` y navega a la factura creada; los errores del backend (cliente distinto, etc.) se muestran con `intentar(mensajes, …)`. En el menú de fila: "Facturar" para los pendientes.
   - Actualiza `insigniaEstado` para `albaran`.
5. **Configuración → series**: comprueba que el selector de tipo de serie ofrece "Albarán" (si se alimenta de `series.TIPOS`/lista fija, añádelo).

**Verificación:** con `FACTO_OCULTA=1` (y capturas con las herramientas de Playwright/REA que ya uses en el proyecto, nunca una ventana visible): crear 2 albaranes del mismo cliente → emitir → seleccionar ambos → "Facturar seleccionados" → se abre el borrador de factura con las líneas y la nota de albaranes → editar una línea (facturación parcial) → emitir → volver al listado y ver ambos "Facturado" con el enlace. Repetir con un albarán de otro cliente seleccionado a la vez: error legible y nada cambia. Borrar el borrador de factura y ver los albaranes otra vez pendientes.

### Fase 5 — Cierre

- `npm test` completo en verde. `graphify update .`.
- Actualiza `SCREENS.md` (pantalla Albaranes: listado con selección múltiple, estados vacío/error/cargando, acciones) y una línea en `README.md` si lista funciones. **No** edites `trabajo/PLAN.md`.
- Informe final (corto): qué se hizo, qué quedó fuera (lista de la sección 0), y cualquier desvío del plan con su motivo.

## 3. Supuestos (corregir si no encajan)

- Un albarán emitido no se edita; se duplica. (Contasimple quizá permite editar albaranes pendientes; Facto mantiene la regla común a todos los documentos emitidos.)
- Todos los albaranes de una factura deben ser del mismo cliente, régimen e IRPF.
- Facturación parcial = editar el borrador de factura; el albarán queda "Facturado" aunque se quiten líneas. Límite conocido: lo no facturado no se reasigna a otro albarán. Comentarlo en `facturarAlbaranes` con `// shortcut: …`.
- Una factura rectificativa no devuelve el albarán a pendiente.
