// Preserve the existing localhost startup command while FastAPI serves all routes.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const python = path.join(__dirname, '.venv', 'Scripts', 'python.exe');
const result = spawnSync(python, ['-m', 'uvicorn', 'app:app', '--host', '127.0.0.1',
  '--port', process.env.PORT || '4181'], { cwd: __dirname, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
