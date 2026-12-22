// Copies the web app into dist/, which the Android and Windows apps package.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
for (const path of ['index.html', 'vendor', 'icons']) cpSync(path, `dist/${path}`, { recursive: true });
