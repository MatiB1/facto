const test = require('node:test');
const assert = require('node:assert/strict');
const { entorno } = require('./helpers');
const documentos = require('../src/documentos');
const clientes = require('../src/clientes');
const v = require('../src/verifactu');

const AHORA = new Date(2026, 10, 28, 10, 15, 0);
const HOY = { hoy: '2030-01-01', ahora: AHORA };

test('huella: ejemplos oficiales de la AEAT (especificación de huella, sección 6)', () => {
  const caso1 = {
    id_emisor: '89890001K', num_serie: '12345678/G33', fecha_expedicion: '01-01-2024', tipo_factura: 'F1',
    cuota_total: '12.35', importe_total: '123.45', huella_anterior: '', fecha_hora_huso: '2024-01-01T19:20:30+01:00',
  };
  assert.equal(v.cadenaHuella(caso1), 'IDEmisorFactura=89890001K&NumSerieFactura=12345678/G33&FechaExpedicionFactura=01-01-2024&TipoFactura=F1&CuotaTotal=12.35&ImporteTotal=123.45&Huella=&FechaHoraHusoGenRegistro=2024-01-01T19:20:30+01:00');
  const h1 = v.calcularHuella(caso1);
  assert.equal(h1, '3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60');
  const caso2 = { ...caso1, num_serie: '12345679/G34', huella_anterior: h1, fecha_hora_huso: '2024-01-01T19:20:35+01:00' };
  assert.equal(v.calcularHuella(caso2), 'F7B94CFD8924EDFF273501B01EE5153E4CE8F259766F88CF6ACB8935802A2B97');
});

test('formatos: importes y fecha-hora con huso', () => {
  assert.deepEqual([0, 5, 12345, -50, 100].map(v.importe), ['0.00', '0.05', '123.45', '-0.50', '1.00']);
  assert.match(v.fechaHoraHuso(AHORA), /^2026-11-28T10:15:00[+-]\d\d:\d\d$/);
});

test('cadena de 3 facturas: encadenadas, importes sin IRPF y cuota con recargo', () => {
  const { db, borrador } = entorno();
  const re = clientes.guardar(db, { nombre: 'Comercio', nif: '12345678Z', recargo_equivalencia: true });
  const emitir = (fecha, extra) => documentos.emitir(db, borrador(fecha, extra).id, HOY);
  emitir('2026-11-01'); emitir('2026-11-02', { cliente_id: re.id }); emitir('2026-11-03');
  const [r1, r2, r3] = v.listar(db);
  assert.equal(r1.huella_anterior, '');
  assert.equal(r2.huella_anterior, r1.huella);
  assert.equal(r3.huella_anterior, r2.huella);
  assert.equal(r1.huella.length, 64);
  // factura 1: base 100,00, IVA 21,00, IRPF 15 % => se cobran 106,00, pero ImporteTotal = 121,00
  assert.deepEqual([r1.num_serie, r1.fecha_expedicion, r1.tipo_factura, r1.cuota_total, r1.importe_total], ['F2026-0001', '01-11-2026', 'F1', '21.00', '121.00']);
  assert.deepEqual([r2.cuota_total, r2.importe_total], ['26.20', '126.20']); // IVA 21,00 + recargo 5,20
  assert.deepEqual(v.verificarCadena(db), { ok: true, total: 3, roto: null });
});

test('verificarCadena detecta un registro alterado y un hueco', () => {
  const { db, borrador } = entorno();
  for (const f of ['2026-11-01', '2026-11-02', '2026-11-03']) documentos.emitir(db, borrador(f).id, HOY);
  assert.throws(() => db.prepare("UPDATE registros_facturacion SET importe_total = '1.00' WHERE id = 2").run(), /inalterables/);
  assert.throws(() => db.prepare('DELETE FROM registros_facturacion WHERE id = 2').run(), /inalterables/);
  assert.doesNotThrow(() => db.prepare("UPDATE registros_facturacion SET estado_envio = 'enviado' WHERE id = 2").run());

  db.exec('DROP TRIGGER registros_no_update; DROP TRIGGER registros_no_delete');
  db.prepare("UPDATE registros_facturacion SET importe_total = '1.00' WHERE id = 2").run();
  const alterado = v.verificarCadena(db);
  assert.equal(alterado.ok, false);
  assert.equal(alterado.roto.id, 2);
  assert.match(alterado.roto.motivo, /huella no coincide/);

  db.prepare("UPDATE registros_facturacion SET importe_total = '121.00' WHERE id = 2").run();
  assert.equal(v.verificarCadena(db).ok, true);
  db.prepare('DELETE FROM registros_facturacion WHERE id = 2').run();
  const hueco = v.verificarCadena(db);
  assert.equal(hueco.roto.id, 3);
  assert.match(hueco.roto.motivo, /No enlaza/);
});

test('verificarCadena detecta que la factura no coincide con su registro', () => {
  const { db, borrador } = entorno();
  documentos.emitir(db, borrador('2026-11-01').id, HOY);
  db.exec('DROP TRIGGER documentos_emitidos_no_update');
  db.prepare('UPDATE documentos SET base = base + 100').run();
  assert.match(v.verificarCadena(db).roto.motivo, /no coinciden con la factura/);
});

test('presupuestos no generan registro; si falla la emisión no queda registro', () => {
  const { db, borrador } = entorno();
  documentos.emitir(db, borrador('2026-11-01', {}, 'presupuesto').id, { ahora: AHORA });
  assert.equal(v.listar(db).length, 0);
  const sinLineas = borrador('2026-11-02', { lineas: [] });
  assert.throws(() => documentos.emitir(db, sinLineas.id, HOY));
  assert.equal(v.listar(db).length, 0);
});

test('rectificativa: tipo R*, referencia a la original y payload por diferencias', () => {
  const { db, cliente, borrador } = entorno();
  const original = documentos.emitir(db, borrador('2026-11-01').id, HOY);
  const serieR = db.prepare("SELECT id FROM series WHERE tipo = 'rectificativa'").get().id;
  const rect = documentos.guardar(db, {
    ...documentos.nuevo(db, 'rectificativa', { hoy: '2026-11-10' }), cliente_id: cliente.id, serie_id: serieR,
    rectifica_id: original.id, tipo_rectificativa: 'R1', motivo: 'Precio mal aplicado',
    lineas: [{ descripcion: 'Servicio', cantidad: -1, precio_unitario: 2000, tipo_iva: 21 }],
  });
  const sinMotivo = documentos.guardar(db, { ...rect, id: undefined, motivo: '' });
  assert.throws(() => documentos.emitir(db, sinMotivo.id, HOY), /motivo/);

  const emitida = documentos.emitir(db, rect.id, HOY);
  assert.equal(emitida.numero, 'R2026-0001');
  const r = v.listar(db)[1];
  assert.deepEqual([r.tipo_factura, r.cuota_total, r.importe_total], ['R1', '-4.20', '-24.20']);
  const payload = JSON.parse(db.prepare('SELECT payload FROM registros_facturacion WHERE id = 2').get().payload);
  assert.deepEqual(payload.facturasRectificadas, [{ idEmisor: '12345678Z', numSerie: 'F2026-0001', fecha: '01-11-2026' }]);
  assert.equal(payload.tipoRectificativa, 'I');
  assert.deepEqual(payload.destinatarios, [{ nombre: 'Empresa SL', nif: 'B12345674' }]);
  assert.deepEqual(payload.desglose[0], { impuesto: '01', claveRegimen: '01', calificacionOperacion: 'S1', tipoImpositivo: 21, baseImponible: -2000, cuotaRepercutida: -420 });
  assert.equal(v.verificarCadena(db).ok, true);
});

test('regímenes en el payload: exportación E2/02, intracomunitario N2 con IDOtro, ISP S2 con cuota 0', () => {
  const { db, cliente: nacional, borrador } = entorno();
  const ue = clientes.guardar(db, { nombre: 'Société', pais: 'FR', tipo_id: 'NIF-IVA', nif: 'FR12345678901' });
  const payload = (id) => JSON.parse(db.prepare('SELECT payload FROM registros_facturacion WHERE documento_id = ?').get(id).payload);
  const e = documentos.emitir(db, borrador('2026-11-01', { cliente_id: ue.id, regimen: 'exportacion' }).id, HOY);
  assert.deepEqual(payload(e.id).desglose[0], { impuesto: '01', claveRegimen: '02', operacionExenta: 'E2', baseImponible: 10000 });
  assert.deepEqual(payload(e.id).destinatarios[0].idOtro, { codigoPais: 'FR', idType: '02', id: 'FR12345678901' });
  const n = documentos.emitir(db, borrador('2026-11-02', { cliente_id: ue.id, regimen: 'intracom_servicio' }).id, HOY);
  assert.deepEqual(payload(n.id).desglose[0], { impuesto: '01', claveRegimen: '01', calificacionOperacion: 'N2', baseImponibleOimporteNoSujeto: 10000 });
  const s = documentos.emitir(db, borrador('2026-11-03', { cliente_id: nacional.id, regimen: 'isp' }).id, HOY);
  assert.deepEqual(payload(s.id).desglose[0], { impuesto: '01', claveRegimen: '01', calificacionOperacion: 'S2', tipoImpositivo: 0, baseImponible: 10000, cuotaRepercutida: 0 });
});

test('QR: URL por entorno con numserie codificado, y PNG', async () => {
  const datos = { nif: '89890001K', numserie: '12345678&G33', fecha: '01-01-2024', importe: '241.40' };
  assert.equal(v.urlQr(datos, 'pruebas'), 'https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR?nif=89890001K&numserie=12345678%26G33&fecha=01-01-2024&importe=241.40');
  assert.match(v.urlQr(datos, 'produccion'), /^https:\/\/www2\.agenciatributaria\.gob\.es\/wlpl\/TIKE-CONT\/ValidarQR\?nif=/);
  const { db, borrador } = entorno();
  const f = documentos.emitir(db, borrador('2026-11-01').id, HOY);
  assert.match(await v.qrDocumento(db, f.id), /^data:image\/png;base64,/);
  assert.equal(await v.qrDocumento(db, 9999), null);
});
