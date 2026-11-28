// Uso: npm run publicar [-- patch|minor|major]   (por defecto patch)
// Requiere el árbol git limpio y `gh` autenticado (gh auth login).
const { execSync } = require('node:child_process');

const tipo = process.argv[2] || 'patch';
if (!['patch', 'minor', 'major'].includes(tipo)) {
  console.error('Tipo de versión no válido. Usa patch, minor o major.');
  process.exit(1);
}

const run = (cmd) => execSync(cmd, { stdio: 'inherit' });
const salida = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();

if (salida('git status --porcelain')) {
  console.error('Hay cambios sin commitear. Haz commit antes de publicar.');
  process.exit(1);
}

// shortcut: si falla la compilación, la versión ya está subida y etiquetada; se arregla y se vuelve a ejecutar (saltará otro número).
run(`npm version ${tipo} -m "release %s"`);
const version = require('../package.json').version;
run('npx electron-builder --publish never');
run('git push --follow-tags');
const f = `dist/Facto-Setup-${version}.exe`;
run(`gh release create v${version} "${f}" "${f}.blockmap" dist/latest.yml --title ${version} --generate-notes`);
console.log(`\nPublicada la versión ${version}.`);
