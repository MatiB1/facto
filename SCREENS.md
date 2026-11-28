# SCREENS — inventario de pantallas

Estética «Grande y directo»: `renderer/style.css` es el del diseñador (`diseno/style.css`) más unas pocas reglas al final bajo «Ajustes Facto». Maquetas y clases en `diseno/` (ver `diseno/CLASES.md`).
Navegación lateral por hash (`#/ruta`, con `?parámetros` opcionales: `#/facturas/nuevo?cliente=5`). La cabecera de página (`header.cabecera-pagina`) la crea `app.js`; las vistas rellenan su título y sus acciones.
Menú: Inicio · Facturas · Presupuestos · Albaranes · Proformas · Recurrentes · Clientes · Productos · Cobros · Informes — Configuración. Fuente: Atkinson Hyperlegible (`renderer/fonts/`, licencia OFL).

**Estados.**
*Vacío*: `div.vacio` con icono, texto y botón de crear; con filtros activos, «No hay … que coincidan» + Quitar filtros.
*Cargando*: `div.cargando` si la carga tarda más de 300 ms (`cargarEn`). *Error de carga*: `div.error` con «Reintentar».
*Error de una acción*: `div.aviso[data-tipo=error]` bajo la acción (`intentar`); en el editor, en el panel lateral. Error de un campo: `.error-campo` + `aria-invalid`.
*Éxito*: mensaje flotante (`notificar`, 8 s; los de error solo con «Cerrar»). Dentro de un diálogo modal el mensaje va en el propio diálogo (los flotantes quedan detrás).

## Componentes reutilizados (`ui.js`)
`el`, `icono`, `notificar`, `aviso`, `campo`/`campoArea`/`campoSelect`/`campoBuscador`/`campoOpciones`/`campoSegmentos`/`casilla`, `filtros`, `tabla`, `vacio`, `menuAcciones`,
`dialogo`, `confirmar` (sustituye a `confirm()`), `cargarEn`, `intentar`.
- **Editor de documento** (`views/editor.js`): único para factura, rectificativa, presupuesto, albarán, proforma y plantilla de recurrente. La factura emitida es el mismo editor en solo lectura.
- **Buscador de cliente**: combobox (↑/↓, Enter, Escape) con opción «Crear cliente nuevo «texto»»; elegido, se ve como tarjeta con «Cambiar cliente». El valor viaja en `input[name=cliente_id]` oculto.
- **Diálogos**: alta rápida de cliente, enviar por email (`views/envio.js`), registrar cobro, añadir desde mis productos, confirmaciones (emitir, eliminar, restaurar, generar ahora, borrar cobro).
- **Formulario del emisor** (`views/emisor.js`): una pieza en Configuración; en 4 pasos (`{ pasos: true }`) en el asistente.

## Pantallas
| Pantalla (ruta) | Muestra | Acciones | Estados propios |
|---|---|---|---|
| Asistente (`#/asistente`) | 4 pasos: datos fiscales · dirección · cobro y logo · valores por defecto (IVA, IRPF en tarjetas, días) | Siguiente (valida solo el paso visible), Atrás, Finalizar | Solo en el primer arranque; menú oculto. Errores del paso arriba y por campo; si el backend rechaza, vuelve al paso del campo |
| Inicio | Acciones rápidas, avisos (vencidas, envíos fallidos, borradores de recurrentes), cifras, tabla «Borradores por revisar» | Volver a enviar, Abrir y revisar | Sin avisos o sin borradores: secciones ocultas |
| Facturas / Presupuestos / Proformas (`#/facturas`…, `?cliente=ID`) | Tabla: número, fecha, cliente, base, total, estado, cobro (facturas), email | Nueva, filtros (texto, fechas, cliente, estado/cobro), Ver PDF, menú Más: Abrir, Duplicar, Guardar PDF, Enviar por email, Rectificar | Vacío / sin resultados / cargando / error. Rectificativas en Facturas con etiqueta |
| Albaranes (`#/albaranes`) | Como el listado de documentos, con casillas (solo en albaranes emitidos sin facturar) y columna «Facturación»: Pendiente de facturar / Facturado + enlace a la factura | Nuevo, filtros (incl. estado Pendiente de facturar / Facturado), **Facturar seleccionados** (activo con ≥1 marcado; una sola factura, mismo cliente/régimen/IRPF), menú Más: Facturar | Vacío / sin resultados / cargando / error. Mezclar clientes: aviso rojo legible y no cambia nada |
| Editor (`#/facturas/12`, `/nuevo`) | Cliente, serie y fechas, conceptos, impuestos y régimen (desplegable), pago y notas; panel lateral con totales en vivo y mención legal | Borrador: Emitir, Guardar borrador, Ver/Guardar PDF, Eliminar. Emitida: Registrar cobro, Marcar cobrada, Enviar por email, Ver/Guardar PDF, Duplicar, Rectificar, Convertir, Aceptar/Rechazar, Facturar albarán (albarán pendiente) | **Borrador** editable · **Emitida** solo lectura con aviso, cobros y envíos · error de cálculo en el panel · rectificativa: factura original, tipo y motivo |
| Cobros de una factura (columna principal del editor) | Tarjetas total / cobrado / pendiente (con vencimiento), tabla de cobros | Registrar cobro (diálogo), Marcar como cobrada, Borrar cobro | Sin cobros: «Todavía no hay cobros» |
| Cobros (`#/cobros`) | Pendiente y vencido, tabla de facturas por cobrar | Marcar como cobrada, Abrir | Vacío «No hay nada pendiente de cobro» |
| Recurrentes (`#/recurrentes`) | Nombre, cliente, cada cuánto, próxima, qué hace, email, estado, último error | Nueva, Generar ahora, Pausar/Activar | Vacío / cargando / error |
| Editor de recurrente (`#/recurrentes/3`) | Programación (periodicidad, día, inicio, fin, modo en tarjetas, email, activa) + editor sin fechas | Guardar plantilla, Generar ahora, Eliminar | Variables `{mes} {año} {periodo}`; «Enviar por email» solo si emite directamente |
| Clientes (`#/clientes`) | Nombre, NIF, población, email | Nuevo, buscar, Importar desde Excel | Vacío / sin resultados |
| Ficha de cliente (`#/clientes/5`) | Datos fiscales, dirección, contacto, condiciones especiales (desplegable); lateral «Sus documentos» (5 últimos) | Guardar, Cancelar, Eliminar, Nueva factura para este cliente, Ver todos | Error de NIF bajo el campo; otros errores como aviso |
| Importar clientes (`#/clientes/importar`) | Pasos: plantilla → elegir archivo | Descargar plantilla, Elegir archivo | Importando (progress indeterminado) · resultado (importados / omitidos / rechazadas con fila, nombre y motivo) · error de lectura |
| Productos (`#/productos`, `/3`) | Descripción, precio sin IVA, IVA | Nuevo, buscar, Editar, Eliminar | Vacío / sin resultados |
| Informes (`#/informes/libro`, `/trimestral`) | Pestañas Libro · Resumen trimestral · Registros Verifactu. Libro con totales en el pie; resumen 303 y 130 | Año, periodo, fechas; Exportar Excel / CSV | Vacío «No hay facturas en este periodo» / cargando / error |
| Configuración | Pestañas-ancla: Emisor, Series, Email (SMTP + plantilla), Verifactu (entorno), Sistema, Copias | Guardar cada sección, crear serie, email de prueba, exportar/restaurar copia | Restaurar pide confirmación y reinicia la app |
| Registros Verifactu (`#/verifactu`, menú «Informes») | Cadena de registros: factura, fecha, tipo, cuota, importe, huella, estado de envío | Verificar cadena | Verificando (botón `aria-busy` + progress) · correcta / rota (fila `data-roto`, enlace al registro) · vacío |

## PDF (plantilla única `templates/documento.html`, sin cambios de estética)
Título según tipo; proforma con "Documento sin validez fiscal"; borrador marcado "BORRADOR"; QR "QR tributario" arriba (35×35 mm, solo facturas y rectificativas emitidas);
emisor + logo, cliente, líneas, desglose, totales, mención legal, forma de pago/IBAN/vencimiento (no en albaranes), notas. El albarán es un documento valorado, sin QR ni aviso fiscal.
