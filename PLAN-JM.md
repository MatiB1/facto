# Plan: cambios pedidos por el cliente (JM)

Modelos de referencia: `trabajo/FACTURA - copia.pdf` (factura) y `trabajo/WhatsApp Image 2026-12-05 at 16.54.39.jpeg` (albarán).

Decisiones ya tomadas por el usuario:
- El diseño "talonario" (como los modelos) es el diseño por defecto.
- El albarán lleva la rejilla de productos de la foto. El usuario puede editarla desde Ajustes. Si guarda una estructura no válida, se le explica el error y no se guarda. No hay escaneo de imágenes: la app funciona sin internet.
- Se pueden borrar albaranes y facturas emitidas, porque son pruebas, siempre con un aviso muy claro.
- En Ajustes → Series se define el formato del número y el último número usado.
- La dirección de entrega es un quinto bloque del editor. En el PDF va dentro del recuadro del cliente.

## Contrato compartido (lo crea la fase A; B y C lo usan)

### Datos (`src/db.js`, migración nueva al final de `MIGRACIONES`)
- `documentos.direccion_entrega TEXT NOT NULL DEFAULT ''`
- `documentos.descuento_pp_pct REAL NOT NULL DEFAULT 0`: descuento por pronto pago, entre 0 y 100 %, sobre el documento entero.
- `series.formato TEXT NOT NULL DEFAULT '{PREFIJO}{AAAA}-{N:4}'`: reproduce exactamente la numeración actual.

### Cálculo (`src/calc.js`)
- `calcular({ ..., descuento_pp_pct = 0 })`. El resultado añade `sumas` (la suma de las bases de las líneas antes del descuento) y `descuento_pp` (en céntimos, `sumas - base`).
- El descuento se aplica a la base de cada grupo de IVA con `dividir` (redondeo existente), y las cuotas se calculan sobre la base ya descontada. La retención (IRPF) se calcula sobre la base descontada.
- Con `descuento_pp_pct = 0` el resultado es idéntico al actual (no deben fallar los tests existentes).

### Numeración (`src/series.js`, `emitir` en `src/documentos.js`)
- Marcadores del formato: `{PREFIJO}`, `{AAAA}` (año con 4 cifras), `{AA}` (año con 2 cifras), `{N:k}` (contador con k cifras, k entre 1 y 8). Todo lo demás es texto literal.
- El formato es válido si tiene exactamente un `{N:k}`, al menos un `{AA}` o `{AAAA}` (el contador sigue reiniciándose cada año) y como máximo 40 caracteres. Si no lo es, se muestra un mensaje en español que explica qué falta.
- `series.actualizar(db, id, { formato, ultimo })`: `ultimo` es el último número usado en el año actual y se guarda en `contadores`. Se rechaza si el siguiente número que saldría ya existe en `documentos.numero`.
- `series.listar` devuelve también `formato` y `ultimo` (el del año actual, 0 si no hay).
- IPC: `series:actualizar`, expuesta en `preload.js` como `window.api.series.actualizar(id, datos)`.

### Borrado (`documentos.borrar(db, id, { forzar })`)
- Borrador: igual que ahora.
- Documento emitido: solo con `forzar: true`. Si no, lanza `Este documento está emitido. Para borrarlo hay que confirmarlo.`
- Con `forzar`, en una transacción:
  - Se borran sus cobros, envíos y su registro de facturación.
  - Los triggers que lo impiden (`documentos_emitidos_no_delete`, `registros_no_delete` y los de líneas, si molestan) se quitan y se vuelven a crear con el mismo SQL. Sácalo a constantes reutilizadas, sin duplicar el texto.
  - Los albaranes que tuviera enlazados vuelven a "pendiente" (ya ocurre por `ON DELETE SET NULL`).
  - Si es una factura que tiene una rectificativa, se rechaza: `Borra antes la rectificativa X.`
  - Si su número es el último del contador de su serie y año, el contador baja 1, para que la siguiente factura reutilice el número.
- IPC: `documentos:borrar` acepta `(id, opciones)`.

### Albarán → factura (`facturarAlbaranes`)
- La factura copia `direccion_entrega` y `descuento_pp_pct` del primer albarán (el más antiguo).
- `documentos.obtener` devuelve `albaranes: [{ id, numero, fecha_emision }]` en las facturas que los tienen (consulta por `factura_id`).

### Diseño (`src/config.js`)
- `DISENO.plantillas` añade `'talonario'`, que pasa a ser la plantilla de `DISENO_DEFECTO`.
- El diseño añade el campo `aviso` (texto, máximo 500 caracteres y 8 saltos de línea). Por defecto, el texto "ATENCIÓN" del modelo: «Es obligación del cliente revisar la mercancía antes de firmar el conforme. Si faltase algún artículo, hágalo reflejar en la parte de atrás del documento. De no ser así, lamentablemente no se podrá atender ninguna reclamación.»
- **Compatibilidad**: un diseño guardado sin `aviso` debe seguir siendo válido al leerlo (se completa con los valores por defecto). Hay un precedente: el commit `f2a7389` arregló un fallo por un diseño guardado.
- Ajuste nuevo `plantilla_albaran`: `{ columnas: [[{ titulo, unidad: 'Litros'|'Cantidad', productos: [string] }], [...]] }`, con exactamente 2 columnas. El valor por defecto es el contenido de la foto, transcrito tal cual.
  - Columna 1:
    - «Línea de Productos Químicos» (unidad Litros): Jabón lavavajillas máquina, Abrillantador lavavajillas, Jabón manual para vajilla, Desengrasante plancha, Desengrasante universal, Fregasuelos bioalcohol, Gel de manos para baños, Desinfectante general, Limpiacristales líquido, Jabón + abrillantador máquina, Lejía.
    - «Línea Celulosa/Papel Aluminio/Papel Film» (Cantidad): Pack mecha extra, Pack higiénico industrial, Papel térmico 80x80, Papel térmico tpv, Rollo papel aluminio 30, Rollo papel aluminio 40, Pack papel film de 30, Pack papel film de 45, Toallas de papel tissu.
    - «Línea Envases Comida Para Llevar» (Cantidad): Bolsas papel Kraft con asa, Cajas Kraft comida, Envases bisagra PP 500 c.c., Envases bisagra PP 750 c.c., Envases bisagra PP 1000 c.c., Envase pollo + tapas, Tapas vasos cartón 240 c.c., Vasos cartón decor 240 c.c.
  - Columna 2:
    - «Línea Varios/Bolsas Basura y Guantes de Nitrilo» (Cantidad): Bolsa basura 52x58, Bolsa basura 85x105, Bolsa basura 115x150, Bolsas camiseta 42x53, Cepillos de barrer, Fregonas algodón o microfibra, Guantes nitrilo negros, Guantes nitrilo azules, Guantes satinados, Gorros cocina desechables, Nanas industrial 60 gr., Caja de piedras limpieza plancha, Rollo bayeta estampada, Rollo trapo plancha, Pack salvauñas grande, Pack de bayetas microfibra.
    - «Línea de Servilletas de Papel y Manteles Polipropileno» (Cantidad): Mantelin 30x40, Servilletas 20x20, Servilletas 30x30, Servilletas 40x40, Servilletas miniservi, Servilletas.
  - Validación (mensaje claro si falla): 2 columnas, cada familia con título no vacío, unidad válida y al menos 1 producto. Como máximo 45 filas por columna, contando cabeceras de familia y productos, para que quepa en un A4 junto a "Otros productos".
- Los documentos que no son albarán ignoran `plantilla_albaran`.

## Fases

**A. Backend** (en primer lugar, sola): `src/db.js`, `src/calc.js`, `src/series.js`, `src/documentos.js`, `src/config.js`, `src/ipc.js`, `preload.js` y sus tests en `test/`.

**B. PDF** (después de A, en paralelo con C): `templates/documento.html`, `src/pdf.js`, `test/pdf.test.js`.
- Plantilla `talonario`. Las demás plantillas no cambian.
- Cabecera de tres zonas:
  - Izquierda: los datos del emisor (nombre, NIF, dirección, teléfono, email).
  - Centro: el logo.
  - Derecha: el recuadro "ATENCIÓN" con `diseno.aviso`.
- Debajo, una fila con `FECHA 31 ENERO 2026` a la izquierda y `FACTURA <número>` a la derecha (o el título del tipo correspondiente).
- Recuadro del cliente: CLIENTE … NIF; DOMICILIO; LOCALIDAD / PROVINCIA / CP; y ENTREGA EN (factura) o DIRECCIÓN DE ENTREGA (albarán).
- **Factura y otros tipos**:
  - Tabla con CANTIDAD | PRODUCTO | PVP (precio unitario) | IMPORTE.
  - Encima de las líneas, la fila `ALBARÁN Nº <números>` si `doc.albaranes` tiene alguno.
  - Totales a la derecha: Sumas, Dto. pronto pago (solo si es mayor que 0, con el %), Base imponible, una fila "IVA x %" por tipo, recargo e IRPF si existen, y TOTAL A PAGAR.
  - Mención legal, pago y notas como hasta ahora.
- **Albarán**:
  - Rejilla a dos columnas con `plantilla_albaran`: cabecera de familia con su unidad, y por producto Cantidad | Producto | PVP.
  - Una línea del albarán rellena la fila cuyo producto coincide, sin distinguir mayúsculas, tildes ni espacios sobrantes. La primera coincidencia ocupa la fila; las repetidas y las que no coinciden van a "Otros productos - Conforme el cliente", al final de la columna 2, con filas vacías hasta un mínimo de 6.
  - Abajo a la izquierda: Base imponible, Descuento P.P., I.V.A. %, TOTAL.
  - Tiene que caber en un A4.
- `htmlEjemplo` (la vista previa de Ajustes) también tiene que servir para ver un albarán con el diseño talonario.

**C. Interfaz** (después de A, en paralelo con B): `renderer/**`, `src/conocimiento.js` (y su índice si hay un script que lo genera).
- Editor: un quinto bloque, el fieldset "Entrega", con el campo "Dirección de entrega" (textarea corta). Un campo "Dto. pronto pago %" en "Pago y notas". El panel de totales muestra Sumas y el descuento cuando no es 0. En albaranes, el campo descripción tiene un `<datalist>` con los productos de `plantilla_albaran`.
- Botón "Eliminar" en albaranes y facturas emitidos, con variante peligro y un diálogo de confirmación que avisa claramente: «¡Cuidado! Vas a borrar un documento emitido…». Explica que solo debe usarse con pruebas, que rompe la numeración correlativa y el registro Verifactu, y que no se puede deshacer. Después de confirmar llama a `borrar(id, { forzar: true })`.
- Ajustes → Series: por cada serie, los campos "Formato" (con ayuda sobre los marcadores y un ejemplo del siguiente número) y "Último número usado", más un botón Guardar.
- Ajustes → Diseño:
  - La opción de plantilla "Talonario".
  - El campo "Aviso (ATENCIÓN)".
  - El editor de la "Plantilla de albarán": dos textareas, una por columna. Formato: las líneas `# Título | Litros` abren una familia y las demás son productos.
  - Un botón "Restaurar la plantilla original".
  - Los errores de validación se muestran sin guardar.
- `conocimiento.js`: actualiza la entrada `borrar-factura` (ahora se pueden borrar los documentos emitidos de prueba, con aviso) y añade una entrada breve sobre el formato de numeración y la dirección de entrega.

**E. Arreglar los pendientes de A** (solo backend: `src/recurrentes.js`, `src/entidades.js`, `src/series.js`, `src/documentos.js` y sus tests):
- Recurrentes: la plantilla guarda `direccion_entrega` y `descuento_pp_pct` y los aplica al generar.
- Asistente: los números de documento con cualquier formato se reconocen, comparando con los números reales de la BD en vez de con el patrón fijo.
- Series: `crear` y `actualizar` rechazan un formato que pueda chocar con otra serie, con un mensaje claro. Al emitir, si el número ya existe, sale un mensaje en español en lugar del error de SQLite.

**D. Importar albarán manuscrito (OCR sin internet)**
- D1, el motor:
  - Usa `@huggingface/transformers` (ya instalado), un modelo de manuscrito como TrOCR y, si hace falta, un OCR de texto impreso para localizar las filas.
  - Los modelos se descargan al instalar, con `scripts/descargar-modelo.js`, que fija la revisión y el SHA-256. En uso no hay conexión.
  - Recibe una foto, localiza las filas impresas de `plantilla_albaran` y lee la cantidad y el PVP escritos a mano, además del cliente, la fecha y la dirección de entrega.
  - Devuelve las propuestas, cada una con su confianza.
- D2, la integración:
  - Un botón "Importar albarán escaneado" en Albaranes.
  - Una pantalla de revisión en la que el usuario corrige y acepta, y que crea un **borrador** de albarán. Nunca se emite automáticamente.
  - Opcional: leer la lista de productos de una plantilla en blanco para rellenar el editor de la plantilla.

## Reglas para todas las fases
- No revertir los cambios sin commitear que ya hay en el árbol de trabajo (la retirada de Verifactu de la interfaz y del QR). No hacer commits.
- La CLI `graphify` no está instalada en este entorno: se lee el código directamente, buscando solo lo necesario.
- Cambios mínimos y siguiendo el estilo del código. Tests: `npm test` en verde al terminar.
