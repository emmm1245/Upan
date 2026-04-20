// 这个文件用于将 server 打成供 Electron packaged 版本使用的 Node bundle。
import { build } from 'esbuild'
import path from 'node:path'

const serverRoot = path.resolve(import.meta.dirname, '..')

await build({
  entryPoints: [path.join(serverRoot, 'src', 'server.ts')],
  outfile: path.join(serverRoot, 'bundle', 'server.js'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  sourcemap: false,
  packages: 'bundle',
  external: ['better-sqlite3'],
  logLevel: 'info',
})
