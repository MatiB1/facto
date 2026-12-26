// Diseño y rejilla de albarán que Facto traía de serie hasta la 0.2.5. Ya no son valores por defecto: solo los usa la migración 15,
// para que quien ya los estaba imprimiendo no note ningún cambio.
// Texto del recuadro «ATENCIÓN» del modelo (el título lo pone la plantilla).
const AVISO = 'Es obligación del cliente revisar la mercancía antes de firmar el conforme. Si faltase algún artículo, hágalo reflejar en la parte de atrás del documento. De no ser así, lamentablemente no se podrá atender ninguna reclamación.';
const PLANTILLA_ALBARAN = {
  columnas: [
    [
      { titulo: 'Línea de Productos Químicos', unidad: 'Litros', productos: ['Jabón lavavajillas máquina', 'Abrillantador lavavajillas', 'Jabón manual para vajilla', 'Desengrasante plancha', 'Desengrasante universal', 'Fregasuelos bioalcohol', 'Gel de manos para baños', 'Desinfectante general', 'Limpiacristales líquido', 'Jabón + abrillantador máquina', 'Lejía'] },
      { titulo: 'Línea Celulosa/Papel Aluminio/Papel Film', unidad: 'Cantidad', productos: ['Pack mecha extra', 'Pack higiénico industrial', 'Papel térmico 80x80', 'Papel térmico tpv', 'Rollo papel aluminio 30', 'Rollo papel aluminio 40', 'Pack papel film de 30', 'Pack papel film de 45', 'Toallas de papel tissu'] },
      { titulo: 'Línea Envases Comida Para Llevar', unidad: 'Cantidad', productos: ['Bolsas papel Kraft con asa', 'Cajas Kraft comida', 'Envases bisagra PP 500 c.c.', 'Envases bisagra PP 750 c.c.', 'Envases bisagra PP 1000 c.c.', 'Envase pollo + tapas', 'Tapas vasos cartón 240 c.c.', 'Vasos cartón decor 240 c.c.'] },
    ],
    [
      { titulo: 'Línea Varios/Bolsas Basura y Guantes de Nitrilo', unidad: 'Cantidad', productos: ['Bolsa basura 52x58', 'Bolsa basura 85x105', 'Bolsa basura 115x150', 'Bolsas camiseta 42x53', 'Cepillos de barrer', 'Fregonas algodón o microfibra', 'Guantes nitrilo negros', 'Guantes nitrilo azules', 'Guantes satinados', 'Gorros cocina desechables', 'Nanas industrial 60 gr.', 'Caja de piedras limpieza plancha', 'Rollo bayeta estampada', 'Rollo trapo plancha', 'Pack salvauñas grande', 'Pack de bayetas microfibra'] },
      { titulo: 'Línea de Servilletas de Papel y Manteles Polipropileno', unidad: 'Cantidad', productos: ['Mantelin 30x40', 'Servilletas 20x20', 'Servilletas 30x30', 'Servilletas 40x40', 'Servilletas miniservi', 'Servilletas'] },
    ],
  ],
};
const DISENO = { plantilla: 'talonario', color: '#0b4fd6', fuente: 'sans', logo: 'mediano', pie: '', aviso: AVISO };

module.exports = { AVISO, PLANTILLA_ALBARAN, DISENO };
