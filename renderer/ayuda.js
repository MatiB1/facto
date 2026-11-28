import { el, boton, dialogo } from './ui.js';

// Texto de ayuda de cada pantalla. Clave: sección ('facturas'), su ficha ('facturas/ficha' = nuevo o abrir) o subpantalla ('informes/trimestral').
const AYUDA = {
  asistente: {
    texto: 'Antes de empezar, Facto necesita tus datos para ponerlos en las facturas. Son cuatro pasos cortos.',
    puntos: [
      'Datos fiscales: tu nombre o razón social y tu NIF, tal como deben aparecer en las facturas.',
      'Dirección: tu domicilio fiscal. También sale en cada factura.',
      'Cobro y logo: el IBAN donde quieres que te paguen y, si quieres, tu logo para los PDF.',
      'Valores por defecto: la retención de IRPF y el IVA que usas normalmente. Podrás cambiarlos en cada factura.',
      'Todo esto se puede corregir más tarde en Configuración → Emisor.',
    ],
  },
  inicio: {
    texto: 'Tu resumen del día: lo urgente arriba y cómo va tu negocio abajo.',
    puntos: [
      'Los botones grandes son atajos para hacer una factura, un presupuesto o dar de alta un cliente.',
      'Avisos: facturas vencidas sin cobrar, emails que no se pudieron enviar y facturas automáticas pendientes de revisar.',
      'Tus cuentas: lo facturado este mes, trimestre y año, lo cobrado este mes, lo que te deben y el IVA que irá al modelo 303.',
      'Los gráficos muestran tu facturación de los últimos 12 meses, cuánto tiempo llevan sin pagarte y tus mejores clientes. Pasa el ratón por una barra para ver su importe.',
    ],
  },
  facturas: {
    texto: 'Todas tus facturas, las emitidas y los borradores.',
    puntos: [
      'Usa los filtros de arriba para buscar por cliente, fechas o estado (pendiente, vencida, cobrada…).',
      'Un borrador se puede cambiar o borrar. Al emitirlo recibe su número y ya no se puede modificar, como exige la ley.',
      'En «Más» tienes: guardar el PDF, enviarlo por email, duplicarla como borrador nuevo o rectificarla.',
      'Si una factura emitida tiene un error, usa «Rectificar»: se crea una factura rectificativa que la corrige.',
    ],
  },
  'facturas/ficha': {
    texto: 'Aquí preparas una factura o consultas una ya emitida.',
    puntos: [
      'Elige el cliente con el buscador. Si es nuevo, pulsa «Crear cliente nuevo» sin salir de aquí.',
      'Añade conceptos a mano o desde tus productos guardados. Las flechas cambian su orden.',
      'El panel de la derecha calcula base, IVA, retención y total mientras escribes.',
      'Mientras sea borrador puedes guardarla y seguir otro día. Al emitirla se le da número y queda cerrada.',
      'En una factura emitida puedes ver el PDF, enviarla por email y apuntar los cobros, también los pagos parciales.',
    ],
  },
  presupuestos: {
    texto: 'Tus presupuestos: lo que ofreces a un cliente antes de hacer el trabajo.',
    puntos: [
      'Los filtros te ayudan a encontrar presupuestos por cliente, fecha o estado.',
      'Un presupuesto emitido puede marcarse como aceptado o rechazado para saber cómo va cada uno.',
      'Cuando el cliente lo acepta, ábrelo y pulsa «Convertir en factura»: se crea la factura con los mismos conceptos.',
    ],
  },
  'presupuestos/ficha': {
    texto: 'Aquí preparas un presupuesto o consultas uno ya emitido.',
    puntos: [
      'Elige el cliente y añade los conceptos, igual que en una factura.',
      'Emítelo para darle número y poder enviarlo por email o en PDF.',
      'Después márcalo como aceptado o rechazado, o conviértelo en factura con un clic.',
    ],
  },
  albaranes: {
    texto: 'Los albaranes registran lo que has entregado. No son facturas: no cuentan en tus ingresos ni en los impuestos.',
    puntos: [
      'Emite un albarán al entregar el material o hacer el trabajo.',
      'Marca varios albaranes del mismo cliente y pulsa «Facturar seleccionados» para juntarlos en una sola factura.',
      'Cada albarán indica si está pendiente de facturar o ya facturado.',
    ],
  },
  'albaranes/ficha': {
    texto: 'Aquí preparas un albarán o consultas uno ya emitido.',
    puntos: [
      'Elige el cliente y añade lo que has entregado.',
      'Emítelo para darle número. Luego puedes convertirlo en factura, solo o junto con otros.',
    ],
  },
  proformas: {
    texto: 'Una proforma es una factura de muestra: sirve para pedir un anticipo o enseñar el importe final, pero no tiene valor fiscal.',
    puntos: [
      'No cuenta en tus ingresos ni en el IVA.',
      'Cuando te paguen, ábrela y pulsa «Convertir en factura» para hacer la factura de verdad.',
    ],
  },
  'proformas/ficha': {
    texto: 'Aquí preparas una proforma o consultas una ya emitida.',
    puntos: [
      'Se rellena igual que una factura: cliente y conceptos.',
      'Cuando haga falta la factura real, pulsa «Convertir en factura».',
    ],
  },
  recurrentes: {
    texto: 'Plantillas para lo que facturas siempre igual: cuotas mensuales, mantenimientos, alquileres…',
    puntos: [
      'Facto crea la factura sola en la fecha que toque. Lo comprueba al abrir la app y cada hora mientras está abierta.',
      'Puedes elegir que la deje en borrador para revisarla (te avisará en Inicio) o que la emita directamente.',
      '«Generar ahora» crea ya la del próximo periodo, sin esperar a la fecha.',
    ],
  },
  'recurrentes/ficha': {
    texto: 'Aquí configuras una factura que se repite.',
    puntos: [
      'Elige cada cuánto se hace (mensual, trimestral…), qué día del mes y desde cuándo. La fecha de fin es opcional.',
      'Decide si se crea como borrador para revisarla o si se emite sola. Si se emite sola, también puede enviarse por email.',
      'En los conceptos puedes escribir {mes}, {año} o {periodo} y Facto pondrá el valor de cada vez.',
      'Desmarca «Plantilla activa» para pausarla sin borrarla.',
    ],
  },
  clientes: {
    texto: 'Tu agenda de clientes, con los datos que salen en sus facturas.',
    puntos: [
      'El buscador encuentra clientes por nombre, NIF, email o población.',
      'Pulsa «Importar desde Excel» para traer muchos clientes de golpe.',
      'Abre un cliente para ver sus datos y todos sus documentos.',
    ],
  },
  'clientes/ficha': {
    texto: 'Los datos de un cliente.',
    puntos: [
      'La identificación fiscal (NIF) es necesaria para emitirle facturas.',
      'Puedes darle una retención de IRPF, recargo de equivalencia o días para pagar propios. Si los dejas vacíos, se usan los de Configuración.',
      'En «Sus documentos» ves todo lo que le has hecho. Con «Nueva factura para este cliente» empiezas una ya con sus datos.',
      'Un cliente con documentos no se puede eliminar, para no perder el historial.',
    ],
  },
  'clientes/importar': {
    texto: 'Trae tus clientes desde una hoja de Excel en vez de darlos de alta uno a uno.',
    puntos: [
      'Descarga la plantilla y rellénala: una fila por cliente.',
      'Elige el archivo. Facto te dirá cuántos ha importado, cuáles se ha saltado porque ya existían (mismo NIF) y qué filas tienen errores para que las corrijas.',
    ],
  },
  productos: {
    texto: 'Tu catálogo: los productos y servicios que vendes a menudo, con su precio e IVA.',
    puntos: [
      'Al hacer una factura, «Añadir desde mis productos» los mete en los conceptos con un clic.',
      'Cambiar un precio aquí no modifica las facturas que ya has hecho.',
    ],
  },
  'productos/ficha': {
    texto: 'Los datos de un producto o servicio.',
    puntos: [
      'Escribe la descripción tal como quieres que salga en la factura.',
      'El precio va sin IVA. El IVA se suma al hacer la factura.',
    ],
  },
  cobros: {
    texto: 'Las facturas emitidas que aún no te han pagado del todo. Las más urgentes salen primero.',
    puntos: [
      'Vencida: ya ha pasado la fecha de pago. Parcial: te han pagado una parte.',
      '«Marcar como cobrada» apunta el pago de todo lo pendiente con fecha de hoy.',
      'Para apuntar un pago parcial, abre la factura y registra el cobro allí.',
    ],
  },
  informes: {
    texto: 'El libro de facturas emitidas de un periodo, el que te pide tu gestor o Hacienda.',
    puntos: [
      'Elige el año y el trimestre, o unas fechas concretas.',
      'Expórtalo a Excel o CSV para enviárselo a tu gestoría.',
      'Facto no presenta nada a Hacienda: estos informes son para que los uses tú o tu gestor.',
    ],
  },
  'informes/trimestral': {
    texto: 'Las cifras para preparar las declaraciones de cada trimestre.',
    puntos: [
      'Modelo 303: el IVA que has cobrado a tus clientes, separado por tipos.',
      'Modelo 130: tus ingresos y retenciones acumulados desde enero.',
      'Facto no apunta gastos, así que para el 130 tendrás que restar los tuyos.',
      'Nada se envía a Hacienda: son datos para que hagas tú la declaración o se los pases a tu gestor.',
    ],
  },
  verifactu: {
    texto: 'Cada factura emitida deja un registro con una huella digital encadenada a la anterior. Así se prueba que nadie ha cambiado tus facturas.',
    puntos: [
      '«Verificar cadena» comprueba que ningún registro se ha alterado ni falta.',
      'El QR de tus facturas sale de estos registros.',
      'Por ahora estos registros se guardan solo en tu ordenador: no se envían a la Agencia Tributaria.',
    ],
  },
  configuracion: {
    texto: 'Los ajustes de Facto.',
    puntos: [
      'Emisor: tus datos fiscales, dirección, IBAN, logo e impuestos por defecto.',
      'Series de numeración: crea series distintas si quieres numerar aparte, por ejemplo, otra actividad.',
      'Email: los datos de tu correo para enviar facturas desde Facto. Usa «Enviar email de prueba» para comprobarlo.',
      'Verifactu: el entorno al que apunta el QR. Déjalo en «Pruebas» mientras no factures de verdad.',
      'Sistema: el aspecto claro u oscuro y si Facto se abre al encender el ordenador.',
      'Copias de seguridad: Facto hace una copia al cerrar (una al día). Aquí puedes exportar una o restaurarla.',
    ],
  },
};

// Botón «?» de la esquina de la cabecera. Sin texto para esa pantalla no se pinta nada.
export function botonAyuda(seccion, sub, titulo) {
  const clave = sub === undefined ? seccion : /^(\d+|nuevo)$/.test(sub) ? `${seccion}/ficha` : `${seccion}/${sub}`;
  const ayuda = AYUDA[clave] ?? AYUDA[seccion];
  if (!ayuda) return null;
  return boton('', { className: 'boton-ayuda', 'data-variante': 'sutil', 'data-solo-icono': '', 'aria-label': 'Ayuda de esta pantalla', title: 'Ayuda de esta pantalla',
    onclick: () => {
      const cerrar = el('button', { type: 'submit', 'data-variante': 'principal' }, 'Entendido');
      const { dialogo: d } = dialogo({ titulo: `Ayuda: ${titulo}`, cuerpo: [el('p', {}, ayuda.texto), el('ul', {}, ayuda.puntos.map((p) => el('li', {}, p)))], pie: [cerrar] });
      d.addEventListener('close', () => d.remove());
      document.body.append(d);
      d.showModal();
      cerrar.focus();
    } }, 'info');
}
