const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const distIndex = path.join(rootDir, 'frontend', 'dist', 'index.html');

if (!fs.existsSync(distIndex)) {
  console.error('frontend/dist not found. Run "npm run build" first.');
  process.exit(1);
}

process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.SERVE_STATIC = 'true';

const { startServer } = require(path.join(rootDir, 'backend', 'src', 'server.js'));

startServer({ serveStatic: true })
  .then(({ port, host }) => {
    console.log(`Toll Plaza Web App running at http://${host}:${port}`);
  })
  .catch((err) => {
    console.error('Failed to start production web server:', err);
    process.exit(1);
  });
