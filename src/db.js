const Database = require('better-sqlite3');
const antiguos = require('./datos-antiguos');

const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const sqlJson = (v) => `'${JSON.stringify(v).replace(/'/g, "''")}'`;

// Triggers que impiden borrar; documentos.borrar(forzar) los quita y los recrea con este mismo SQL.
const TRIGGERS = {
  documentos_emitidos_no_delete: `CREATE TRIGGER documentos_emitidos_no_delete BEFORE DELETE ON documentos
  WHEN OLD.estado = 'emitida' AND OLD.tipo IN ('factura','rectificativa')
  BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se puede borrar.'); END;`,
  lineas_emitidas_no_delete: `CREATE TRIGGER lineas_emitidas_no_delete BEFORE DELETE ON lineas
  WHEN EXISTS (SELECT 1 FROM documentos d WHERE d.id = OLD.documento_id AND d.estado = 'emitida' AND d.tipo IN ('factura','rectificativa'))
  BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se puede modificar.'); END;`,
  registros_no_delete: `CREATE TRIGGER registros_no_delete BEFORE DELETE ON registros_facturacion
  BEGIN SELECT RAISE(ABORT, 'Los registros de facturación son inalterables.'); END;`,
};

// Cada migración es un script SQL; el índice + 1 es la versión (PRAGMA user_version).
// Nunca se edita una migración ya publicada: se añade otra al final.
const MIGRACIONES = [
  `CREATE TABLE config (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);`,
  `CREATE TABLE series (
    id INTEGER PRIMARY KEY,
    tipo TEXT NOT NULL CHECK (tipo IN ('factura','rectificativa','presupuesto','proforma')),
    prefijo TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL
  );
  INSERT INTO series (tipo, prefijo, nombre) VALUES
    ('factura','F','Facturas'), ('rectificativa','R','Rectificativas'),
    ('presupuesto','P','Presupuestos'), ('proforma','PF','Proformas');`,
  `CREATE TABLE clientes (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    tipo_id TEXT NOT NULL DEFAULT 'NIF' CHECK (tipo_id IN ('NIF','NIF-IVA','PASAPORTE','OTRO')),
    nif TEXT NOT NULL DEFAULT '',
    direccion TEXT NOT NULL DEFAULT '',
    cp TEXT NOT NULL DEFAULT '',
    poblacion TEXT NOT NULL DEFAULT '',
    provincia TEXT NOT NULL DEFAULT '',
    pais TEXT NOT NULL DEFAULT 'ES',
    email TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT '',
    recargo_equivalencia INTEGER NOT NULL DEFAULT 0 CHECK (recargo_equivalencia IN (0,1)),
    irpf_pct INTEGER,
    dias_vencimiento INTEGER,
    notas TEXT NOT NULL DEFAULT ''
  );
  CREATE UNIQUE INDEX clientes_identificacion ON clientes (pais, nif) WHERE nif <> '';
  CREATE TABLE productos (
    id INTEGER PRIMARY KEY,
    descripcion TEXT NOT NULL,
    precio INTEGER NOT NULL,
    tipo_iva INTEGER NOT NULL DEFAULT 21 CHECK (tipo_iva IN (21,10,4))
  );`,
  `CREATE TABLE contadores (
    serie_id INTEGER NOT NULL REFERENCES series(id),
    anio INTEGER NOT NULL,
    ultimo INTEGER NOT NULL,
    PRIMARY KEY (serie_id, anio)
  );
  CREATE TABLE documentos (
    id INTEGER PRIMARY KEY,
    tipo TEXT NOT NULL CHECK (tipo IN ('factura','rectificativa','presupuesto','proforma')),
    serie_id INTEGER NOT NULL REFERENCES series(id),
    numero TEXT,
    estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','emitida')),
    estado_presupuesto TEXT CHECK (estado_presupuesto IN ('aceptado','rechazado')),
    fecha_emision TEXT NOT NULL,
    fecha_operacion TEXT,
    fecha_vencimiento TEXT,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
    cliente_snapshot TEXT,
    emisor_snapshot TEXT,
    regimen TEXT NOT NULL DEFAULT 'general',
    apartado_exencion INTEGER,
    irpf_pct REAL NOT NULL DEFAULT 0,
    forma_pago TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT '',
    base INTEGER NOT NULL DEFAULT 0,
    cuota_iva INTEGER NOT NULL DEFAULT 0,
    cuota_re INTEGER NOT NULL DEFAULT 0,
    retencion INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    desglose TEXT,
    rectifica_id INTEGER REFERENCES documentos(id),
    tipo_rectificativa TEXT CHECK (tipo_rectificativa IN ('R1','R2','R3','R4')),
    motivo TEXT,
    origen_id INTEGER REFERENCES documentos(id),
    recurrente_id INTEGER
  );
  CREATE UNIQUE INDEX documentos_numero ON documentos (numero) WHERE numero IS NOT NULL;
  CREATE INDEX documentos_cliente ON documentos (cliente_id);
  CREATE TABLE lineas (
    id INTEGER PRIMARY KEY,
    documento_id INTEGER NOT NULL REFERENCES documentos(id) ON DELETE CASCADE,
    orden INTEGER NOT NULL,
    producto_id INTEGER,
    descripcion TEXT NOT NULL,
    cantidad REAL NOT NULL,
    precio_unitario INTEGER NOT NULL,
    descuento_pct REAL NOT NULL DEFAULT 0,
    tipo_iva INTEGER NOT NULL,
    base INTEGER NOT NULL
  );
  -- Inmutabilidad: una factura (o rectificativa) emitida no se toca. El estado de cobro vive en otra tabla.
  CREATE TRIGGER documentos_emitidos_no_update BEFORE UPDATE ON documentos
  WHEN OLD.estado = 'emitida' AND OLD.tipo IN ('factura','rectificativa')
  BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se puede modificar.'); END;
  ${TRIGGERS.documentos_emitidos_no_delete}
  CREATE TRIGGER lineas_emitidas_no_insert BEFORE INSERT ON lineas
  WHEN EXISTS (SELECT 1 FROM documentos d WHERE d.id = NEW.documento_id AND d.estado = 'emitida' AND d.tipo IN ('factura','rectificativa'))
  BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se puede modificar.'); END;
  CREATE TRIGGER lineas_emitidas_no_update BEFORE UPDATE ON lineas
  WHEN EXISTS (SELECT 1 FROM documentos d WHERE d.id = OLD.documento_id AND d.estado = 'emitida' AND d.tipo IN ('factura','rectificativa'))
  BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se puede modificar.'); END;
  ${TRIGGERS.lineas_emitidas_no_delete}`,
  `CREATE TABLE registros_facturacion (
    id INTEGER PRIMARY KEY,
    documento_id INTEGER NOT NULL REFERENCES documentos(id),
    tipo_registro TEXT NOT NULL CHECK (tipo_registro IN ('alta')),
    id_emisor TEXT NOT NULL,
    num_serie TEXT NOT NULL,
    fecha_expedicion TEXT NOT NULL,
    tipo_factura TEXT NOT NULL,
    cuota_total TEXT NOT NULL,
    importe_total TEXT NOT NULL,
    huella_anterior TEXT NOT NULL,
    huella TEXT NOT NULL UNIQUE,
    fecha_hora_huso TEXT NOT NULL,
    payload TEXT NOT NULL,
    estado_envio TEXT NOT NULL DEFAULT 'pendiente'
  );
  CREATE UNIQUE INDEX registros_documento ON registros_facturacion (documento_id);
  -- Solo inserciones. Lo único que podrá cambiar (fase 2, envío a la AEAT) es estado_envio.
  CREATE TRIGGER registros_no_update BEFORE UPDATE ON registros_facturacion
  WHEN NEW.id IS NOT OLD.id OR NEW.documento_id IS NOT OLD.documento_id OR NEW.tipo_registro IS NOT OLD.tipo_registro
    OR NEW.id_emisor IS NOT OLD.id_emisor OR NEW.num_serie IS NOT OLD.num_serie OR NEW.fecha_expedicion IS NOT OLD.fecha_expedicion
    OR NEW.tipo_factura IS NOT OLD.tipo_factura OR NEW.cuota_total IS NOT OLD.cuota_total OR NEW.importe_total IS NOT OLD.importe_total
    OR NEW.huella_anterior IS NOT OLD.huella_anterior OR NEW.huella IS NOT OLD.huella OR NEW.fecha_hora_huso IS NOT OLD.fecha_hora_huso
    OR NEW.payload IS NOT OLD.payload
  BEGIN SELECT RAISE(ABORT, 'Los registros de facturación son inalterables.'); END;
  ${TRIGGERS.registros_no_delete}`,
  `CREATE TABLE cobros (
    id INTEGER PRIMARY KEY,
    documento_id INTEGER NOT NULL REFERENCES documentos(id),
    fecha TEXT NOT NULL,
    importe INTEGER NOT NULL CHECK (importe > 0),
    metodo TEXT NOT NULL CHECK (metodo IN ('transferencia','efectivo','tarjeta','bizum','domiciliacion')),
    notas TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX cobros_documento ON cobros (documento_id);`,
  `CREATE TABLE envios (
    id INTEGER PRIMARY KEY,
    documento_id INTEGER NOT NULL REFERENCES documentos(id),
    fecha TEXT NOT NULL,
    destinatario TEXT NOT NULL,
    asunto TEXT NOT NULL,
    cuerpo TEXT NOT NULL,
    estado TEXT NOT NULL CHECK (estado IN ('ok','error')),
    error TEXT
  );
  CREATE INDEX envios_documento ON envios (documento_id);`,
  `CREATE TABLE recurrentes (
    id INTEGER PRIMARY KEY,
    nombre TEXT NOT NULL,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
    serie_id INTEGER NOT NULL REFERENCES series(id),
    plantilla TEXT NOT NULL,
    periodicidad TEXT NOT NULL CHECK (periodicidad IN ('mensual','trimestral','semestral','anual')),
    dia_del_mes INTEGER NOT NULL CHECK (dia_del_mes BETWEEN 1 AND 31),
    fecha_inicio TEXT NOT NULL,
    fecha_fin TEXT,
    proxima_fecha TEXT NOT NULL,
    modo TEXT NOT NULL CHECK (modo IN ('borrador','emitir')),
    enviar_email INTEGER NOT NULL DEFAULT 0 CHECK (enviar_email IN (0,1)),
    activa INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0,1)),
    ultimo_error TEXT
  );`,
  // 9: tipo 'albaran' + documentos.factura_id. SQLite no altera un CHECK: se reconstruyen series y documentos.
  `CREATE TABLE series_nueva (
    id INTEGER PRIMARY KEY,
    tipo TEXT NOT NULL CHECK (tipo IN ('factura','rectificativa','presupuesto','proforma','albaran')),
    prefijo TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL
  );
  INSERT INTO series_nueva (id, tipo, prefijo, nombre) SELECT id, tipo, prefijo, nombre FROM series;
  DROP TABLE series;
  ALTER TABLE series_nueva RENAME TO series;
  INSERT INTO series (tipo, prefijo, nombre) VALUES ('albaran','A','Albaranes');
  CREATE TABLE documentos_nueva (
    id INTEGER PRIMARY KEY,
    tipo TEXT NOT NULL CHECK (tipo IN ('factura','rectificativa','presupuesto','proforma','albaran')),
    serie_id INTEGER NOT NULL REFERENCES series(id),
    numero TEXT,
    estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','emitida')),
    estado_presupuesto TEXT CHECK (estado_presupuesto IN ('aceptado','rechazado')),
    fecha_emision TEXT NOT NULL,
    fecha_operacion TEXT,
    fecha_vencimiento TEXT,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
    cliente_snapshot TEXT,
    emisor_snapshot TEXT,
    regimen TEXT NOT NULL DEFAULT 'general',
    apartado_exencion INTEGER,
    irpf_pct REAL NOT NULL DEFAULT 0,
    forma_pago TEXT NOT NULL DEFAULT '',
    notas TEXT NOT NULL DEFAULT '',
    base INTEGER NOT NULL DEFAULT 0,
    cuota_iva INTEGER NOT NULL DEFAULT 0,
    cuota_re INTEGER NOT NULL DEFAULT 0,
    retencion INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    desglose TEXT,
    rectifica_id INTEGER REFERENCES documentos(id),
    tipo_rectificativa TEXT CHECK (tipo_rectificativa IN ('R1','R2','R3','R4')),
    motivo TEXT,
    origen_id INTEGER REFERENCES documentos(id),
    recurrente_id INTEGER,
    factura_id INTEGER REFERENCES documentos(id) ON DELETE SET NULL
  );
  INSERT INTO documentos_nueva (id, tipo, serie_id, numero, estado, estado_presupuesto, fecha_emision, fecha_operacion, fecha_vencimiento,
    cliente_id, cliente_snapshot, emisor_snapshot, regimen, apartado_exencion, irpf_pct, forma_pago, notas, base, cuota_iva, cuota_re,
    retencion, total, desglose, rectifica_id, tipo_rectificativa, motivo, origen_id, recurrente_id)
  SELECT id, tipo, serie_id, numero, estado, estado_presupuesto, fecha_emision, fecha_operacion, fecha_vencimiento,
    cliente_id, cliente_snapshot, emisor_snapshot, regimen, apartado_exencion, irpf_pct, forma_pago, notas, base, cuota_iva, cuota_re,
    retencion, total, desglose, rectifica_id, tipo_rectificativa, motivo, origen_id, recurrente_id FROM documentos;
  -- Los triggers de lineas citan documentos: sin quitarlos, el RENAME falla.
  DROP TRIGGER lineas_emitidas_no_insert;
  DROP TRIGGER lineas_emitidas_no_update;
  DROP TRIGGER lineas_emitidas_no_delete;
  DROP TABLE documentos;
  ALTER TABLE documentos_nueva RENAME TO documentos;
  CREATE UNIQUE INDEX documentos_numero ON documentos (numero) WHERE numero IS NOT NULL;
  CREATE INDEX documentos_cliente ON documentos (cliente_id);
  CREATE TRIGGER documentos_emitidos_no_update BEFORE UPDATE ON documentos
  WHEN OLD.estado = 'emitida' AND OLD.tipo IN ('factura','rectificativa')
  BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se puede modificar.'); END;
  ${TRIGGERS.documentos_emitidos_no_delete}
  CREATE TRIGGER lineas_emitidas_no_insert BEFORE INSERT ON lineas
  WHEN EXISTS (SELECT 1 FROM documentos d WHERE d.id = NEW.documento_id AND d.estado = 'emitida' AND d.tipo IN ('factura','rectificativa'))
  BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se puede modificar.'); END;
  CREATE TRIGGER lineas_emitidas_no_update BEFORE UPDATE ON lineas
  WHEN EXISTS (SELECT 1 FROM documentos d WHERE d.id = OLD.documento_id AND d.estado = 'emitida' AND d.tipo IN ('factura','rectificativa'))
  BEGIN SELECT RAISE(ABORT, 'Una factura emitida no se puede modificar.'); END;
  ${TRIGGERS.lineas_emitidas_no_delete}`,
  // 10: dirección de entrega, descuento por pronto pago y formato de numeración configurable.
  `ALTER TABLE documentos ADD COLUMN direccion_entrega TEXT NOT NULL DEFAULT '';
  ALTER TABLE documentos ADD COLUMN descuento_pp_pct REAL NOT NULL DEFAULT 0;
  ALTER TABLE series ADD COLUMN formato TEXT NOT NULL DEFAULT '{PREFIJO}{AAAA}-{N:4}';`,
  // 11: unidad de medida y envase de los productos.
  `ALTER TABLE productos ADD COLUMN unidad TEXT NOT NULL DEFAULT 'ud.';
  ALTER TABLE productos ADD COLUMN envase TEXT NOT NULL DEFAULT '';`,
  // 12: datos de la lista de precios del proveedor (coste en céntimos y margen; NULL = desconocido).
  `ALTER TABLE productos ADD COLUMN codigo TEXT NOT NULL DEFAULT '';
  ALTER TABLE productos ADD COLUMN proveedor TEXT NOT NULL DEFAULT '';
  ALTER TABLE productos ADD COLUMN familia TEXT NOT NULL DEFAULT '';
  ALTER TABLE productos ADD COLUMN coste INTEGER;
  ALTER TABLE productos ADD COLUMN margen_pct REAL;`,
  // 13: locales de un cliente (comodidad: rellenan la dirección de entrega; la factura sigue con los datos fiscales del cliente).
  `CREATE TABLE locales (
    id INTEGER PRIMARY KEY,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    nombre TEXT NOT NULL,
    direccion TEXT NOT NULL DEFAULT '',
    cp TEXT NOT NULL DEFAULT '',
    poblacion TEXT NOT NULL DEFAULT '',
    provincia TEXT NOT NULL DEFAULT '',
    telefono TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX locales_cliente ON locales (cliente_id);`,
  // 14: albarán del que viene cada línea de una factura, para agruparlas en el PDF con su número y fecha.
  `ALTER TABLE lineas ADD COLUMN albaran_id INTEGER REFERENCES documentos(id) ON DELETE SET NULL;`,
  // 15: índices (sin ellos, listados e Inicio tardan segundos con miles de facturas). Además, el diseño, el aviso y la rejilla de
  // albarán dejan de venir de serie: a quien ya tenía Facto configurado y los usaba sin haberlos guardado, se le guardan.
  `CREATE INDEX documentos_rectifica ON documentos (rectifica_id);
  CREATE INDEX documentos_factura ON documentos (factura_id);
  CREATE INDEX lineas_documento ON lineas (documento_id);
  UPDATE config SET valor = json_set(valor, '$.aviso', '${antiguos.AVISO}') WHERE clave = 'diseno_pdf' AND json_type(valor, '$.aviso') IS NULL;
  INSERT INTO config (clave, valor) SELECT 'diseno_pdf', ${sqlJson(antiguos.DISENO)} WHERE EXISTS (SELECT 1 FROM config WHERE clave = 'emisor') AND NOT EXISTS (SELECT 1 FROM config WHERE clave = 'diseno_pdf');
  INSERT INTO config (clave, valor) SELECT 'plantilla_albaran', ${sqlJson(antiguos.PLANTILLA_ALBARAN)} WHERE EXISTS (SELECT 1 FROM config WHERE clave = 'emisor') AND NOT EXISTS (SELECT 1 FROM config WHERE clave = 'plantilla_albaran');`,
  // 16: precio propio de cada cliente (céntimos, sin IVA); sin fila, vale el del producto. clave_lista: cómo viene en su lista, para reconocerlo al reimportar.
  `CREATE TABLE precios_cliente (
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
    producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    precio INTEGER NOT NULL,
    clave_lista TEXT NOT NULL,
    PRIMARY KEY (cliente_id, producto_id)
  );
  CREATE INDEX precios_cliente_producto ON precios_cliente (producto_id);`,
  // 17: cliente dueño de los productos que crea la importación de su lista (NULL = producto general). Solo valen para él.
  `ALTER TABLE productos ADD COLUMN cliente_id INTEGER REFERENCES clientes(id) ON DELETE CASCADE;
  CREATE INDEX productos_cliente ON productos (cliente_id);`,
];

function abrir(ruta = ':memory:') {
  const db = new Database(ruta);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.function('sin_tildes', { deterministic: true }, sinTildes); // búsquedas sin distinguir tildes ni mayúsculas
  migrar(db);
  return db;
}

function migrar(db) {
  const actual = db.pragma('user_version', { simple: true });
  if (actual > MIGRACIONES.length) {
    throw new Error(`La base de datos (v${actual}) es más nueva que esta versión de la app (v${MIGRACIONES.length}).`);
  }
  // Con las FK activas, DROP TABLE documentos borraría en cascada las líneas; PRAGMA foreign_keys no actúa dentro de una transacción.
  db.pragma('foreign_keys = OFF');
  try {
    for (let v = actual; v < MIGRACIONES.length; v++) {
      db.transaction(() => {
        db.exec(MIGRACIONES[v]);
        if (db.pragma('foreign_key_check').length) throw new Error(`La migración ${v + 1} dejó referencias rotas.`);
        db.pragma(`user_version = ${v + 1}`);
      })();
    }
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

module.exports = { abrir, migrar, sinTildes, MIGRACIONES, TRIGGERS };
