const { spawn } = require('child_process');
const path = require('path');

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const rootDir = path.resolve(__dirname, '..');

function launch(name, args) {
  const child = spawn(npmCmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env,
  });
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  return child;
}

console.log('Starting Toll Plaza Management System (Web App Dev Mode)...');
console.log('Backend API & WebSocket: http://127.0.0.1:5000');
console.log('Frontend Dev Server:     http://localhost:5173');

const backend = launch('backend', ['--prefix', 'backend', 'run', 'dev']);
const frontend = launch('frontend', ['--prefix', 'frontend', 'run', 'dev']);

function shutdown() {
  try {
    backend.kill();
  } catch {}
  try {
    frontend.kill();
  } catch {}
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
