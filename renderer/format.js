// Importes: en la UI se escriben en euros ("1.234,50"); en datos siempre céntimos enteros.
export const aEuros = (centimos) =>
  (centimos / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });

export const aTextoEditable = (centimos) => (centimos / 100).toFixed(2).replace('.', ',');

// Número escrito a la española, como texto canónico ('1.234,5' → '1234.5'), o null si no se entiende.
// Un punto seguido de grupos de 3 cifras es de miles ('2.500' = 2500); si no, es decimal ('2.5' y '0.125').
function canonico(texto) {
  const s = String(texto).trim().replace(/\s/g, '');
  const m = s.match(/^(-?)([1-9]\d{0,2}(?:\.\d{3})+|\d*)(?:,(\d*))?$/) ?? s.match(/^(-?)(\d+)\.(\d+)$/);
  if (!m || !/\d/.test(s)) return null;
  return `${m[1]}${m[2].replace(/\./g, '') || '0'}${m[3] ? `.${m[3]}` : ''}`;
}

// Cantidades y porcentajes: NaN si está vacío o no es un número.
export const aNumero = (texto) => { const c = canonico(texto); return c === null ? NaN : Number(c); };

// Devuelve céntimos enteros o NaN si el texto no es un importe válido (máx. 2 decimales).
export function aCentimos(texto) {
  const m = canonico(texto)?.match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!m) return NaN;
  return (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0')));
}

// Suma días a una fecha ISO 'AAAA-MM-DD' sin pasar por la zona horaria. Sin fecha devuelve ''.
export function sumarDias(iso, dias) {
  if (!iso) return '';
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
