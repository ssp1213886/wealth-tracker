// 用 esbuild 统一打包前端产物：
//   1) src/app/index.js       → public/assets/app.js   (IIFE, 纯原生零重型 UI 框架依赖)
//   2) src/styles/index.css   → public/assets/main.css (单层定制金融视觉样式，接受 css-guard 审计)
import { build } from 'esbuild';

const jsOut = 'public/assets/app.js';
const cssOut = 'public/assets/main.css';

const [jsRes, cssRes] = await Promise.all([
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

const kb = (res) => Math.round(Object.values(res.metafile.outputs)[0].bytes / 1024) + 'KB';
console.log('bundle ok → ' + jsOut + ' (' + kb(jsRes) + ') · ' + cssOut + ' (' + kb(cssRes) + ')');
