import { el } from '../ui.js';
import { formularioEmisor } from './emisor.js';

export default {
  titulo: 'Bienvenido a Facto',
  async render(contenedor) {
    const config = await window.api.config.obtener();
    const cabecera = contenedor.querySelector('.cabecera-pagina');
    const titulo = el('p', {});
    const alPaso = (n) => {
      titulo.textContent = `Configuración inicial · Paso ${n + 1} de 4`;
      cabecera.querySelector('h1').textContent = ['Tus datos fiscales', 'Tu dirección', 'Cobro y logo', 'Valores por defecto'][n];
    };
    const form = formularioEmisor(config, () => { location.hash = '#/inicio'; }, { pasos: true, alPaso });
    cabecera.querySelector('div').prepend(titulo);
    contenedor.append(el('div', { className: 'asistente' }, cabecera, form));
  },
};
