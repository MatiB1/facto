// Regímenes fiscales de un documento y su código Verifactu.
// Códigos contrastados con "Validaciones_Errores_Veri-Factu.pdf" (AEAT):
//   CalificacionOperacion: S1 sujeta sin ISP, S2 sujeta con ISP (tipo y cuota = 0), N1 no sujeta (arts. 7 y 14 y otros), N2 no sujeta por localización.
//   OperacionExenta (IVA): E1 art. 20, E2 art. 21, E3 art. 22, E4 arts. 23 y 24, E5 art. 25, E6 otros.
//   Con ClaveRegimen 01 no se admiten E2 ni E3, por eso la exportación lleva ClaveRegimen 02.
// Corrección respecto a PLAN.md: en servicios intracomunitarios (N2) el artículo aplicable es el de localización
// (art. 69 LIVA); el art. 84 LIVA es la ISP cuando el destinatario está en España (régimen "isp", S2).
// Los artículos de la LIVA citados en las menciones salen de la ley, no del documento de la AEAT: revisarlos con un asesor.
//
// `exenta`: el código va en OperacionExenta; si no, en CalificacionOperacion.
// `conIva`: solo el régimen general repercute IVA (y admite recargo de equivalencia).

const REGIMENES = {
  general: { nombre: 'General', codigo: 'S1', clave: '01', exenta: false, conIva: true, mencion: () => '' },
  exenta: {
    nombre: 'Exenta (art. 20 LIVA)', codigo: 'E1', clave: '01', exenta: true, conIva: false,
    // apartado: número del art. 20.Uno que aplica; opcional.
    mencion: ({ apartado } = {}) => (apartado
      ? `Operación exenta de IVA según art. 20.Uno.${apartado}º de la Ley 37/1992`
      : 'Operación exenta de IVA según art. 20 de la Ley 37/1992'),
  },
  intracom_entrega: {
    nombre: 'Entrega intracomunitaria', codigo: 'E5', clave: '01', exenta: true, conIva: false, exigeNifIva: true,
    mencion: () => 'Entrega intracomunitaria exenta de IVA, art. 25 de la Ley 37/1992',
  },
  intracom_servicio: {
    nombre: 'Servicio intracomunitario', codigo: 'N2', clave: '01', exenta: false, conIva: false, exigeNifIva: true,
    mencion: () => 'Operación no sujeta por reglas de localización (art. 69 de la Ley 37/1992). Inversión del sujeto pasivo.',
  },
  exportacion: {
    nombre: 'Exportación', codigo: 'E2', clave: '02', exenta: true, conIva: false,
    mencion: () => 'Exportación exenta de IVA, art. 21 de la Ley 37/1992',
  },
  isp: {
    nombre: 'Inversión del sujeto pasivo (nacional)', codigo: 'S2', clave: '01', exenta: false, conIva: false,
    mencion: () => 'Inversión del sujeto pasivo, art. 84.Uno.2º de la Ley 37/1992',
  },
  no_sujeta: {
    nombre: 'No sujeta (arts. 7 y 14 LIVA)', codigo: 'N1', clave: '01', exenta: false, conIva: false,
    mencion: () => 'Operación no sujeta a IVA',
  },
  no_sujeta_localizacion: {
    nombre: 'No sujeta por localización', codigo: 'N2', clave: '01', exenta: false, conIva: false,
    mencion: () => 'Operación no sujeta a IVA por reglas de localización (arts. 68 a 70 de la Ley 37/1992)',
  },
};

module.exports = { REGIMENES };
