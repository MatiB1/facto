// Electron no admite `--test <dir>`: carga todos los *.test.js en un solo proceso.
const fs = require('node:fs');
const path = require('node:path');
for (const f of fs.readdirSync(__dirname)) {
  if (f.endsWith('.test.js')) require(path.join(__dirname, f));
}
