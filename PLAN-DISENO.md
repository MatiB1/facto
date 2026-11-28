# PLAN-DISENO — Diseño personalizable de facturas y documentos

> Plan de ejecución para Claude Sonnet. Léelo entero antes de empezar. Ejecuta las fases en orden y encadénalas sin pedir permiso entre ellas. Para solo si una verificación falla y no sabes arreglarla, o si dudas de verdad. Siguen vigentes las reglas de `trabajo/PLAN.md` (sección 1): una sola plantilla HTML de PDF, todo en español, sin dependencias nuevas, CSP intacta, tests con `node:test`, cambios quirúrgicos y atajos con `// shortcut: …`.
> Antes de la primera búsqueda en el código: `graphify query "<pregunta>"` (regla de `CLAUDE.md`). Al terminar cada fase que toque código: `graphify update .`.
> Pruebas visuales: **siempre** con `FACTO_OCULTA=1` y un `--user-data-dir` temporal. Nunca ventanas visibles ni la BD real del usuario.

## 0. Objetivo

El usuario elige cómo se ven sus PDF (facturas, rectificativas, presupuestos, proformas y albaranes) en **Configuración → Diseño**, con una vista previa en vivo:
- **Plantilla**, con 4 estilos: Clásica, Moderna, Minimalista y Elegante.
- **Color de acento**: 8 colores de muestra más uno libre.
- **Tipografía**: Sans, Serif o Redondeada. Solo fuentes del sistema Windows; no se incrustan fuentes.
- **Tamaño del logo**: pequeño, mediano o grande.
- **Texto del pie** (opcional, máximo 300 caracteres). Por ejemplo «Gracias por su confianza» o, en sociedades, los datos del Registro Mercantil.

Un único diseño para todos los tipos de documento. El diseño **no** se congela al emitir: un PDF se genera siempre con el diseño actual. Lo legal (datos, importes, QR) no cambia, solo la presentación.

**Fuera de alcance:**
- Editor libre de plantillas (arrastrar bloques, HTML del usuario).
- Diseños distintos por tipo de documento o por serie.
- Fuentes descargadas o incrustadas.
- Cambiar los textos legales o los títulos.

## 1. Decisiones ya tomadas

1. **Una sola `templates/documento.html`**. Cada plantilla es un bloque de CSS que se activa con `<body class="plantilla-<id>">`; el HTML es el mismo. Las diferencias de maquetación se hacen con CSS: grid, `order`, bandas de color, bordes, alineaciones.
   - Variables CSS en `:root`: `--acento`, `--acento-texto` (versión del acento legible como texto sobre blanco), `--sobre-acento` (texto sobre un relleno de acento), `--fuente` y `--alto-logo`.
   - La CSP de la plantilla no cambia: estilos en línea, sin scripts ni fuentes externas.
2. **Invariantes legales en todas las plantillas** (con tests):
   - Todos los campos obligatorios del art. 6 RD 1619/2012 que ya salen hoy.
   - El **QR tributario arriba del todo**, antes de cualquier otro contenido, con el texto «QR tributario:» encima y un tamaño entre 30 y 40 mm. No va sobre un fondo de color: siempre sobre blanco.
   - «BORRADOR» en los borradores, «Documento sin validez fiscal» en las proformas y la mención legal del régimen.
   - Texto principal negro o casi negro, nunca del color de acento. El acento es para rellenos, filetes y títulos.
3. **Contraste automático**. En `src/pdf.js`:
   - `--sobre-acento` es `#fff` o `#111`, el que dé más contraste con el acento (luminancia relativa WCAG).
   - `--acento-texto` es el acento oscurecido en pasos hasta alcanzar un contraste ≥ 4,5:1 sobre blanco.
   - Así, un amarillo claro elegido por el usuario sigue siendo legible.
4. **Cómo son las 4 plantillas.** Hazlas distintas de verdad, no solo cambiando el color. Que un usuario elija entre ellas viendo las miniaturas:
   - **Clásica**: la actual, ordenada. Filetes finos, la cabecera de la tabla subrayada con el acento y el total en una caja con borde de acento.
   - **Moderna**:
     - El QR arriba sobre blanco.
     - Debajo, una banda de cabecera rellena de acento con el título, el número y las fechas en `--sobre-acento`. El logo y tus datos van fuera de la banda o en una tarjeta blanca dentro, para que el logo no quede sobre color.
     - Cabecera de tabla rellena de acento y filas con un fondo alterno muy suave.
     - El total en un bloque relleno de acento.
   - **Minimalista**: mucho aire, sin bordes en la tabla (solo separadores muy claros), etiquetas pequeñas en versalitas grises. El acento solo en el número del total y en un filete fino arriba.
   - **Elegante**: títulos en serif, cabecera centrada (logo, nombre y debajo los datos), filetes dobles finos en acento y el total destacado en serif grande.
5. **Configuración**:
   - Nuevo ajuste `diseno_pdf` en `AJUSTES` de `src/config.js`.
   - Valor por defecto: `{ plantilla: 'clasica', color: '#0b4fd6', fuente: 'sans', logo: 'mediano', pie: '' }`.
   - Validación estricta: plantilla y fuente de su lista; color `/^#[0-9a-f]{6}$/i`; logo de su lista; pie de texto ≤ 300 caracteres y sin saltos de línea de más de 3.
   - Pilas de fuentes:
     - sans: `"Segoe UI", Arial, sans-serif`;
     - serif: `Georgia, Cambria, "Times New Roman", serif`;
     - redondeada: `"Trebuchet MS", "Segoe UI", sans-serif`.
   - Alturas de logo: 14, 20 y 28 mm.
6. **Separar los datos de la plantilla en `src/pdf.js`**:
   - `construirHtml(db, id, diseno?)` sigue existiendo para quien ya lo llama, pero delega en una función pura `htmlDocumento({ doc, emisor, cliente, original, qr }, diseno)`. `diseno` sale por defecto de `config.ajuste(db, 'diseno_pdf')`.
   - Así la vista previa puede pintar un **documento de ejemplo** sin escribir en la BD.
   - Ese ejemplo usa:
     - los datos reales del emisor, incluido su logo, para que se vea como el suyo;
     - el cliente «Cliente de ejemplo, S.L.»;
     - 4 líneas, una con descuento, con IVA al 21 % y al 10 %;
     - retención del 15 %, forma de pago «Transferencia» con IBAN, vencimiento y notas;
     - un QR de muestra con `verifactu.urlQr` y datos ficticios, para que se vea el hueco real.
7. **Vista previa en vivo**: IPC `config:vistaPrevia(diseno)`, que valida el diseño igual que al guardar.
   - Pinta el HTML del ejemplo en una `BrowserWindow` oculta con `offscreen: true`, JavaScript desactivado y `sandbox`. El tamaño es A4 a 96 ppp (794 × 1123), con los mismos márgenes que `@page`.
   - Devuelve `capturePage()` como data URL PNG. La CSP de la app ya admite `img-src data:`.
   - Reutiliza una sola ventana oculta para todas las vistas previas y destrúyela al cerrar la app.
   - En el renderer se pide con *debounce* de 300 ms al cambiar cualquier control. Mientras llega, la imagen anterior se queda atenuada.
   - Si la captura falla, se muestra el botón «Ver ejemplo en PDF», que genera el PDF del ejemplo con `printToPDF` y lo abre como hace hoy «Ver PDF».
8. **Pantalla** (`renderer/views/configuracion.js`): nueva sección `seccion('diseno', 'Diseño de los documentos', …)` entre Emisor y Series. Desde el asistente se enlaza con `#/configuracion?seccion=diseno`, que ya funciona.
   - Columna izquierda, los controles:
     - **plantillas** como 4 tarjetas seleccionables (`campoOpciones` o radios con una miniatura generada con la misma vista previa a tamaño pequeño, o un esquema en CSS si es más simple);
     - **color**: 8 muestras redondas (radios accesibles con nombre: Azul, Verde, Granate, Naranja, Morado, Turquesa, Gris pizarra, Negro) más `<input type="color">` «Otro color»;
     - **tipografía** con `campoSegmentos`;
     - **tamaño del logo** con `campoSegmentos` (desactivado con nota «Añade tu logo en Emisor» si no hay logo);
     - **texto del pie** con `campoArea`.
   - Columna derecha, la vista previa: una imagen A4 con sombra, a escala; en ventanas estrechas va debajo. Botones «Guardar diseño» y «Restaurar el diseño original».
   - Reutiliza componentes de `ui.js` y los tokens de `style.css` (lo nuevo, en «Ajustes Facto»). Debe verse bien en tema claro y oscuro: la vista previa es un papel blanco en los dos.
   - Accesible: radios con etiqueta, foco visible y la imagen con `alt` «Vista previa del diseño».
9. **Asistente de ayuda**:
   - Añade a `src/conocimiento.js` una entrada `diseno-documentos` («Cambiar el diseño de las facturas»), con `ir` a `#/configuracion?seccion=diseno`, unas 6 formas de preguntar y una respuesta corta con lo que se puede cambiar.
   - Añade `diseno` a las secciones válidas de `?seccion=` en `test/asistente.test.js`.
   - Reindexa y comprueba que la evaluación de uso (`npm run evaluar-asistente`) no baja de top-1 92 % ni de top-3 97 %.
   - Quita la entrada `quitar-logo` solo si en esta tarea añades un botón «Quitar logo» en Emisor. Es opcional, pero recomendable.

## 2. Fases

### Fase 1 — Motor y plantillas
1. Separa `htmlDocumento` en `src/pdf.js` (decisión 6) sin cambiar la salida actual. La plantilla clásica por defecto debe parecerse a la de hoy.
2. Añade las variables, las 4 plantillas CSS y el pie personalizado en `templates/documento.html`, y el contraste automático en `pdf.js`.
3. Añade `diseno_pdf` en `config.js`.
4. **`scripts/muestras-pdf.js`**: herramienta de desarrollo. Se ejecuta con `electron scripts/muestras-pdf.js <carpeta>`; necesita Electron completo, no el modo Node, porque usa `printToPDF` y `capturePage` con ventanas ocultas.
   - Genera en la carpeta indicada, con una BD en memoria o temporal sembrada, **PDF y PNG** de: cada plantilla con el color por defecto y la factura de ejemplo; la Moderna con un amarillo claro (`#f2d94e`) para comprobar el contraste; y la Clásica con una rectificativa, una proforma y un albarán.
   - No escribe nada fuera de esa carpeta.
5. **Tests** (`test/pdf.test.js`):
   - Para cada plantilla, el HTML contiene todos los campos obligatorios y el QR va antes de cualquier otro contenido del `body`.
   - El diseño no válido se rechaza.
   - `--sobre-acento` y `--acento-texto` cumplen el contraste con 3 colores: oscuro, medio y amarillo claro.
   - El pie se escapa: un `<script>` en el pie sale como texto.

**Verificación:** `npm test` en verde. Genera las muestras en una carpeta temporal tuya y **míralas tú** con la herramienta Read (PNG). Corrige lo que se vea mal: solapes, cortes de página, logo deformado, QR sobre color, textos ilegibles, tablas que se salen. Repite hasta que las 4 plantillas se vean profesionales y claramente distintas. **Deja la carpeta de muestras** y escribe su ruta en el informe, porque las revisará otra persona.

### Fase 2 — Configuración y vista previa
1. `config:vistaPrevia` en `src/ipc.js` (decisión 7) y en `preload.js`. `test/ipc.test.js` comprueba que coinciden.
2. Sección «Diseño de los documentos» en `configuracion.js` (decisión 8). Guardar usa `config.guardarAjustes({ diseno_pdf })`.
3. «Ver PDF» y «Guardar PDF» de cualquier documento usan el diseño guardado.

**Verificación**, con la app oculta, un `--user-data-dir` temporal con emisor y logo de prueba, y capturas con `capturePage` desde el inspector del proceso principal:
- cambiar de plantilla y de color actualiza la vista previa;
- guardar y abrir el PDF de una factura emitida muestra el diseño nuevo;
- «Restaurar el diseño original» vuelve al clásico;
- la sección se ve bien en tema claro y oscuro y con la ventana estrecha.

### Fase 3 — Asistente y cierre
1. Decisión 9 (entrada de conocimiento, reindexar, evaluar).
2. `npm test` en verde y `graphify update .`.
3. `SCREENS.md`: la sección Diseño y sus estados (cargando la vista previa, error de vista previa → botón PDF).
4. Informe final corto:
   - qué hace cada plantilla;
   - **la ruta de la carpeta de muestras**;
   - la evaluación del asistente;
   - qué verificaste visualmente;
   - desvíos con su motivo.

## 3. Supuestos (corregir si no encajan)
- Un PDF antiguo regenerado hoy sale con el diseño actual. Los datos legales no cambian, porque salen de los snapshots.
- Solo fuentes del sistema Windows: en otro sistema se usaría la alternativa de la pila.
