// Descarga los modelos a modelos/ (se empaquetan con la app; en uso nunca se conecta a internet).
// Revisión y SHA-256 fijados: si algo no cuadra, falla.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const hf = (repo, commit) => (archivo) => `https://huggingface.co/${repo}/resolve/${commit}/${archivo}`;
const MODELOS = [
  { // Embeddings del asistente
    destino: 'multilingual-e5-small',
    url: hf('Xenova/multilingual-e5-small', '761b726dd34fb83930e26aab4e9ac3899aa1fa78'),
    archivos: {
      'config.json': 'cb99455288675345e1a4f411438d5d0adbba5fbd3a67ea4fb03c015433b996c1',
      'tokenizer.json': '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39',
      'tokenizer_config.json': 'a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b',
      'special_tokens_map.json': 'd05497f1da52c5e09554c0cd874037a083e1dc1b9cfd48034d1c717f1afc07a7',
      'onnx/model_quantized.onnx': 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193',
    },
  },
  { // Manuscrito del OCR de albaranes (MIT, ~64 MB)
    destino: 'trocr-small-handwritten',
    url: hf('Xenova/trocr-small-handwritten', '02bea33ca09a70e2e2d91140a7e6e1a729606a5b'),
    archivos: {
      'config.json': 'ab388d889bdead2a554fc77ae4899caabdb279318e660b457afd29394e8ee43d',
      'preprocessor_config.json': '70da3434c33eedb3b56caf4067851741dfeed02f67576dcc3c6407c2533bfaf0',
      'generation_config.json': 'cce308da91e0d656e07404c70d4b9c9f5839d426f679eff6fda6dcc0e727e3b6',
      'tokenizer.json': '68bcb5468c854362a615f3d2ff6a5e4091a85f4c8198993ed9a30afe0b143737',
      'tokenizer_config.json': 'ce50304582ca15b925982e96dfe56548ddbaba89b584e73176d6bb3a5a0b4713',
      'special_tokens_map.json': 'd5469a60db23249c7f8945013d78df30b44b6bf686c6bb4740f4223f77b1b535',
      'onnx/encoder_model_quantized.onnx': '2f29edbd925f8a49c9c7d1349895f960cf09d2efdc76fe23f957048d476e0d03',
      'onnx/decoder_model_merged_quantized.onnx': '51076aa396ab5939c4668db9de901ad51765094b4c05c4c8c1f8ae2012ba1e08',
    },
  },
  { // Texto impreso (Tesseract, Apache-2.0, ~2 MB) para localizar las filas del albarán
    destino: 'tessdata',
    url: (archivo) => `https://github.com/tesseract-ocr/tessdata_fast/raw/87416418657359cb625c412a48b6e1d6d41c29bd/${archivo}`,
    archivos: { 'spa.traineddata': '6f2e04d02774a18f01bed44b1111f2cd7f3ba7ac9dc4373cd3f898a40ea6b464' },
  },
];

const sha256 = (datos) => crypto.createHash('sha256').update(datos).digest('hex');

async function main() {
  for (const { destino, url, archivos } of MODELOS) {
    for (const [archivo, hash] of Object.entries(archivos)) {
      const ruta = path.join(__dirname, '..', 'modelos', destino, archivo);
      if (fs.existsSync(ruta) && sha256(fs.readFileSync(ruta)) === hash) continue;
      console.log(`Descargando ${destino}/${archivo}…`);
      const r = await fetch(url(archivo));
      if (!r.ok) throw new Error(`${archivo}: HTTP ${r.status}`);
      const datos = Buffer.from(await r.arrayBuffer());
      if (sha256(datos) !== hash) throw new Error(`${archivo}: el SHA-256 no coincide, no se guarda.`);
      fs.mkdirSync(path.dirname(ruta), { recursive: true });
      fs.writeFileSync(ruta, datos);
    }
  }
  console.log('Modelos listos en modelos/.');
}

main().catch((e) => { console.error(e.message); process.exit(1); });
