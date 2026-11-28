// Descarga el modelo de embeddings a modelos/ (se empaqueta con la app; en uso nunca se conecta a internet).
// Revisión y SHA-256 fijados: si algo no cuadra, falla.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const REPO = 'Xenova/multilingual-e5-small';
const COMMIT = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
const ARCHIVOS = {
  'config.json': 'cb99455288675345e1a4f411438d5d0adbba5fbd3a67ea4fb03c015433b996c1',
  'tokenizer.json': '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39',
  'tokenizer_config.json': 'a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b',
  'special_tokens_map.json': 'd05497f1da52c5e09554c0cd874037a083e1dc1b9cfd48034d1c717f1afc07a7',
  'onnx/model_quantized.onnx': 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193',
};
const DESTINO = path.join(__dirname, '..', 'modelos', 'multilingual-e5-small');

const sha256 = (datos) => crypto.createHash('sha256').update(datos).digest('hex');

async function main() {
  for (const [archivo, hash] of Object.entries(ARCHIVOS)) {
    const ruta = path.join(DESTINO, archivo);
    if (fs.existsSync(ruta) && sha256(fs.readFileSync(ruta)) === hash) continue;
    console.log(`Descargando ${archivo}…`);
    const r = await fetch(`https://huggingface.co/${REPO}/resolve/${COMMIT}/${archivo}`);
    if (!r.ok) throw new Error(`${archivo}: HTTP ${r.status}`);
    const datos = Buffer.from(await r.arrayBuffer());
    if (sha256(datos) !== hash) throw new Error(`${archivo}: el SHA-256 no coincide, no se guarda.`);
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.writeFileSync(ruta, datos);
  }
  console.log('Modelo listo en modelos/.');
}

main().catch((e) => { console.error(e.message); process.exit(1); });
