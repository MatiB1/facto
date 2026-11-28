# Facto

Programa de facturación para autónomos y pequeños negocios de la península (con IVA). Funciona en tu ordenador con Windows, sin internet y sin cuotas.

## Descargar

[![Descargar Facto para Windows](https://img.shields.io/badge/Descargar-Facto_para_Windows-0b4fd6?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/MatiB1/facto/releases/latest/download/Facto-Setup.exe)

O con este enlace: **[Descargar Facto (última versión)](https://github.com/MatiB1/facto/releases/latest/download/Facto-Setup.exe)**

Siempre descarga la versión más reciente. Funciona en Windows 10 y 11 de 64 bits.

## Cómo instalarlo

1. **Descarga el instalador** con el botón de arriba. Se guarda en tu carpeta de Descargas como `Facto-Setup.exe`.
2. **Si el navegador avisa** de que el archivo «no se descarga habitualmente», es porque Facto es nuevo y aún no tiene firma digital. Puedes conservarlo con seguridad:
   - **Edge:** pasa el ratón por la descarga, pulsa **⋯ → Conservar**, luego **Mostrar más → Conservar de todas formas**.
   - **Chrome:** pulsa **Conservar** en el aviso de la descarga.
3. **Abre el archivo descargado** (haz clic en él en la barra de descargas del navegador o en tu carpeta de Descargas).
4. **Si aparece «Windows protegió su PC»** (pantalla azul): pulsa **Más información** y después **Ejecutar de todas formas**.
5. **Sigue el instalador:**
   - Si pregunta para quién instalarlo, elige **Solo para mí**: así no pide permisos de administrador.
   - Deja la carpeta que propone y pulsa **Instalar**.
   - Al terminar, deja marcada la casilla para abrir Facto y pulsa **Finalizar**.
6. **La primera vez**, Facto te pide tus datos fiscales en cuatro pasos cortos. Después ya puedes hacer tu primera factura.

Facto queda en el menú Inicio y en el escritorio.

**Actualizaciones:** no tienes que volver a descargarlo. Facto avisa cuando hay una versión nueva y se actualiza solo.

**Tus datos:** se guardan solo en tu ordenador. Desinstalar Facto no los borra, y si lo vuelves a instalar siguen ahí. Para pasarlos a otro ordenador, usa Configuración → Copias de seguridad.

¿Dudas al usarlo? Dentro de Facto pulsa **Asistente** (o la tecla F1) y pregunta.

---

## Desarrollo

Especificación completa en [PLAN.md](trabajo/PLAN.md).

```
npm install        # también compila las dependencias nativas para Electron
npm start          # abre la app
npm test           # tests de la lógica de negocio (node:test sobre Electron en modo Node)
npm run dist       # genera dist/Facto Setup x.y.z.exe
```

`FACTO_OCULTA=1 npm start` arranca sin mostrar la ventana (para pruebas automáticas con `--remote-debugging-port`).

Asistente de ayuda (búsqueda semántica local): `node scripts/descargar-modelo.js` baja el modelo a `modelos/` (lo hace `npm install` y va dentro del instalador) y `node scripts/indexar-asistente.js` genera `src/asistente-indice.json`.
Al tocar `src/conocimiento.js` hay que reindexar (un test falla si el índice no está al día). `npm run evaluar-asistente` mide la calidad con `test/fixtures/asistente-evaluacion.json`; `npm run evaluar-asistente -- --datos` añade las preguntas sobre los datos del usuario (`test/fixtures/asistente-datos.json`, con una BD temporal).

Los datos viven en `%APPDATA%\facto\facto.db`; las copias automáticas, en `%APPDATA%\facto\backups\`.
Desinstalar Facto **no** borra esa carpeta: reinstalar conserva los datos.

## Aviso al instalar

El instalador no está firmado con certificado de código, así que Windows SmartScreen mostrará
"Windows protegió su PC". Hay que pulsar "Más información" → "Ejecutar de todas formas".
La firma es parte de la fase 2 del producto (ver trabajo/PLAN.md, sección 4).

## Verifactu: estado

Implementada la **fase 1**: cada factura emitida genera un registro inalterable con huella SHA-256 encadenada, QR de cotejo
y no se puede modificar ni borrar. **Todavía no se envía nada a la AEAT**, y el QR apunta por defecto al entorno de
**pruebas** (Configuración → Verifactu). Antes del 1 de julio de 2027 hay que completar la fase 2 (envío, anulación,
leyenda VERI*FACTU, declaración responsable).

## Checklist manual en una instalación limpia

1. Instalar y abrir: aparece el asistente de primer arranque.
2. Crear un cliente y emitir una factura; comprobar número `F<año>-0001`.
3. Ver el PDF: QR "QR tributario", datos del emisor y del cliente, desglose y total.
4. Configurar SMTP, enviar la factura por email y forzar un error (contraseña mala): debe salir en Inicio con "Reintentar".
5. Registrar un cobro parcial y marcar el resto como cobrado.
6. Crear una factura recurrente y pulsar "Generar ahora".
7. Informes: libro de emitidas (Excel y CSV) y resumen 303/130.
8. Configuración → Exportar copia; crear otra factura; Restaurar copia: la factura nueva desaparece.
9. Desinstalar y reinstalar: los datos siguen ahí.
