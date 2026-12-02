const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
const frontendDir = path.join(rootDir, 'frontend');
const distDir = path.join(frontendDir, 'dist');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const basePath = process.env.VITE_BASE_PATH || '/Toll-Plaza-Management-System/';

execSync(`${npmCmd} --prefix frontend run build`, {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_STATIC_DEMO: 'true',
    VITE_BASE_PATH: basePath,
  },
});

// Add SPA 404 fallback and .nojekyll for clean GitHub Pages hosting
const indexHtml = path.join(distDir, 'index.html');
if (fs.existsSync(indexHtml)) {
  fs.copyFileSync(indexHtml, path.join(distDir, '404.html'));
  fs.writeFileSync(path.join(distDir, '.nojekyll'), '');
}
