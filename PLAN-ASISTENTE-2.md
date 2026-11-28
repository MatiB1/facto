# PLAN-ASISTENTE-2 — Mejor en «cómo se usa» y respuestas con los datos reales del usuario

> Plan de ejecución para Claude Sonnet. Léelo entero antes de empezar. Ejecuta las fases en orden y encadénalas sin pedir permiso entre ellas. Para solo si la verificación de una fase falla y no sabes arreglarla, o si dudas de verdad. Siguen vigentes las reglas de `trabajo/PLAN.md` (sección 1) y las de `PLAN-ASISTENTE.md`: todo en español, sin dependencias nuevas, CSP intacta, tests con `node:test`, atajos comentados con `// shortcut: …` y cambios quirúrgicos.
> Antes de la primera búsqueda en el código: `graphify query "<pregunta>"` (regla de `CLAUDE.md`). Al terminar cada fase que toque código: `graphify update .`.
> Pruebas visuales: **siempre** con `FACTO_OCULTA=1` y un `--user-data-dir` temporal. Nunca abras ventanas visibles ni toques la BD real.

## 0. Objetivo

El asistente debe responder bien a dos tipos de pregunta:
1. **Cómo se usa Facto.** Hoy acierta a la primera el 86 % de la evaluación; casi todos los fallos son por centésimas entre dos respuestas parecidas.
2. **Los datos reales del usuario**: «¿cuánto me debe Construcciones López?», «¿cuánto facturé en marzo?», «¿está pagada la F2026-0007?», «¿qué albaranes tengo sin facturar?»… Se resuelve con consultas locales a la BD: sin LLM y sin que nada salga del ordenador.

**Ya hecho (no lo reescribas):**
- `src/conocimiento.js`:
  - 29 entradas nuevas, para un total de 154. Son tareas concretas de uso y 16 entradas de datos.
  - El campo `dato` se ha sustituido por `consulta: '<nombre>'`. Hay 24 entradas con consulta, de 22 tipos.
  - Las preguntas de esas entradas hablan de «el cliente» o «la factura».
- `src/asistente-fuera.js`: 43 frases de otros temas (ejemplos negativos).
- `test/fixtures/asistente-datos.json`: 73 casos de evaluación de datos, con la consulta esperada y lo que hay que reconocer (cliente, periodo, número), con «hoy» = 2026-11-28 y 6 clientes de prueba. **No lo edites**, igual que `asistente-evaluacion.json`.

**Fuera de alcance:**
- LLM o chat generativo.
- Conversación libre de varios turnos. Solo existe el turno de «¿qué cliente?» descrito abajo.
- Acciones que modifiquen datos: el asistente solo **lee**.
- Gráficos en el panel.
- Exportar resultados.

## 1. Decisiones ya tomadas

### 1.1 Reconocer cliente, periodo y número: `src/entidades.js` (puro, sin BD)

**`periodo(texto, hoy)`** devuelve `{ desde, hasta, etiqueta }` o `null`. `etiqueta` es para mostrar, por ejemplo «en marzo de 2026».

| Expresión | Resultado |
|---|---|
| «hoy», «ayer» | ese día |
| «esta semana», «la semana pasada» | de lunes a domingo |
| «este mes», «el mes pasado» | mes natural |
| «en marzo» | mes natural; sin año, es el último marzo que **no** sea futuro («en diciembre» un 28/11/2026 = diciembre de 2025) |
| «marzo de 2025» | ese mes de ese año |
| «este trimestre», «el trimestre pasado» | trimestre natural |
| «primer/segundo/tercer/cuarto trimestre», «1T», «1er trimestre», «T3», cualquiera con «de 2025» | ese trimestre |
| «este año», «el año pasado», «en 2025» | año natural |
| «desde enero», «desde marzo» | de ese mes hasta hoy |
| «últimos N días», «últimos N meses» | hasta hoy |
| «próximos N días» | desde hoy |

Los rangos «este mes / trimestre / año» llegan hasta el final natural, no hasta hoy. Comprueba cada fila con los casos de `asistente-datos.json`.

**`numeroDocumento(texto)`**: regex sin distinguir mayúsculas, del tipo `\b([A-Z]{1,4})\s?(\d{4})-(\d{1,4})\b`. Lo normaliza a `PREFIJO + AÑO + '-' + 4 cifras` («f2026-12» → «F2026-0012»).

**`clientes(texto, lista)`**: `lista` es `[{ id, nombre, nif }]`. Devuelve `{ encontrados: [{ id, nombre, puntuacion }], tramo }`, donde `tramo` es el texto que coincidió, para sustituirlo.
- Normaliza nombres y pregunta como `normalizar()` de `asistente.js`.
- Quita de los nombres las formas jurídicas (`sl`, `slu`, `slp`, `sa`, `sll`, `cb`, `scp`, `sc`, `sociedad limitada`…) y las palabras vacías.
- Ignora en la pregunta las palabras del dominio: factura(s), cliente(s), cobro(s), iva, mes, año, presupuesto(s), albarán(es)…
- Puntuación de cada cliente = peso de sus palabras presentes en la pregunta / peso total de sus palabras. El peso es el IDF entre los nombres de clientes: «construcciones» pesa poco si hay muchas constructoras.
- Una palabra coincide si es igual o si está a distancia de edición ≤ 1 y tiene 5 letras o más («lopes» → «lopez»).
- Coincidencia exacta de NIF = puntuación 1.
- Candidato si puntuación ≥ 0,5. Si dos candidatos quedan a menos de 0,15, hay **ambigüedad** y se devuelven ambos.

`// shortcut:` la lista de clientes se lee entera en cada pregunta (`SELECT id, nombre, nif`). Si alguien tiene decenas de miles de clientes, cachearla.

### 1.2 Las consultas: `src/consultas.js`

Cada consulta es `{ requiere: [...], admite: [...], ejecutar(db, slots, { hoy, deps }) }`. Los slots posibles son `cliente_id`, `periodo`, `numero`, `documento_id` y `tipo`.

`ejecutar` devuelve un **resultado ya redactado** (el renderer no tiene lógica):

```js
{ titulo, frases: [string], filas: [{ texto, detalle, ruta }], mas: N /* filas no mostradas */, ir: [[texto, ruta]], vacio: bool }
```

- Importes con el mismo formato que `aEuros` del renderer: `toLocaleString('es-ES', 2 decimales) + ' €'`. Fechas en `dd/mm/aaaa`.
- Máximo 8 filas.
- Rutas de documentos: `#/<sección del tipo>/<id>` (factura y rectificativa → `facturas`). Clientes: `#/clientes/<id>`. Recurrentes: `#/recurrentes/<id>`.
- **Reutiliza** `cobros.pendientes`, `inicio.resumen`, `informes.resumenTrimestral`, `documentos.obtener`, `mail.fallidos`, `config.obtener` y `cobros.resumen`. El SQL nuevo, siempre parametrizado y solo lectura.

| consulta | requiere / admite | Qué responde |
|---|---|---|
| `pendiente_cobro` | admite cliente | Sin cliente: «Te deben X € en N facturas; Y € ya vencido (M facturas).» + las más urgentes. Con cliente: «C te debe X €…» o «C no te debe nada.» + sus facturas pendientes. `ir`: `#/cobros` o `#/facturas?cliente=ID` |
| `vencidas` | admite cliente | Facturas vencidas con días de retraso («vencida hace 12 días»). Vacío: «No tienes facturas vencidas.» |
| `vencen_pronto` | admite periodo (por defecto, hoy + 6 días) | Facturas con pendiente cuyo vencimiento cae en el periodo |
| `facturado` | admite periodo y cliente | Con periodo: total, base, IVA (+RE), retención y nº de facturas, con las rectificativas restando. Sin periodo: mes, trimestre y año, y el año con «+N % / −N % respecto al mismo periodo del año pasado» (de `inicio.resumen`) |
| `cobrado` | admite periodo (por defecto, este mes) y cliente | Suma de cobros por su fecha, nº de cobros y los últimos (fecha, factura, cliente, método) |
| `iva_periodo` | admite periodo (por defecto, trimestre actual) | `resumenTrimestral` del trimestre que contiene `periodo.desde`; si el periodo no era un trimestre exacto, lo dice. Cuota por tipo, RE, total, bases sin IVA si > 0 y retenciones. Termina con «Es el IVA de tus ventas: lo que pagues será esto menos el IVA de tus gastos.» |
| `mejores_clientes` | admite periodo (por defecto, este año) | Top 5 por total facturado |
| `mayores_deudores` | — | Top 5 clientes por pendiente de cobro |
| `documento` | requiere numero **o** documento_id | Tipo, número, cliente, fecha, total, estado. Facturas: cobro (cobrado/pendiente/vencimiento). Presupuestos: aceptación. Albaranes: facturado en X o pendiente. Siempre: último envío. No existe: «No encuentro ningún documento con el número X.» |
| `ultima_factura` | admite cliente | Última factura o rectificativa emitida |
| `siguiente_numero` | — | Por cada serie de facturas: último número de este año, el siguiente y cuántas van |
| `presupuestos_pendientes` | admite cliente | Dos grupos: sin respuesta (emitidos con `estado_presupuesto` nulo) y aceptados sin factura (ninguna factura con `origen_id` = id) |
| `albaranes_sin_facturar` | admite cliente | Emitidos con `factura_id` nulo y su suma. `ir`: `#/albaranes?estado=pendiente` (+ `&cliente=ID`) |
| `borradores` | — | Borradores por tipo, marcando los de recurrentes |
| `recurrentes` | admite cliente | Activas por próxima fecha (nombre, cliente, fecha, si se emite sola). Aparte, las que tienen `ultimo_error` y cuántas hay pausadas |
| `envios_fallidos` | — | `mail.fallidos`, con ruta al documento |
| `ficha_cliente` | requiere cliente | Identificación, dirección, email, teléfono y condiciones especiales |
| `resumen_cliente` | requiere cliente | Facturado este año y en total, pendiente (vencido), nº de documentos por tipo, última factura y los 5 últimos documentos |
| `mas_vendido` | admite periodo (por defecto, este año) | Líneas de facturas emitidas agrupadas por descripción normalizada: suma de base y de cantidad, top 8. `// shortcut:` las descripciones con {mes} de recurrentes salen separadas; agrupar por producto_id si molesta |
| `ultima_copia` | — | Usa `deps.dirBackups`: fecha de la última copia automática, cuántas hay y si hay alguna de pre-restauración |
| `mis_datos` | — | Emisor (nombre, NIF, dirección, email, IBAN) y valores por defecto |
| `resumen_general` | — | `inicio.resumen`: facturado mes, trimestre y año con la comparación, cobrado este mes, pendiente, vencidas e IVA del trimestre |

### 1.3 Cómo se combina con la búsqueda (`src/asistente.js` + `src/ipc.js`)

1. **Extraer** de la pregunta: periodo, número y clientes.
2. **Sustituir antes de buscar**: el tramo del cliente pasa a ser «el cliente» y el número, «la factura». El periodo se deja, porque tiene significado.
3. **Contexto de la pantalla**: el renderer manda también la ruta actual.
   - `#/clientes/<id>`: `cliente_id` por defecto si la pregunta no nombra otro.
   - `#/(facturas|presupuestos|albaranes|proformas)/<id>`: `documento_id` por defecto.
4. **Buscar** como hoy. Si se detectó una entidad, se suma `bonusDatos` a las entradas con `consulta` que admiten o requieren ese slot. Va a calibrar con las dos evaluaciones.
5. Si la primera respuesta tiene `consulta`:
   - **Falta un slot requerido**: devuelve una pregunta, «¿De qué cliente?» con fichas de los 6 clientes con más actividad reciente, o «¿Qué documento? Escribe su número, como F2026-0007». El renderer guarda `pendiente = { id, slot }`.
   - **Cliente ambiguo**: «He encontrado varios clientes. ¿Cuál?» con fichas.
   - **Cliente no encontrado**: la consulta admite cliente, no se reconoció ninguno y quedan en la pregunta palabras que no están en el vocabulario de la base ni son vacías ni de periodo, que serán un posible nombre. Ejecuta la consulta **sin** cliente y añade el aviso «No encuentro ningún cliente llamado «pepe ruiz»; te enseño el total.». Así, aunque la detección falle, la respuesta sigue siendo útil.
   - **Siempre que se use un periodo**, el resultado lo muestra («Periodo: del 01/03/2026 al 31/03/2026»): el usuario tiene que ver cómo se ha interpretado.
6. **Siguiente pregunta tras una pregunta de slot**: el renderer manda `pendiente`. Si el texto nuevo resuelve ese slot (un cliente reconocido o un número), se ejecuta la consulta pendiente. Si no, búsqueda normal.
7. **Entradas de uso con cliente detectado**: si tienen un botón `ir` a `#/facturas/nuevo` (o presupuestos, albaranes…), se le añade `?cliente=ID`. Ejemplo: «cómo hago una factura a Talleres Martín» → botón que abre la factura con el cliente puesto.

**IPC**: `asistente:preguntar(texto, pantalla, opciones)`, con `opciones = { ruta?, id?, cliente_id?, numero?, pendiente? }`.
- Valida todo en el proceso principal: ids enteros que existan, ruta con el patrón esperado, `numero` normalizado.
- El tercer argumento actual, el `id` de las fichas, entra en `opciones.id`.
- Fuera el mecanismo `dato`: lo sustituye `consulta`.

### 1.4 Mejoras del buscador de uso (fase 1)

- **Agregación por vecinos**: en lugar de quedarte con el máximo coseno de cada entrada, toma los k vecinos más cercanos entre **todos** los vectores de preguntas (k de 5 a 10). Cada uno vota por su entrada con un peso según su similitud, por ejemplo `exp((s − smax) / τ)`. Compara con el máximo actual y con «máximo + λ·segundo máximo». Quédate con lo que mejor puntúe en la evaluación.
- **Negativos**: indexa `src/asistente-fuera.js`. Si el vecino más cercano es un negativo, o si gana el voto, no hay respuesta. Inclúyelos en el `hash` del índice.
- **Comparar un modelo mayor** (opcional y con condiciones): `Xenova/multilingual-e5-base`, cuantizado. Adóptalo **solo** si cumple todo esto:
  - top-1 de uso ≥ 4 puntos mejor que la mejor configuración con `small`;
  - carga < 6 s;
  - < 150 ms por pregunta;
  - RSS < 450 MB por encima de `small`.

  Si lo adoptas: actualiza el descargador (commit y SHA fijados) y apunta el tamaño nuevo del instalador. Los PCs de los usuarios no son potentes: ante la duda, quédate con `small`.

## 2. Fases

### Fase 1 — Buscador de uso
1. Reindexa: hay 154 entradas y los negativos. Pasa la evaluación actual y apunta el punto de partida.
2. Implementa y compara las agregaciones y los negativos. Recalibra `PARAMETROS`. Puedes añadir formas de preguntar a `conocimiento.js` (sin copiar ni parafrasear la evaluación) y frases a `asistente-fuera.js`, con la misma regla. No cambies las `respuesta`.
3. Si quieres, la comparación con `e5-base` (decisión 1.4).

**Objetivos** (`asistente-evaluacion.json`, con modelo):
- top-1 ≥ 90 %;
- top-3 ≥ 96 %;
- fuera de tema rechazadas ≥ 13/15;
- válidas rechazadas ≤ 3 %.

Si no se llega tras un calibrado razonable, **para y cuéntalo** con números.

### Fase 2 — Entidades
`src/entidades.js` y `test/entidades.test.js`:
- **Periodos**: todas las filas de la tabla 1.1, más bordes: enero cuando hoy es enero, el 29 de febrero, «el trimestre pasado» en el primer trimestre (salta de año) y «la semana pasada» con cambio de año.
- **Números**: los de la evaluación y uno inválido que no debe detectarse.
- **Clientes**: los 6 de la evaluación. Comprueba exacto, sin acentos, con una errata, ambiguo («lopez»), por NIF y uno sin coincidencia.

**Verificación:** `npm test` en verde.

### Fase 3 — Consultas
`src/consultas.js` y `test/consultas.test.js`. Usa `entorno()` de `test/helpers.js` con datos sembrados:
- 2 clientes;
- facturas emitidas en dos meses, una con cobro parcial, una vencida y una rectificativa;
- un presupuesto sin respuesta y uno aceptado sin facturar;
- un albarán pendiente;
- un borrador;
- una recurrente;
- un envío fallido.

Por cada consulta, al menos un test que compruebe cifras exactas (en céntimos y en la frase), las rutas y el caso vacío.

**Verificación:** `npm test` en verde.

### Fase 4 — Integración y evaluación de datos
1. Decisión 1.3 en `src/asistente.js` (extracción, sustitución, `bonusDatos`, resultado de pregunta o aviso) y en `src/ipc.js` (validación de `opciones`, contexto de ruta, ejecución de la consulta y `?cliente=` en los botones `ir`).
2. **`scripts/evaluar-asistente.js --datos`**:
   - Crea una BD temporal con los 6 clientes del fixture, en ese orden de id, y `hoy` fijado.
   - Pasa cada caso con su `ruta` si la tiene.
   - Comprueba: entrada (top-1 dentro de la lista aceptada), cliente (nombre, `null`, `AMBIGUO` → pregunta, `DESCONOCIDO` → aviso de no encontrado), periodo, número y `documento_id`.
   - Informa por categorías y lista los fallos.
3. Calibra `bonusDatos` y vuelve a pasar **también** la evaluación de uso: no puede bajar de los objetivos de la fase 1.

**Objetivos:**
- entrada correcta ≥ 95 %;
- cada tipo de slot correcto ≥ 95 %;
- **0 casos con un cliente equivocado**: es preferible preguntar o no detectar que responder con los datos de otro cliente.

### Fase 5 — Interfaz
1. **`renderer/asistente.js`**:
   - **Tarjeta de datos**:
     - título;
     - la primera frase destacada y el resto como párrafos;
     - la línea de periodo y los avisos;
     - las filas como enlaces, con `texto` a la izquierda y `detalle` a la derecha, y «y N más» si hay `mas`;
     - los botones `ir`;
     - si la entrada tiene `respuesta` de uso, va debajo en `<details><summary>Cómo se hace en Facto</summary>…`.
   - **Tarjeta de pregunta**: texto y fichas. Al pulsar una ficha, se repite la consulta con `cliente_id` y se responde. Guarda `pendiente` para la siguiente pregunta escrita.
   - Manda `ruta: location.hash` en cada pregunta.
   - **Sugerencias iniciales**: hasta 2 de uso y 2 de datos de la pantalla actual. En Inicio, por ejemplo, «¿Cómo va mi negocio?» y «¿Quién me debe dinero?».
   - Todo con `textContent`. Reutiliza los estilos de tarjetas, fichas y listas que ya tiene el panel; lo nuevo, en «Ajustes Facto» de `style.css` y con los tokens existentes.
2. **`renderer/views/documentos.js`**: hoy el listado solo lee `?cliente=` de la URL. Haz que lea también `estado`, `desde` y `hasta` como valores iniciales de los filtros, porque los «Ver todas» de las consultas los usan. Mapea `estado=pendiente` de albaranes a «Pendiente de facturar», con el mismo valor que ya use el filtro.
3. **`test/asistente.test.js`**: amplía las rutas válidas con `#/<sección>/<id>`, los parámetros `cliente`, `estado`, `desde` y `hasta` en los listados, y `#/facturas/nuevo?cliente=<id>`.

**Verificación**, con `FACTO_OCULTA=1`, un `--user-data-dir` temporal con datos sembrados por la app (no la BD real) y capturas por `--remote-debugging-port`:
- «cuánto me debe lopez» → pregunta con 2 fichas → pulsar una → tarjeta con cifras.
- Responder escribiendo el nombre tras «¿De qué cliente?».
- «cuánto facturé en marzo» → tarjeta con la línea de periodo.
- «está pagada esta factura» dentro de una factura.
- «albaranes sin facturar» → «Ver todos» abre Albaranes filtrado.
- «cómo hago una factura a <cliente>» → el botón abre la factura con el cliente.
- Una pregunta de uso normal sigue igual.
- Capturas en tema claro y oscuro.

### Fase 6 — Cierre
- `npm test` en verde y `graphify update .`.
- `SCREENS.md`: tarjetas de datos y de pregunta.
- `README.md`: una línea sobre `npm run evaluar-asistente -- --datos`.
- **Informe final** (corto):
  - números de las dos evaluaciones, antes y después, con modelo y en modo léxico;
  - qué agregación ganó;
  - si se probó `e5-base` y con qué resultado;
  - parámetros finales;
  - preguntas y negativos añadidos;
  - tamaño del instalador si cambió;
  - desvíos del plan con su motivo.

## 3. Supuestos (corregir si no encajan)
- Las consultas leen la BD en el momento de preguntar: los datos de la tarjeta son una foto de ese instante.
- Solo hay un turno de aclaración («¿qué cliente?»). Preguntas encadenadas como «¿y el mes pasado?» quedan fuera.
- Ninguna consulta escribe en la BD ni envía nada fuera del ordenador.
