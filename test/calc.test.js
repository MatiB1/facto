const test = require('node:test');
const assert = require('node:assert/strict');
const { calcular } = require('../src/calc');

const l = (cantidad, precio_unitario, tipo_iva = 21, descuento_pct = 0) => ({ cantidad, precio_unitario, tipo_iva, descuento_pct });
const cuadra = (r) => {
  assert.equal(r.total, r.base + r.cuota_iva + r.cuota_re - r.retencion);
  assert.equal(r.base, r.lineas.reduce((s, x) => s + x.base, 0));
  assert.equal(r.cuota_iva, r.desglose.reduce((s, g) => s + g.cuota, 0));
};

test('el IVA se redondea por grupo, no por línea', () => {
  // 3 líneas de 0,50 €: por línea serían 3 × round(10,5) = 33; por grupo round(31,5) = 32
  const r = calcular({ lineas: [l(1, 50), l(1, 50), l(1, 50)] });
  assert.equal(r.base, 150);
  assert.equal(r.cuota_iva, 32);
  assert.equal(r.total, 182);
  cuadra(r);
});

test('multitipo 21 + 10 + 4 en la misma factura', () => {
  const r = calcular({ lineas: [l(1, 10000, 21), l(2, 2500, 10), l(1, 2000, 4)] });
  assert.deepEqual(r.desglose.map((g) => [g.tipo_iva, g.base, g.cuota]), [[21, 10000, 2100], [10, 5000, 500], [4, 2000, 80]]);
  assert.equal(r.total, 17000 + 2680);
  cuadra(r);
});

test('recargo de equivalencia 5,2 / 1,4 / 0,5 por grupo', () => {
  const r = calcular({ lineas: [l(1, 10000, 21), l(1, 5000, 10), l(1, 2000, 4)], recargo_equivalencia: true });
  assert.deepEqual(r.desglose.map((g) => [g.tipo_re, g.cuota_re]), [[5.2, 520], [1.4, 70], [0.5, 10]]);
  assert.equal(r.cuota_re, 600);
  assert.equal(r.total, 17000 + 2680 + 600);
  cuadra(r);
});

test('IRPF 15 y 7 sobre la base', () => {
  const lineas = [l(1, 10000), l(1, 7000, 10)];
  assert.equal(calcular({ lineas, irpf_pct: 15 }).retencion, 2550);
  const r = calcular({ lineas, irpf_pct: 7 });
  assert.equal(r.retencion, 1190);
  assert.equal(r.total, 17000 + 2100 + 700 - 1190);
  cuadra(r);
  assert.equal(calcular({ lineas: [l(1, 333)], irpf_pct: 15 }).retencion, 50); // 49,95 → 50
});

test('descuentos y cantidades decimales', () => {
  assert.equal(calcular({ lineas: [l(1.5, 999, 21, 10)] }).lineas[0].base, 1349); // 1348,65
  assert.equal(calcular({ lineas: [l(0.333, 1000)] }).lineas[0].base, 333);
  assert.equal(calcular({ lineas: [l(2, 1000, 21, 12.5)] }).lineas[0].base, 1750);
  assert.equal(calcular({ lineas: [l(1, 1000, 21, 100)] }).lineas[0].base, 0);
  assert.equal(calcular({ lineas: [l(2.5, 1)] }).lineas[0].base, 3);
});

test('las líneas en negativo son el espejo exacto de las positivas (rectificativas)', () => {
  const pos = calcular({ lineas: [l(2.5, 1), l(1, 50), l(1, 50), l(1, 50)], irpf_pct: 15 });
  const neg = calcular({ lineas: [l(-2.5, 1), l(-1, 50), l(-1, 50), l(-1, 50)], irpf_pct: 15 });
  for (const k of ['base', 'cuota_iva', 'retencion', 'total']) assert.equal(neg[k], -pos[k]);
});

test('importes grandes no pierden precisión', () => {
  const r = calcular({ lineas: [l(999999.999, 99999999999)] });
  assert.equal(r.base, Number((999999999n * 99999999999n + 500n) / 1000n));
});

test('regímenes sin IVA: tipo 0, sin recargo, con mención y código Verifactu', () => {
  const lineas = [l(1, 10000, 21)];
  const e = calcular({ lineas, regimen: 'exenta', recargo_equivalencia: true, apartado: 22 });
  assert.deepEqual([e.cuota_iva, e.cuota_re, e.total, e.codigo_verifactu], [0, 0, 10000, 'E1']);
  assert.match(e.mencion, /art\. 20\.Uno\.22º/);
  assert.equal(calcular({ lineas, regimen: 'exenta' }).mencion, 'Operación exenta de IVA según art. 20 de la Ley 37/1992');
  assert.deepEqual(['intracom_entrega', 'intracom_servicio', 'exportacion', 'isp', 'no_sujeta', 'no_sujeta_localizacion']
    .map((regimen) => calcular({ lineas, regimen }).codigo_verifactu), ['E5', 'N2', 'E2', 'S2', 'N1', 'N2']);
  assert.equal(calcular({ lineas, regimen: 'isp', irpf_pct: 15 }).total, 10000 - 1500);
  assert.equal(calcular({ lineas }).mencion, '');
});

test('validaciones', () => {
  assert.throws(() => calcular({ lineas: [l(1.0001, 100)] }), /3 decimales/);
  assert.throws(() => calcular({ lineas: [l(1, 10.5)] }), /precio válido/);
  assert.throws(() => calcular({ lineas: [l(1, 100, 5)] }), /IVA/);
  assert.throws(() => calcular({ lineas: [l(1, 100, 21, 101)] }), /descuento/);
  assert.throws(() => calcular({ lineas: [l(1, 100)], irpf_pct: -1 }), /IRPF/);
  assert.throws(() => calcular({ lineas: [l(1, 100)], regimen: 'x' }), /desconocido/);
  assert.equal(calcular({ lineas: [] }).total, 0);
});

test('descuento por pronto pago: 0 % no cambia nada y añade sumas / descuento_pp', () => {
  const lineas = [l(1, 10000, 21), l(2, 2500, 10), l(1, 2000, 4)];
  const r = calcular({ lineas, descuento_pp_pct: 0 });
  assert.deepEqual(r, calcular({ lineas }));
  assert.deepEqual([r.sumas, r.descuento_pp, r.base, r.total], [17000, 0, 17000, 17000 + 2680]);
  cuadra(r);
});

test('descuento por pronto pago: se aplica a la base de cada grupo de IVA y las cuotas salen de la base descontada', () => {
  const r = calcular({ lineas: [l(1, 10000, 21), l(2, 2500, 10), l(1, 2000, 4)], descuento_pp_pct: 10 });
  assert.deepEqual(r.desglose.map((g) => [g.tipo_iva, g.base, g.cuota]), [[21, 9000, 1890], [10, 4500, 450], [4, 1800, 72]]);
  assert.deepEqual([r.sumas, r.descuento_pp, r.base, r.total], [17000, 1700, 15300, 15300 + 2412]);
  assert.deepEqual(r.lineas.map((x) => x.base), [10000, 5000, 2000]); // las líneas conservan su base sin descontar
  assert.equal(r.cuota_iva, 1890 + 450 + 72);
});

test('descuento por pronto pago: redondeo half away from zero por grupo, simétrico en negativo', () => {
  assert.deepEqual(['base', 'descuento_pp'].map((k) => calcular({ lineas: [l(1, 25)], descuento_pp_pct: 10 })[k]), [23, 2]); // 22,5 -> 23
  assert.deepEqual(['base', 'descuento_pp'].map((k) => calcular({ lineas: [l(-1, 25)], descuento_pp_pct: 10 })[k]), [-23, -2]);
  assert.equal(calcular({ lineas: [l(1, 333)], descuento_pp_pct: 12.5 }).base, 291); // 291,375
  assert.equal(calcular({ lineas: [l(1, 10000)], descuento_pp_pct: 100 }).total, 0);
});

test('descuento por pronto pago: el IRPF se calcula sobre la base descontada', () => {
  const r = calcular({ lineas: [l(1, 10000)], irpf_pct: 15, descuento_pp_pct: 10 });
  assert.deepEqual([r.base, r.cuota_iva, r.retencion, r.total], [9000, 1890, 1350, 9000 + 1890 - 1350]);
});

test('descuento por pronto pago fuera de 0-100 % se rechaza', () => {
  for (const v of [-1, 100.01, 'x', 1.234]) assert.throws(() => calcular({ lineas: [l(1, 100)], descuento_pp_pct: v }), /pronto pago/);
});
