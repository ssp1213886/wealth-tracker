// 用 esbuild 统一打包前端产物：
//   1) src/app/index.js          → public/assets/app.js   (IIFE, 含按需引入的 Framework7 9.4.0)
//   2) src/styles/f7-entry.css   → public/assets/f7.css   (Framework7 iOS 26 模块化基础样式，剔除未用的 data: 字体以符合严格 CSP)
//   3) src/styles/index.css      → public/assets/main.css (单层定制金融视觉样式，接受 css-guard 审计)
import fs from 'node:fs';
import { build } from 'esbuild';

const jsOut = 'public/assets/app.js';
const f7Out = 'public/assets/f7.css';
const cssOut = 'public/assets/main.css';

const [jsRes, , cssRes] = await Promise.all([
  build({
    entryPoints: ['src/app/index.js'],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2019'],
    charset: 'utf8',
    legalComments: 'none',
    outfile: jsOut,
    metafile: true,
    logLevel: 'warning',
  }),
  build({
    entryPoints: ['src/styles/f7-entry.css'],
    bundle: true,
    minify: true,
    charset: 'utf8',
    legalComments: 'none',
    outfile: f7Out,
    metafile: true,
    logLevel: 'warning',
  }),
  build({
    entryPoints: ['src/styles/index.css'],
    bundle: true,
    minify: true,
    charset: 'utf8',
    legalComments: 'none',
    outfile: cssOut,
    metafile: true,
    logLevel: 'warning',
  }),
]);

// Strip unused inline base64 icon fonts from Framework7 CSS so strict CSP (font-src 'self') logs zero errors
const rawF7 = fs.readFileSync(f7Out, 'utf8');
const cleanF7 = rawF7.replace(/@font-face\{[^}]*data:application\/font-woff[^}]*\}/g, '');
fs.writeFileSync(f7Out, cleanF7, 'utf8');

const kb = (res) => Math.round(Object.values(res.metafile.outputs)[0].bytes / 1024) + 'KB';
const f7Kb = Math.round(Buffer.byteLength(cleanF7, 'utf8') / 1024) + 'KB';
console.log('bundle ok → ' + jsOut + ' (' + kb(jsRes) + ') · ' + f7Out + ' (' + f7Kb + ') · ' + cssOut + ' (' + kb(cssRes) + ')');
