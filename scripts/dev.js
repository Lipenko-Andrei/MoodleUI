import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendDirectory = path.join(rootDirectory, 'frontend');
const viteEntry = path.join(frontendDirectory, 'node_modules', 'vite', 'bin', 'vite.js');

const processes = [
  {
    name: 'API',
    cwd: rootDirectory,
    args: ['--watch', '--env-file-if-exists=.env', 'server.js'],
  },
  {
    name: 'WEB',
    cwd: frontendDirectory,
    args: [viteEntry, '--host', '127.0.0.1', '--port', '5173'],
  },
];

const children = [];
let shuttingDown = false;

function stopAll(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }

  process.exitCode = exitCode;
}

for (const processConfig of processes) {
  const child = spawn(process.execPath, processConfig.args, {
    cwd: processConfig.cwd,
    env: process.env,
    stdio: 'inherit',
  });

  children.push(child);

  child.on('error', (error) => {
    console.error('[' + processConfig.name + '] ' + error.message);
    stopAll(1);
  });

  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      console.log('[' + processConfig.name + '] stopped (' + (signal || code) + ')');
      stopAll(code || 1);
    }
  });
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

console.log('MoodleUI local development started.');
console.log('Frontend: http://127.0.0.1:5173');
console.log('Backend:  http://127.0.0.1:3000');
console.log('Press Ctrl+C to stop both processes.');
