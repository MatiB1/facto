# PLAN-ESTETICA — integrar el diseño «Grande y directo» en Facto

Entrada: [diseno/](diseno/) (maquetas HTML estáticas + `style.css` + [diseno/CLASES.md](diseno/CLASES.md)).
**Lee CLASES.md entero antes de empezar**: lista cada clase, cada `data-*` y los choques conocidos.

Dos partes: **A** aplica la estética a lo que ya existe; **B** añade lo que las maquetas muestran y la app no tiene.
Haz A entera antes de B.

## 0. Reglas

1. **El CSS es del diseñador.** Copia `diseno/style.css` a `renderer/style.css` tal cual. Adapta el **marcado JS**
   al CSS, no al revés. Si algo no encaja, añade reglas al final bajo `/* ---- Ajustes Facto ---- */` (pocas, comentadas).
2. Sin dependencias nuevas, sin frameworks, sin build. Se mantiene `el()` de [renderer/ui.js](renderer/ui.js).
   Siguen valiendo las reglas de PLAN.md §1 salvo la 3 («Sin estética»), que este plan sustituye para el renderer.
3. Parte A: no toques `src/` ni `preload.js`. Parte B: cada cambio de backend lleva su test en `test/` y,
   si añade un canal IPC, su entrada en `preload.js` (`DOMINIOS`) y su handler en `src/ipc.js`.
4. Un solo editor para todos los documentos (PLAN.md regla 1): la «pantalla de detalle» de la maqueta es el
   mismo editor en modo emitida, no una vista nueva.
5. El PDF (`templates/documento.html`) no entra. Los textos se mantienen (la app tutea; las maquetas tratan de usted).
6. Cada fase termina con `npm test` en verde + capturas de las pantallas tocadas comparadas con la maqueta (§3).
   Encadena las fases sin pedir permiso salvo duda real.

---

## PARTE A — Estética sobre lo existente

### A1 — Base: CSS, fuente, CSP, sprite, menú, mensajes flotantes
- `renderer/style.css` ← `diseno/style.css`.
- Fuente Atkinson Hyperlegible (SIL OFL): saca los 3 woff2 (400 normal, 700 normal, 400 italic, subset `latin`,
  que incluye `€`) de `npm pack @fontsource/atkinson-hyperlegible` **sin instalarlo**, y déjalos como
  `renderer/fonts/AtkinsonHyperlegible-Regular.woff2`, `-Bold.woff2`, `-Italic.woff2`, con su `LICENSE` (OFL).
  Si falla la descarga, sigue sin fuente (cae a Segoe UI) y avísalo.
- CSP en [renderer/index.html](renderer/index.html): añadir `font-src 'self'`. `img-src data:` ya está.
- En `index.html`, dentro de `nav#menu`: el `<svg class="sprite">` con todos los `<symbol>` (cópialo de
  `diseno/facturas.html`) y `<div class="marca">FACTO</div>`. Después de `main`: `<ul class="mensajes" aria-live="polite"></ul>`.
- `ui.js`:
  - `icono(nombre)` → `<svg class="icono" aria-hidden="true"><use href="#i-…">` con `createElementNS`.
  - `notificar(texto, tipo = 'exito')` → añade un `li[data-tipo]` a `.mensajes` con icono, `<p>` y botón «Cerrar».
    Los de éxito se quitan solos a los 8 s; los de error solo con «Cerrar». Maqueta: `diseno/facturas-email-enviado.html`.
- [renderer/app.js](renderer/app.js): menú como `ul > li > a` con icono, en dos `ul` (todo / Configuración), como en
  las maquetas. Mantén `aria-current="page"` (el bucle actual hace `toggleAttribute` + `setAttribute`, déjalo en uno)
  y `menu.hidden` para el asistente.
- `app.js` deja de crear el `h1` suelto: crea `header.cabecera-pagina > div > h1` + `div.barra-acciones` vacío. Las
  vistas meten su botón «Nuevo …» en `contenedor.querySelector('.cabecera-pagina .barra-acciones')`.
- `app.js`: separa la query del hash antes de partir la ruta (`#/facturas/nuevo?cliente=5` → partes + `URLSearchParams`)
  y pásala a `render(contenedor, partes, query)`. Lo usan B3 y B5.
- [main.js](main.js): la ventana pasa de 1200×800 a `width: 1320, height: 820, minWidth: 1024` (el diseño pliega el
  panel de totales por debajo de 1280 px).
- Verifica: el menú se ve como en `diseno/inicio.html`, sin errores CSP en consola.

### A2 — Primitivas de formulario y avisos (ui.js)
- `campo()` y `campoSelect()` devuelven `div.campo > label[for] + control` con `id` autogenerado (contador del
  módulo). Hoy devuelven `label > texto + input`, y con el CSS nuevo el input saldría en negrita.
  **Rompe** [editor.js:150](renderer/views/editor.js#L150) (`closest('label')`) → `closest('.campo')`. Revisa los
  `querySelector('input'|'select')` sobre campos en [configuracion.js](renderer/views/configuracion.js) (siguen
  funcionando, pero compruébalo).
- Parámetro opcional `ayuda` en ambos → `p.ayuda` + `aria-describedby`.
- Checkbox: patrón `label > input[type=checkbox] + span(texto + small opcional)` (el CSS lo estiliza con `:has`).
- `div.rejilla-campos` donde lo usa la maqueta (emisor, fechas del editor, cliente, SMTP).
- `aviso(tipo, texto, ...extra)` → `div.aviso[data-tipo]` con icono y `<p>`; `role=alert` si es error, si no `role=status`.
  `intentar()` lo usa para los errores. Los `p[role=status]` de éxito de las vistas pasan a `notificar()`.
  Grep `role: 'alert'` y `role: 'status'` y no dejes ninguno suelto.
- Botones: `data-variante` según la maqueta (principal de la pantalla → `principal`; borrar → `peligro`; secundarias de
  documento → `sutil`). Enlaces con aspecto de botón (`Nuevo …`, `Volver`) → `a.boton`.

### A3 — Listados (documentos, clientes, productos, recurrentes, cobros)
- Tabla en `div.tabla-listado`; `th scope="col"`; importes con `data-num` en `th` y `td`; `caption` con el recuento.
- Filtros: `form.filtros` con `.campo`s, el de texto con `div.buscador` (icono `buscar`), botón «Quitar filtros»
  (`data-variante=sutil`, `form.reset()` + recargar).
- Estado como `span.estado[data-estado]`. En [documentos.js](renderer/views/documentos.js) `etiquetaEstado` pasa a
  devolver insignias; rectificativa → `span.etiqueta[data-tipo=suave]` junto al número.
- Acciones por fila: `div.barra-acciones` con `data-tamano="pequeno"`; con más de 2, `details.menu-acciones`
  (nota 4 de CLASES.md: si se recorta en las últimas filas, ábrelo hacia arriba con una regla en «Ajustes Facto»).
  Al abrir un menú, cierra los demás.
- Vacío: `div.vacio` como en `diseno/*-vacio.html` con el botón de crear.
- `vistaCrud` ([crud.js](renderer/views/crud.js)) cubre clientes y productos.

### A4 — Editor de documento ([editor.js](renderer/views/editor.js)) — la fase más delicada
Maquetas: `factura-editor`, `factura-editor-errores`, `rectificativa-editor`, `presupuesto-editor`, `recurrente-editor`.
- `form.doc-editor` con dos hijos: `div` (campos) y `aside.panel-totales` (h2 «Resumen», `dl.totals`, acciones).
  Hoy `doc-editor` está en el `div` raíz y el form es `doc-form`: muévelo. El `fieldset disabled` de emitida envuelve
  solo los campos, no el aside.
- Totales: `dl.totals`; desglose por IVA como `dt[data-nivel="2"]` («IVA 21 % sobre 697,80 €») en vez de la tabla.
  Recargo y retención solo si ≠ 0. Mención → `p.mencion-legal`. Error de cálculo → `aviso` de error en el panel.
- Líneas: `table.doc-lines` en `div.tabla-listado[data-altura=libre]`; inputs numéricos con `data-num`; subir/bajar/
  quitar como `button[data-solo-icono]` con icono (`arriba`, `abajo`, `papelera`) + `.visualmente-oculto`;
  subir deshabilitado en la primera fila y bajar en la última.
- Cabecera: título + `span.estado` en el `h1`; «Volver al listado» → `p.migas` con icono `atras`; debajo, la serie
  («Serie F · El número se asigna al emitir»). Se elimina el `h2` actual del form.
- Régimen + IRPF + apartado de exención en un `<details>` «Impuestos y régimen fiscal» con resumen en `<small>`
  («General · sin retención»), abierto si el régimen no es `general` o el IRPF ≠ 0.
- Emitida: `select:disabled` con `data-solo-lectura`.
- Botones del aside: Emitir → `principal` + `data-tamano=grande`; Guardar borrador; `hr`; PDF, Guardar PDF, Email,
  Duplicar → `sutil`; Borrar → `peligro`.
- Verifica a mano: nueva factura → líneas → totales en vivo → emitir → emitida (solo lectura, acciones vivas) →
  rectificar → presupuesto convertir. Igual con una recurrente.

### A5 — Diálogos existentes
- Alta rápida de cliente y email ([envio.js](renderer/views/envio.js)): estructura de `dialogo-cliente-rapido` y
  `dialogo-email` (h2 + cerrar `data-solo-icono`, cuerpo, `barra-acciones[data-alineacion=fin]`, `.adjunto`).
  Botón Enviar con `aria-busy="true"` mientras envía (maqueta `dialogo-email-enviando`); error como `dialogo-email-error`.
  Éxito → `notificar()`.

### A6 — Inicio, Configuración, Informes, Verifactu
- Inicio → `diseno/inicio.html`: `div.acciones-rapidas`, `ul.avisos > li.aviso` (vencidas = error, envíos fallidos =
  atención con Reintentar, borradores de recurrentes = info), `div.resumen > div.tarjeta-resumen > p + p.cifra`.
- Configuración → `diseno/configuracion.html`: secciones con `id`, `nav.pestanas` con anclas, `.rejilla-campos`,
  logo con `.subida` / `.hueco-imagen`, variables de plantilla con `.variables`.
- Informes → `informe-libro` / `informe-trimestral`: `.filtros`; `className: 'num'` → `data-num`; `.tabla-listado`;
  totales en `tfoot`.
- Verifactu → `verifactu*.html`: resultado como `aviso`, fila rota con `tr[data-roto]`, huella en `<code>`.

---

## PARTE B — Lo que muestran las maquetas y falta en la app

### B1 — Estados de carga y error en pantallas
Maquetas: `facturas-cargando`, `facturas-error`.
- `ui.js`: `cargarEn(zona, carga, pintar)` → pone `div.cargando` («Cargando…») en `zona`, espera `carga()`; si
  falla, `div.error` con el mensaje y botón «Reintentar» (vuelve a llamar); si va bien, `pintar(datos)`.
  Úsalo en los `recargar()` de documentos, crud, cobros, recurrentes e informes.
- Para no parpadear en cargas rápidas, muestra `.cargando` solo si tarda más de 300 ms.

### B2 — Diálogos de confirmación propios
Maquetas: `dialogo-confirmar-emitir`, `dialogo-eliminar`, `dialogo-restaurar`.
- `ui.js`: `confirmar({ titulo, texto, aceptar, variante })` → `Promise<boolean>` con un `<dialog>` creado al vuelo
  (`showModal()`, Escape = cancelar, foco inicial en Cancelar si `variante` es `peligro`, se elimina al cerrar).
- Sustituye los 8 `confirm()` del renderer (grep `confirm(`). Emitir factura: texto de la maqueta (número que se
  asigna y que ya no se podrá modificar). Restaurar: el de la maqueta (reemplaza todo, copia previa, reinicio).

### B3 — Listado de documentos: columnas y filtros nuevos
Maqueta: `diseno/facturas.html`.
- Backend [src/documentos.js](src/documentos.js) `listar`:
  - devolver `base` (ya está en la tabla) y `ultimo_envio` (`ok` / `error` / null) con una subconsulta a `envios`
    (último por `id`);
  - filtro `estado_cobro` (pendiente / parcial / cobrada / vencida), aplicado tras el `.map` que ya calcula el estado.
  - Test en `test/documentos.test.js`: columnas nuevas y filtro.
- Renderer: columnas Base, Cobro (solo facturas), Email (`span.envio[data-envio]`: enviado / error / no); filtro
  Cliente (`select` con `clientes.listar`, el backend ya admite `cliente_id`) y opciones de cobro en Estado.
  Si llega `?cliente=ID` (desde la ficha, B5), preselecciónalo.
- Menú «Más» por fila: Abrir, Duplicar como borrador, Guardar PDF, Enviar por email (solo emitidas; reutiliza
  `dialogoEnvio`), Rectificar (solo facturas emitidas).

### B4 — Factura emitida como «detalle»
Maqueta: `diseno/factura-detalle.html`. Es el editor en modo emitida (regla 4), no una ruta nueva.
- `aviso` info arriba: «Esta factura ya está emitida y no se puede modificar…».
- Cobros ([cobros.js](renderer/views/cobros.js) `seccionCobros`) suben a la columna principal: `dl.datos` (total,
  cobrado, pendiente con fecha de vencimiento) y tabla o `vacio` «Todavía no hay cobros».
  «Registrar cobro» y «Marcar como cobrada» pasan al aside; registrar abre el diálogo de `diseno/dialogo-cobro.html`.
- «Envíos por email»: tabla fecha / destinatario / resultado (`span.envio` + motivo). Exponer `mail.historial`, que
  ya existe en [src/mail.js](src/mail.js): `'mail:historial'` en `src/ipc.js` y `historial` en `DOMINIOS.mail`. Test.
- El cliente se muestra como `.cliente-elegido` (sin buscador).

### B5 — Buscador de cliente (combobox) y ficha de cliente con documentos
Maquetas: `factura-editor` (lista abierta), `dialogo-catalogo` (cliente ya elegido), `cliente-ficha`.
- Editor: el `input search` + `select` se sustituye por `input[role=combobox]` + `ul[role=listbox]`, con nombre en
  negrita y `NIF · población` en `small`. Teclado obligatorio: ↑/↓ mueven `aria-selected` y
  `aria-activedescendant`, Enter elige, Escape cierra. Última opción `[data-accion]` «Crear cliente nuevo «texto»» abre
  el alta rápida con el nombre ya puesto. Elegido → `.cliente-elegido` (nombre, NIF, dirección) + «Cambiar cliente».
  El valor sigue viajando en un `input[type=hidden][name=cliente_id]` para no tocar `leerDatos()` ni `aplicarCliente()`.
- `?cliente=ID` en `#/facturas/nuevo` (y presupuestos/proformas) preselecciona el cliente.
- Ficha ([crud.js](renderer/views/crud.js) + [clientes.js](renderer/views/clientes.js)): `div.ficha-cliente` con el
  formulario y una columna lateral. En `vistaCrud`, dos opciones:
  - `grupo` en cada campo → los campos se pintan en `fieldset`s por grupo (Datos fiscales, Dirección, Contacto,
    Condiciones especiales), con `.rejilla-campos`;
  - `lateral(id)` → nodo para la columna; clientes la usa para «Sus documentos»
    (`documentos.listar({ tipos: todos, cliente_id })`, los 5 últimos) + «Ver todos» (`#/facturas?cliente=ID`) y
    «Nueva factura para este cliente» en la cabecera (`#/facturas/nuevo?cliente=ID`).
  - `tipo_id` como `.segmentos` (radios) en vez de `select`.
- El error de guardar va como `.error-campo` bajo el campo si el mensaje menciona el NIF, si no como `aviso`.

### B6 — Diálogo «Añadir desde mis productos»
Maqueta: `diseno/dialogo-catalogo.html`.
- Sustituye el `select` de catálogo del editor por un botón que abre un `dialog[data-tamano=grande]` con buscador y
  tabla Descripción / Precio / IVA / Añadir. Filtra en el cliente sobre `productos` (ya cargados). «Añadir» hace lo
  mismo que el botón actual y deja el diálogo abierto (para añadir varios), con `notificar()` de lo añadido.

### B7 — Importar clientes como pantalla propia
Maquetas: `clientes-importar`, `-procesando`, `-resultado`, `-error`.
- Ruta `#/clientes/importar` (en [clientes.js](renderer/views/clientes.js), antes de delegar en `vistaCrud`) y botón
  «Importar desde Excel» en la cabecera del listado (sustituye el bloque actual).
- Pasos 1 (Descargar plantilla) y 2 (Elegir archivo → `clientes.importar()`, que ya abre el diálogo del sistema).
- Procesando: `progress` **sin `value`** (indeterminado) + texto «Importando clientes…».
  `// shortcut: sin contador de filas, el import no emite progreso; añadir eventos IPC si tarda con archivos grandes`.
- Resultado: `div.resumen` con 3 tarjetas (importados / omitidos / rechazados) y tabla de rechazadas Fila / Nombre /
  Motivo. Backend [src/excel.js:73](src/excel.js#L73): añadir `nombre` a cada rechazada. Test.
- Error: `aviso` de error con «Elegir otro archivo».

### B8 — Asistente en 4 pasos
Maquetas: `asistente-1` … `asistente-4`.
- [asistente.js](renderer/views/asistente.js) + [emisor.js](renderer/views/emisor.js): `formularioEmisor` acepta
  `{ pasos: true }`. Mismo `form` y mismo submit; los campos se reparten en 4 `fieldset`s (Datos fiscales / Dirección /
  Cobro y logo / Valores por defecto) y solo se ve uno (`hidden`). `ol.pasos` arriba (`aria-current="step"` y `data-hecho`).
- «Siguiente» valida solo los campos del paso visible (`checkValidity` / `reportValidity`); si falla, `aviso` de
  error arriba con la lista de campos y `aria-invalid` en cada uno. «Atrás» no valida. «Finalizar» en el paso 4 hace
  el submit actual; si el backend rechaza (p. ej. NIF), vuelve al paso de ese campo.
- Paso 4: IRPF como `.opciones` (radios en tarjeta) con las descripciones de la maqueta. Configuración sigue usando
  el formulario de una pieza.

### B9 — Inicio con borradores por revisar; Informes con pestañas
- Inicio: tabla «Borradores por revisar» (plantilla, cliente, total, «Abrir y revisar»). Backend
  [src/inicio.js](src/inicio.js): `borradores_recurrentes` pasa a ser lista
  (`id, total, cliente_nombre, recurrente_nombre`, unido a `recurrentes`); el aviso usa su `length`. Ajusta [test/cobros.test.js:114](test/cobros.test.js#L114) y
  [inicio.js:22](renderer/views/inicio.js#L22).
- Informes: `nav.pestanas` Libro de facturas / Resumen trimestral / Registros Verifactu → rutas `#/informes/libro`,
  `#/informes/trimestral` (por defecto libro) y `#/verifactu`. En `app.js`, `#/verifactu` marca «Informes» en el menú.
  Quita el enlace a registros de Configuración → Verifactu solo si queda duplicado; deja el selector de entorno.
- Verifactu «Verificando…»: botón con `aria-busy` + `progress` indeterminado mientras dura `verificar()`
  (mismo `shortcut:` que B7).
- La columna «Envío» de la maqueta de Verifactu **no** se añade: en la fase 1 no se envía nada a la AEAT (README).

---

## C — Repaso final
- Recorre todas las rutas con datos y vacías, compara con las maquetas, corrige descuadres en «Ajustes Facto».
- Teclado: Tab por menú, editor, combobox, menús «Más» y diálogos; el foco se ve (`:focus-visible` del CSS).
- Repasa el checklist manual del README completo.
- `npm run dist` y abre el instalado: comprueba que la fuente carga (`renderer/**` ya se empaqueta).
- Actualiza [SCREENS.md](SCREENS.md) con las pantallas y estados nuevos.

## 3. Cómo comprobar visualmente (sin abrir ventanas)
`FACTO_OCULTA=1 npx electron . --remote-debugging-port=9222`, y captura con CDP: un script desechable **fuera del repo**
con `fetch('http://127.0.0.1:9222/json')` + el `WebSocket` global de Node, mandando `Runtime.evaluate`
(`location.hash='#/facturas'`) y `Page.captureScreenshot`. Las maquetas se capturan abriendo `diseno/*.html` igual.
Nunca muestres la ventana.

## 4. Fuera de alcance
Provincia y país como desplegables con lista cerrada (se quedan como texto) · casilla «Aplicar recargo de equivalencia»
en el editor (sale del cliente) · columna «Envío» de Verifactu · contador real de progreso en importación y verificación ·
cambio de textos a «usted».
