import { build } from 'esbuild'
import { cpSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

mkdirSync('www', { recursive: true })
await build({
  bundle: true, entryPoints: ['src/app.tsx'], outfile: 'www/app.js',
  jsx: 'automatic', target: 'safari15', minify: true, logLevel: 'warning',
  // The shared player code lives outside this folder, so tell esbuild where packages are.
  nodePaths: [resolve('node_modules')],
  define: { 'process.env.NODE_ENV': '"production"' }
})
cpSync('src/index.html', 'www/index.html')
cpSync('src/mobile.css', 'www/mobile.css')
cpSync('src/public', 'www', { recursive: true })
