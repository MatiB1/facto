// Importes: en la UI se escriben en euros ("1.234,50"); en datos siempre céntimos enteros.
export const aEuros = (centimos) =>
  (centimos / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const aTextoEditable = (centimos) => (centimos / 100).toFixed(2).replace('.', ',');

// Devuelve céntimos enteros o NaN si el texto no es un importe válido (máx. 2 decimales).
export function aCentimos(texto) {
  const s = String(texto).trim().replace(/\s/g, '');
  const normal = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const m = normal.match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return NaN;
  return (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0')));
}

// Suma días a una fecha ISO 'AAAA-MM-DD' sin pasar por la zona horaria.
export function sumarDias(iso, dias) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export const aFecha = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

// Hoy en ISO según la hora local del usuario (toISOString daría la fecha UTC).
export const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
