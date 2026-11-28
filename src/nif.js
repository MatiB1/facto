const LETRAS_DNI = 'TRWAGMYFPDXBNJZSQVHLCKE';
const CONTROL_CIF = 'JABCDEFGHI';
const SOLO_LETRA = 'NPQRSW';
const SOLO_DIGITO = 'ABEH';

const normalizar = (s) => String(s ?? '').toUpperCase().replace(/[\s.-]/g, '');

function controlCif(digitos) {
  let suma = 0;
  [...digitos].forEach((c, i) => {
    const n = Number(c);
    // posiciones impares (1.ª, 3.ª…) se duplican y se suman sus cifras
    suma += i % 2 === 0 ? Math.floor((n * 2) / 10) + ((n * 2) % 10) : n;
  });
  return (10 - (suma % 10)) % 10;
}

// Devuelve 'DNI' | 'NIE' | 'CIF' si es válido, o null.
// shortcut: no acepta NIF especiales K/L/M (menores y extranjeros sin NIE), añadirlos si un cliente los pide.
function tipoNif(valor) {
  const s = normalizar(valor);
  let m = s.match(/^(\d{8})([A-Z])$/);
  if (m) return LETRAS_DNI[Number(m[1]) % 23] === m[2] ? 'DNI' : null;
  m = s.match(/^([XYZ])(\d{7})([A-Z])$/);
  if (m) return LETRAS_DNI[Number('XYZ'.indexOf(m[1]) + m[2]) % 23] === m[3] ? 'NIE' : null;
  m = s.match(/^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/);
  if (m) {
    const [, org, digitos, control] = m;
    const n = controlCif(digitos);
    const esLetra = /[A-J]/.test(control);
    if (SOLO_LETRA.includes(org) && !esLetra) return null;
    if (SOLO_DIGITO.includes(org) && esLetra) return null;
    return control === (esLetra ? CONTROL_CIF[n] : String(n)) ? 'CIF' : null;
  }
  return null;
}

const nifValido = (valor) => tipoNif(valor) !== null;
module.exports = { tipoNif, nifValido, normalizarNif: normalizar };
