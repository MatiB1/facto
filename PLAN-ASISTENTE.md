# PLAN-ASISTENTE — Asistente de ayuda local (búsqueda semántica, sin internet)

> Plan de ejecución para Claude Sonnet. Léelo entero antes de empezar. Ejecuta las fases en orden y encadénalas sin pedir permiso entre ellas. Para solo si la verificación de una fase falla y no sabes arreglarla, o si dudas de verdad. Las reglas de `trabajo/PLAN.md` (sección 1) siguen vigentes: todo en español, sin frameworks ni paso de build en el renderer, seguridad Electron intacta (CSP, `contextIsolation`, `sandbox`), tests con `node:test` y atajos comentados con `// shortcut: …`.
> Antes de la primera búsqueda en el código: `graphify query "<pregunta>"` (regla de `CLAUDE.md`). Al terminar cada fase que toque código: `graphify update .`.
> Pruebas visuales: **siempre** con `FACTO_OCULTA=1`. Nunca abras ventanas visibles.

## 0. Qué se construye

Un panel lateral «Asistente», que se abre y se cierra cuando el usuario quiera. Responde a preguntas sobre cómo usar Facto y sobre dudas de facturación (IVA, retenciones, rectificativas, albaranes, modelos 303 y 130, Verifactu…).

**No es un chat generativo.** Es un buscador semántico sobre una base de respuestas escritas a mano:
- Un modelo de *embeddings* pequeño (`multilingual-e5-small`, unos 120 MB) convierte la pregunta en un vector, dentro de la app.
- Ese vector se compara con los vectores precalculados de la base de conocimiento.
- Se muestra la respuesta más parecida, o «no lo sé» si ninguna se parece lo suficiente.

Ventajas: no se inventa nada, funciona sin internet, no envía nada fuera del ordenador y va bien en PCs modestos (unos milisegundos por pregunta).

**Ya hecho (no lo reescribas):**
- `src/conocimiento.js`: la base de conocimiento, 125 entradas y unas 600 formas de preguntar. El esquema está en su cabecera.
- `test/fixtures/asistente-evaluacion.json`: 152 preguntas de evaluación, con faltas y lenguaje coloquial, más 15 fuera de tema (`esperado: null`). **No edites este archivo.**

**Fuera de alcance:**
- Chat generativo (LLM).
- Envío de preguntas a internet.
- Guardar el historial entre sesiones.
- Valoraciones «¿te ha servido?».
- Que el asistente ejecute acciones (crear facturas…).
- Fusionar con `renderer/ayuda.js`: el botón «?» de cada pantalla se queda como está.

## 1. Decisiones ya tomadas

1. **Dependencia nueva autorizada: solo `@huggingface/transformers`** (última versión estable, fijada exacta en `package.json`). Corre en el **proceso principal** (Node, `onnxruntime-node`), no en el renderer: no se toca la CSP. Si dentro de Electron solo funciona como ESM, cárgala con `await import()` desde CommonJS.
2. **Modelo: `Xenova/multilingual-e5-small`**, versión cuantizada (`onnx/model_quantized.onnx`). Uso: pooling `mean` y `normalize: true`, así que el coseno es un simple producto escalar. Prefijos de e5: `query: ` para la pregunta del usuario y para las `preguntas`/`titulo` de la base (comparación simétrica pregunta-pregunta), y `passage: ` para el texto de `respuesta`. Puedes probar otra combinación en la fase 2 si la evaluación mejora.
3. **El modelo va dentro del instalador**, en `resources/modelos/` (`extraResources`), no se descarga al usarlo. Se baja una sola vez al preparar el entorno con `scripts/descargar-modelo.js`, desde Hugging Face con **revisión (commit) fijada** y comprobando el SHA-256 de cada archivo. La carpeta `modelos/` va al `.gitignore`. En la app: `env.allowRemoteModels = false` y `env.localModelPath` apuntando a esa carpeta, así que nunca se conecta a internet.
4. **Índice precalculado y versionado**: `scripts/indexar-asistente.js` genera `src/asistente-indice.json` con:
   - `modelo`.
   - `hash`: SHA-256 de `JSON.stringify(require('./conocimiento'))`.
   - Por cada entrada, sus vectores: uno por cada pregunta, uno del título y uno de la respuesta, como Float32 en base64. Al decodificar, copia a un buffer alineado: un `Buffer` de base64 puede tener un `byteOffset` que no es múltiplo de 4.
   - `relacionadas`: las 3 entradas más cercanas a cada una, calculadas con el vector medio de cada entrada.

   Así la app no calcula ~900 embeddings al arrancar.
5. **Puntuación híbrida**:
   - `semántica` = máximo coseno entre la pregunta y los vectores de la entrada.
   - `léxica` = solape ponderado por IDF entre las palabras de la pregunta y las del título y las preguntas de la entrada. Texto normalizado: minúsculas, sin acentos (NFD y quitar `\p{M}`), sin puntuación, sin palabras vacías, y cada palabra recortada a sus 5 primeras letras como raíz barata («facturar», «facturas» → «factu»). Rescata términos exactos como «303», «R4», «Verifactu» o «albarán».
   - `final = semántica + pesoLexico × léxica + (entrada.pantallas incluye la pantalla actual ? bonusPantalla : 0)`.
   - Si `final < umbral`, no hay respuesta. Si la segunda está a menos de `margen` de la primera, se muestra también como «También puede interesarte».
   - Los cuatro números (`pesoLexico`, `bonusPantalla`, `umbral`, `margen`) son constantes en `src/asistente.js`, calibradas en la fase 2.
6. **Si el modelo no carga** (archivo dañado, PC sin recursos…), el asistente sigue funcionando **solo con la puntuación léxica**, con su propio umbral. Nunca muestra un error técnico al usuario: se escribe en `console.error` y ya.
7. **Datos en vivo**: las entradas con `dato` añaden una línea con cifras reales sacadas de `inicio.resumen(db)`. Ya existe y no sale del ordenador; no añadas consultas nuevas:
   - `cobros` → «Ahora mismo tienes X € pendientes de cobro; N facturas vencidas por Y €.»
   - `envios_fallidos` → «Tienes N envíos fallidos.» (o «No tienes envíos fallidos.»)
   - `borradores_recurrentes` → «Tienes N borradores por revisar.»
   - `iva_trimestre` → «IVA de tus facturas de este trimestre, hasta hoy: X €.»
   - `facturado` → «Facturado este mes: X €; este trimestre: Y €; este año: Z €.»

   Formatea los importes con el mismo helper de euros que ya usa el renderer (`aEuros`).

## 2. Fases

### Fase 0 — Viabilidad del modelo

1. Apunta el tamaño actual del instalador (`npm run dist`, o el último `.exe` de `dist/` si es de esta versión).
2. `npm install @huggingface/transformers` (versión exacta).
3. Escribe `scripts/descargar-modelo.js`. Baja a `modelos/multilingual-e5-small/` solo lo necesario: `config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json` si existe, y `onnx/model_quantized.onnx`. Usa URLs `https://huggingface.co/Xenova/multilingual-e5-small/resolve/<commit>/<archivo>`.
   - Fija el commit actual de `main` del repositorio del modelo y el SHA-256 de cada archivo como constantes en el script.
   - No descarga nada si los archivos ya están y su hash cuadra. Si un hash no cuadra, lanza un error.
   - Usa `fetch` nativo, sin dependencias.
   - Añade `modelos/` a `.gitignore`. Encadénalo en `postinstall` detrás de `electron-builder install-app-deps`.
4. Prueba con `cross-env ELECTRON_RUN_AS_NODE=1 electron <script de prueba>`, es decir, con el mismo Node que la app. Carga el pipeline sin red, calcula el embedding de 3 frases y mide:
   - tiempo de carga;
   - tiempo por pregunta (media de 20);
   - memoria RSS antes y después de cargar.

**Verificación:** carga < 5 s y < 300 ms por pregunta en esta máquina, y sin peticiones de red (desconecta `allowRemoteModels` y comprueba que sigue cargando). Si `transformers` no funciona en el Node de Electron y no encuentras arreglo razonable, **para y explica por qué**: no cambies de librería por tu cuenta.

### Fase 1 — Motor de búsqueda e índice

1. **`src/asistente.js`** (CommonJS, como el resto de `src/`). Exporta:
   - `normalizar(texto)` y `raices(texto)`, para la parte léxica.
   - `crear({ conocimiento, indice, embeber })`, que devuelve `{ buscar(texto, pantalla), sugerencias(pantalla) }`.
     - `embeber` es una función `async (texto) => Float32Array`, inyectable para los tests. Si es `null`, se usa solo la parte léxica.
     - `buscar` devuelve `{ respuestas: [entrada + puntuacion], relacionadas: [{ id, titulo }] }`. `respuestas` está vacío si no llega al umbral, y tiene como mucho 2 elementos (la primera y la del margen). `relacionadas` sale del índice, sin repetir lo que ya está en `respuestas`, como mucho 3.
     - `sugerencias(pantalla)` devuelve 4 entradas `{ id, titulo }` cuyas `pantallas` incluyen esa pantalla, en el orden de `conocimiento.js`. Para pantallas sin entradas: `primeros-pasos`, `crear-factura`, `quien-me-debe` y `sobre-asistente`.
   - `cargarModelo(dirModelos)`: promesa única y perezosa. Devuelve `embeber`, o `null` si falla.
2. **`scripts/indexar-asistente.js`**: genera `src/asistente-indice.json` según la decisión 4 y escribe en consola cuántos vectores y qué tamaño tiene.
3. **`test/asistente.test.js`** (añádelo a `test/run.js` si no se descubre solo). Comprueba:
   - El `hash` del índice coincide con el de `conocimiento.js`. Si no, el mensaje debe decir: «Ejecuta node scripts/indexar-asistente.js».
   - Los `id` son únicos y el índice tiene vectores para todos.
   - Cada ruta de `ir` existe. Rutas válidas:
     - `#/inicio`, `#/facturas`, `#/presupuestos`, `#/albaranes`, `#/proformas`, cada una también con `/nuevo`.
     - `#/recurrentes` y `#/recurrentes/nuevo`; `#/clientes`, `#/clientes/nuevo` y `#/clientes/importar`; `#/productos`.
     - `#/cobros`, `#/informes/libro`, `#/informes/trimestral`, `#/verifactu`.
     - `#/configuracion`, con o sin `?seccion=` seguido de `emisor`, `series`, `email`, `verifactu`, `sistema` o `copias`.
   - Cada `dato` es uno de los 5 de la decisión 7, y cada `pantallas` usa secciones reales de `renderer/app.js`, más `asistente` y `verifactu`.
   - `buscar` con un `embeber` falso (por ejemplo, vectores *one-hot* por palabra clave) ordena bien, aplica el bonus de pantalla, devuelve vacío por debajo del umbral y funciona con `embeber = null`.
   - `normalizar` quita acentos, mayúsculas y puntuación.

**Verificación:** `npm test` en verde.

### Fase 2 — Calidad: evaluación y calibrado

1. **`scripts/evaluar-asistente.js`**, con un script `"evaluar-asistente"` en `package.json` que lo ejecute con el Node de Electron. Pasa `test/fixtures/asistente-evaluacion.json` por `buscar` con el modelo real y con pantalla `null`, e informa de:
   - aciertos top-1 y top-3 (la esperada está entre las respuestas o las relacionadas);
   - preguntas válidas rechazadas;
   - preguntas fuera de tema rechazadas;
   - la lista de fallos, con lo que devolvió y su puntuación.

   Haz lo mismo en modo solo léxico (`embeber = null`).
2. Calibra `pesoLexico`, `bonusPantalla`, `umbral`, `margen` y el umbral léxico. Para arreglar fallos **puedes añadir formas de preguntar** en `preguntas` de `conocimiento.js`, pero **sin copiar ni parafrasear de cerca** las preguntas de la evaluación (si no, la medida deja de valer). No cambies las `respuesta` salvo erratas o para que cuadren con lo que hace el código; si cambias alguna, apúntalo para el informe. Reindexa tras cada cambio.
3. **Objetivos con el modelo:**
   - top-1 ≥ 80 % de las válidas;
   - top-3 ≥ 93 %;
   - al menos 12 de las 15 fuera de tema rechazadas;
   - como mucho un 5 % de válidas rechazadas.

   Si tras un calibrado razonable no se llega, **para y cuenta** los números y qué haría falta (por ejemplo, el modelo `multilingual-e5-base`, de unos 280 MB). No bucles indefinidamente.

**Verificación:** objetivos cumplidos. Guarda la salida final del script, con modelo y en modo léxico, para el informe.

### Fase 3 — Proceso principal e IPC

1. **`main.js`**: añade `dirModelos` a `deps`: `app.isPackaged ? path.join(process.resourcesPath, 'modelos') : path.join(__dirname, 'modelos')`. Mismo patrón que `dirBackups`.
2. **`src/ipc.js`**: crea el asistente una vez (`asistente.crear`, con `embeber` obtenido de `cargarModelo(deps.dirModelos)`) y registra dos canales:
   - `'asistente:preguntar': (texto, pantalla)`.
     - Valida la entrada: `texto` es una cadena; quítale los espacios y córtala a 500 caracteres. Si queda vacía, devuelve sin respuestas. `pantalla` solo vale si es una sección conocida; si no, `null`.
     - Si la primera respuesta tiene `dato`, añade sus cifras desde `inicio.resumen(db)`.
   - `'asistente:sugerencias': (pantalla)`: devuelve `sugerencias(pantalla)` y **lanza la carga del modelo en segundo plano**, sin esperarla. Así, cuando el usuario escriba, ya estará listo.
3. **`preload.js`**: dominio `asistente: ['preguntar', 'sugerencias']`. `test/ipc.test.js` comprueba que coincide.

**Verificación:** `npm test` en verde, incluido `ipc.test.js`.

### Fase 4 — Interfaz

1. **`renderer/asistente.js`** (módulo ES), importado desde `renderer/app.js`. Usa los componentes de `ui.js` (`el`, `icono`, `boton`, `cargarEn`…) y no inventes otros.
   - **Lanzador**: botón fijo abajo a la derecha, con icono `info` y el texto visible «Asistente», `aria-expanded` y `aria-controls`. **F1** abre y cierra el panel desde cualquier pantalla.
   - **Panel**: `<aside class="asistente" aria-label="Asistente de ayuda">` fijo a la derecha, a toda la altura y unos 380 px de ancho (que no pase del 90 % de la ventana). **No es modal**: se puede seguir usando la app con el panel abierto, y al navegar no se cierra ni pierde la conversación, porque vive fuera de `#contenido`.
     - Cabecera: «Asistente», debajo en pequeño «Funciona sin internet. Lo que escribes no sale de tu ordenador.», y botón de cerrar (`icono('cerrar')`).
     - Al abrir, el foco va al campo de texto. Escape, con el foco dentro del panel, lo cierra y devuelve el foco al lanzador.
   - **Conversación**: `<div role="log" aria-live="polite">`.
     - Cada pregunta del usuario se muestra como un mensaje.
     - Cada respuesta se muestra como una tarjeta: título (`h3`), párrafos y listas (las líneas que empiezan por `- ` forman un `<ul>`) y la línea del `dato` destacada si la hay. Debajo, los botones `ir` (enlaces `href`: navegan sin cerrar el panel) y, si `fiscal`, la nota «Orientativo. Si tienes dudas sobre tu caso, consúltalo con tu gestor.». Al final, «También puede interesarte», con fichas clicables (las relacionadas y la segunda respuesta): al pulsarlas se muestra esa respuesta directamente, sin buscar.
     - Todo el texto se pinta con `textContent`, nunca `innerHTML`.
   - **Sin respuesta**: «No tengo una respuesta para eso. Puedo ayudarte con el uso de Facto y con dudas de facturación. Prueba con otras palabras o con una de estas:» + las sugerencias de la pantalla actual.
   - **Estado inicial**: saludo corto + «Preguntas frecuentes en esta pantalla» con `sugerencias(pantalla)`. La pantalla actual es la primera parte del hash. Las sugerencias se refrescan con `hashchange` mientras la conversación esté vacía.
   - **Formulario**: `<form>` con un `<input>` (`maxlength=500`, etiqueta accesible «Escribe tu pregunta») y el botón «Preguntar». Mientras espera, el botón queda con `aria-busy`. Si tarda más de 300 ms (la primera vez, mientras carga el modelo), aparece «Preparando el asistente…» (`cargarEn`). La conversación hace scroll a la última respuesta.
2. **`renderer/style.css`**: añade las reglas **al final, dentro de la sección «Ajustes Facto»**, usando las variables y tokens que ya existen (colores, radios, sombras, espaciados). Debe verse bien en tema claro y oscuro y con zoom de 60 % a 160 %. No añadas fuentes ni iconos nuevos.
3. **`renderer/views/configuracion.js`**: si la ruta trae `?seccion=<id>`, desplaza a esa sección y márcala en las pestañas, igual que al pulsar una. Hoy no lo hace, y los botones `ir` del asistente lo usan.

**Verificación**, con `FACTO_OCULTA=1` y capturas con Playwright o REA por `--remote-debugging-port`, nunca con una ventana visible:
- Abrir con el lanzador y con F1. Ver las sugerencias de Inicio; ir a Albaranes y ver que cambian.
- Preguntar «cómo anulo una factura»: sale la respuesta con su botón y la nota fiscal.
- Preguntar «quién me debe dinero»: sale la línea con cifras reales.
- Preguntar «receta de paella»: sale la tarjeta de sin respuesta.
- Pulsar un botón `ir` a Configuración → Email: navega y desplaza hasta la sección, con el panel aún abierto.
- Escape cierra el panel y el foco vuelve al lanzador.
- Capturas en tema claro y oscuro.

### Fase 5 — Empaquetado

1. **`package.json` → `build`**:
   - `extraResources: [{ "from": "modelos", "to": "modelos" }]`.
   - Excluye de `files` lo que no haga falta en Windows x64: binarios de Linux y macOS de `onnxruntime-node` y, si la app sigue funcionando sin él, `onnxruntime-web`.
   - Comprueba que los `.node` nativos quedan fuera del asar (electron-builder lo hace solo; si no, `asarUnpack`).
2. **`npm run dist`**. Apunta el tamaño nuevo del instalador. Arranca `dist/win-unpacked/Facto.exe` con `FACTO_OCULTA=1` y `--remote-debugging-port` y comprueba que una pregunta se responde **con el modelo**, no en modo léxico. Para comprobarlo, expón un indicador interno o mira el log. **No ejecutes el instalador** en esta máquina.

**Verificación:** el ejecutable empaquetado responde usando el modelo, y conoces el tamaño del instalador antes y después.

### Fase 6 — Cierre

- `npm test` completo en verde. `graphify update .`.
- `SCREENS.md`: añade el panel del asistente (componentes, estados: inicial, cargando, respuesta, sin respuesta) y F1. En `README.md`: una línea en desarrollo sobre `scripts/descargar-modelo.js` y `scripts/indexar-asistente.js`, y otra sobre la regla de reindexar al tocar `src/conocimiento.js`. **No** edites `trabajo/PLAN.md`.
- **Informe final** (corto):
  - números de la evaluación, con modelo y en modo léxico;
  - tiempos y memoria de la fase 0;
  - tamaño del instalador antes y después;
  - preguntas añadidas a la base y cualquier respuesta corregida;
  - desvíos del plan con su motivo.

## 3. Supuestos (corregir si no encajan)

- El instalador crecerá unos 120-150 MB por el modelo y `onnxruntime`. Las actualizaciones de `electron-updater` son diferenciales (blockmap), así que el modelo no se vuelve a descargar en cada versión si no cambia.
- El modelo se carga en el proceso principal la primera vez que se abre el panel y se queda en memoria. `// shortcut: el modelo no se descarga de memoria; si molesta en equipos con poca RAM, liberarlo tras N minutos sin usar el panel.`
- La base de conocimiento la mantiene una persona: cada cambio en `src/conocimiento.js` exige reindexar (el test lo recuerda).
