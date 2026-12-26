const { REGIMENES } = require('./regimenes');

const TIPOS_IVA = [21, 10, 4];
// Recargo de equivalencia en décimas de punto: 5,2 % / 1,4 % / 0,5 %.
const RE_DECIMAS = { 21: 52, 10: 14, 4: 5 };

// Todo en enteros (BigInt en los productos intermedios, que superan 2^53): sin errores de coma flotante.
// Redondeo "half away from zero": una línea en negativo es el espejo exacto de la positiva.
function dividir(num, den) {
  const n = BigInt(num);
  const d = BigInt(den);
  const signo = n < 0n ? -1n : 1n;
  return Number(signo * ((signo * n * 2n + d) / (2n * d)));
}

// Convierte un decimal a entero escalado por `factor` (1000 = 3 decimales, 100 = 2), o NaN si tiene más decimales.
function escalar(valor, factor) {
  const v = Number(valor);
  const e = Math.round(v * factor);
  return Number.isFinite(v) && Math.abs(v * factor - e) < 1e-6 ? e : NaN;
}

function validarLinea(l, i) {
  const n = i + 1;
  const cantidad = escalar(l.cantidad, 1000);
  const descuento = escalar(l.descuento_pct ?? 0, 100);
  if (Number.isNaN(cantidad)) throw new Error(`Concepto ${n}: escribe una cantidad válida (hasta 3 decimales).`);
  if (!Number.isInteger(l.precio_unitario)) throw new Error(`Concepto ${n}: escribe un precio válido, por ejemplo 12,50.`);
  if (Number.isNaN(descuento) || descuento < 0 || descuento > 10000) throw new Error(`Concepto ${n}: el descuento debe estar entre 0 y 100 %.`);
  return { cantidad, descuento };
}

// entrada: { lineas: [{ cantidad, precio_unitario, descuento_pct?, tipo_iva }], regimen?, recargo_equivalencia?, irpf_pct?, descuento_pp_pct?, apartado? }
// descuento_pp_pct = descuento por pronto pago sobre el documento entero; se aplica a la base de cada grupo de IVA.
function calcular({ lineas, regimen = 'general', recargo_equivalencia = false, irpf_pct = 0, descuento_pp_pct = 0, apartado }) {
  const reg = REGIMENES[regimen];
  if (!reg) throw new Error(`Régimen fiscal desconocido: ${regimen}.`);
  const irpf = escalar(irpf_pct, 100);
  if (Number.isNaN(irpf) || irpf < 0 || irpf > 10000) throw new Error('El IRPF debe estar entre 0 y 100 %.');

  const pp = escalar(descuento_pp_pct ?? 0, 100);
  if (Number.isNaN(pp) || pp < 0 || pp > 10000) throw new Error('El descuento por pronto pago debe estar entre 0 y 100 %.');

  const grupos = new Map(); // tipo_iva -> suma de bases
  const calculadas = lineas.map((l, i) => {
    const { cantidad, descuento } = validarLinea(l, i);
    const tipo = reg.conIva ? Number(l.tipo_iva) : 0;
    if (reg.conIva && !TIPOS_IVA.includes(tipo)) throw new Error(`Línea ${i + 1}: el IVA debe ser 21, 10 o 4 %.`);
    // cantidad en milésimas × precio × (100 % − descuento en centésimas) / (1000 × 10000)
    const base = dividir(BigInt(cantidad) * BigInt(l.precio_unitario) * BigInt(10000 - descuento), 10_000_000);
    grupos.set(tipo, (grupos.get(tipo) ?? 0) + base);
    return { ...l, tipo_iva: tipo, base };
  });

  const aplicaRE = reg.conIva && !!recargo_equivalencia;
  const desglose = [...grupos].sort(([a], [b]) => b - a).map(([tipo_iva, bruta]) => {
    const base = dividir(BigInt(bruta) * BigInt(10000 - pp), 10000);
    return {
      tipo_iva,
      base,
      cuota: dividir(BigInt(base) * BigInt(tipo_iva), 100),
      tipo_re: aplicaRE ? RE_DECIMAS[tipo_iva] / 10 : 0,
      cuota_re: aplicaRE ? dividir(BigInt(base) * BigInt(RE_DECIMAS[tipo_iva]), 1000) : 0,
    };
  });

  const sum = (campo) => desglose.reduce((s, g) => s + g[campo], 0);
  const base = sum('base');
  const sumas = calculadas.reduce((s, l) => s + l.base, 0);
  const cuota_iva = sum('cuota');
  const cuota_re = sum('cuota_re');
  const retencion = dividir(BigInt(base) * BigInt(irpf), 10000);
  return {
    lineas: calculadas, desglose, sumas, descuento_pp: sumas - base, base, cuota_iva, cuota_re, retencion,
    total: base + cuota_iva + cuota_re - retencion,
    codigo_verifactu: reg.codigo, mencion: reg.mencion({ apartado }),
  };
}

module.exports = { calcular, TIPOS_IVA };
