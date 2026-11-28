# Facto — clases, atributos y notas de integración

## Estructura
- `body > nav#menu` + `main#contenido`. Enlace activo: `nav#menu a[aria-current="page"]`.
- `nav#menu[hidden]` → el contenido ocupa todo el ancho (asistente inicial).
- `.sprite` (dentro de `#menu`): `<svg>` con los `<symbol id="i-…">`. Se usa con `<svg class="icono"><use href="#i-factura"></use></svg>`.

## Estilos aplicados sin clase (por elemento/atributo)
`button`, `a.boton`, `input`, `select`, `textarea`, `label`, `fieldset`, `legend`, `table/thead/tbody/tfoot/caption`, `dialog`, `details/summary`, `progress`, `code`, `hr`, `small`,
`[aria-invalid="true"]`, `[readonly]`, `:disabled`, `[aria-busy="true"]` (botón con indicador de carga), `:focus-visible`, `[role="listbox"]`/`[role="option"][aria-selected]` (buscador de cliente), `label:has(> input[type=checkbox])`.

## Atributos data-*
| Atributo | Valores | Dónde |
|---|---|---|
| `data-variante` | principal · peligro · peligro-principal · sutil | button / .boton |
| `data-tamano` | grande · pequeno | button / .boton, `.vacio`; `dialog[data-tamano="grande"]` |
| `data-solo-icono` | — | botón cuadrado con solo un icono (añada un texto `.visualmente-oculto`) |
| `data-estado` | borrador · emitida · aceptado · rechazado · pendiente · parcial · cobrada · vencida (+ activa · pausada para recurrentes) | `.estado` |
| `data-tipo` | error · atencion · info (por defecto) · exito · neutro | `.aviso`, `.nota`, `.tarjeta-resumen`, `.mensajes > *`; `.etiqueta[data-tipo="suave"]` |
| `data-envio` | enviado · error · pendiente · no | `.envio` |
| `data-num` | — | th/td/input de importes y números (derecha + tabular-nums) |
| `data-texto-largo` | — | td que debe partir líneas |
| `data-acciones` | — | th de la columna de acciones |
| `data-roto` | — | tr del registro Verifactu roto |
| `data-altura` | libre | `.tabla-listado` sin altura máxima |
| `data-ancho` | completo · doble · corto | `.campo` dentro de `.rejilla-campos` |
| `data-alineacion` | fin · separada | `.barra-acciones` |
| `data-nivel` | 2 | `dt` del desglose en `.totals` |
| `data-solo-lectura` | — | `select:disabled` que debe verse como dato (documento emitido) |
| `data-hecho` | — | `.pasos li` ya completado (el actual lleva `aria-current="step"`) |
| `data-accion` | — | `[role="option"]` de acción (p. ej. «Crear cliente nuevo») |

## Clases de componente
| Clase | Componente |
|---|---|
| `.cabecera-pagina`, `.migas` | Cabecera de pantalla (título, enlace «volver», acciones) |
| `.barra-acciones`, `.separador` | Grupo de botones |
| `.menu-acciones` | `<details>` con «Más acciones» por fila |
| `.filtros` | Formulario de filtros sobre listados |
| `.buscador` | Campo de búsqueda con icono |
| `.tabla-listado` | Contenedor con scroll horizontal y cabecera fija |
| `.doc-editor`, `.doc-lines` | Editor de documento y su tabla de líneas |
| `.panel-totales`, `.totals` | Panel lateral de totales (`dl.totals`) y acciones |
| `.cliente-elegido` | Cliente seleccionado en el editor |
| `.mencion-legal` | Texto legal del régimen fiscal |
| `.estado` | Insignia de estado |
| `.etiqueta` | Etiqueta pequeña (Rectificativa, VENCIDAS…) |
| `.envio` | Indicador de envío por email |
| `.avisos`, `.aviso` | Lista de avisos de Inicio / resultado de verificación |
| `.nota` | Bloque informativo |
| `.acciones-rapidas` | Botones grandes de Inicio |
| `.resumen`, `.tarjeta-resumen`, `.cifra` | Tarjetas de cifras |
| `.datos` | `dl` clave–valor (diálogos) |
| `.vacio` | Estado vacío |
| `.error`, `.error-campo` | Estado de error de pantalla / error por campo |
| `.cargando` | Estado cargando (spinner CSS) |
| `.mensajes` | Notificaciones flotantes |
| `.campo`, `.etiqueta-campo`, `.ayuda`, `.rejilla-campos` | Campo de formulario y rejilla |
| `.opciones` | Radios en forma de tarjeta |
| `.segmentos` | Selector segmentado (radios) |
| `.subida`, `.hueco-imagen` | Subida de archivo / logo |
| `.asistente`, `.pasos` | Asistente inicial |
| `.pestanas` | Pestañas hechas con enlaces |
| `.ficha-cliente` | Formulario + columna lateral |
| `.adjunto` | Archivo adjunto (email, copia) |
| `.variables` | Lista de variables de plantilla |
| `.icono`, `.sprite`, `.visualmente-oculto` | Utilidades |
| `.indice` | Solo para index.html (puede ignorarla) |

## Notas / posibles choques
1. **Fuente:** Atkinson Hyperlegible (SIL Open Font License, libre). Coloque `AtkinsonHyperlegible-Regular/Bold/Italic.woff2` en `fonts/`. Sin ellas se usa Segoe UI.
2. **Diálogos:** en los ejemplos van con `open` para verlos; en la app ábralos con `dialog.showModal()` (único JS necesario). Con `open` también se ven como modales.
3. **`select`:** la flecha es una imagen `data:` en el CSS; su CSP debe permitir `img-src data:`. Su color no sale de las variables (está en el propio SVG).
4. **Menú «Más»** (`details.menu-acciones`): dentro de `.tabla-listado`, las últimas filas pueden recortarlo por el scroll. Si molesta, use `popover` o muéstrelo hacia arriba.
5. **Configuración:** las «pestañas» son enlaces a anclas de una página con todas las secciones (sin JS). `aria-current="true"` lo pone su JS según la sección visible, o déjelo fijo.
6. Se usan `:has()` y `:modal` (Chromium 105+ / WebView2 actual).
7. Por debajo de 1280 px de ancho, el panel de totales y la columna de la ficha pasan debajo del formulario.
