import { build } from 'esbuild'
import { cpSync, mkdirSync } from 'node:fs'

const node = { bundle: true, platform: 'node', target: 'node22', sourcemap: true, logLevel: 'warning' }

if (process.argv.includes('--tests')) {
  await build({ ...node, format: 'cjs', entryPoints: ['tests/core.test.ts'], outdir: 'dist-tests' })
} else {
  mkdirSync('dist/renderer', { recursive: true })
  await build({
    ...node, format: 'cjs', entryPoints: ['src/main/main.ts', 'src/main/preload.ts'],
    outdir: 'dist', external: ['electron', 'music-metadata', 'electron-updater']
  })
  await build({
    bundle: true, entryPoints: ['src/renderer/index.tsx'], outfile: 'dist/renderer/app.js',
    jsx: 'automatic', target: 'chrome140', minify: true, logLevel: 'warning',
    define: { 'process.env.NODE_ENV': '"production"' }
  })
  cpSync('src/renderer/index.html', 'dist/renderer/index.html')
  cpSync('src/renderer/styles.css', 'dist/renderer/styles.css')
}
