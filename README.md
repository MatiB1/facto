# Facto

Facturación de escritorio para autónomos y pequeños negocios de península (IVA, no IGIC/IPSI). Windows. Especificación completa en [PLAN.md](trabajo/PLAN.md).

## Desarrollo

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
