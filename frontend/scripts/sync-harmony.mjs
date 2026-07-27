#!/usr/bin/env node
/**
 * 把前端构建产物同步到鸿蒙工程的 rawfile 目录 —— 相当于 `cap sync` 的鸿蒙版。
 *
 *   npm --prefix frontend run harmony:sync
 *
 * 之后在 DevEco Studio 里打开 harmony/ 直接运行即可（rawfile 里的资源随 HAP 打包）。
 */

import { cp, mkdir, rm, readdir, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const frontendRoot = path.resolve(here, '..')
const dist = path.join(frontendRoot, 'dist')
const rawfile = path.resolve(frontendRoot, '..', 'harmony', 'entry', 'src', 'main', 'resources', 'rawfile')

async function dirSize(dir) {
  let total = 0
  let files = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const nested = await dirSize(full)
      total += nested.total
      files += nested.files
    } else {
      total += (await stat(full)).size
      files += 1
    }
  }
  return { total, files }
}

async function main() {
  if (!existsSync(dist)) {
    console.error('✗ 找不到 frontend/dist，请先执行 npm --prefix frontend run build')
    process.exit(1)
  }
  if (!existsSync(path.resolve(frontendRoot, '..', 'harmony'))) {
    console.error('✗ 找不到 harmony/ 工程目录')
    process.exit(1)
  }

  await rm(rawfile, { recursive: true, force: true })
  await mkdir(rawfile, { recursive: true })
  await cp(dist, rawfile, { recursive: true })
  // 目录被 .gitignore 忽略，留个占位文件保证结构存在
  await writeFile(path.join(rawfile, '.gitkeep'), '')

  const { total, files } = await dirSize(rawfile)
  console.log(`✓ 已同步 ${files} 个文件（${(total / 1024).toFixed(1)} KB）到 harmony/entry/src/main/resources/rawfile`)
  console.log('  下一步：用 DevEco Studio 打开 harmony/，选择设备后运行')
}

main().catch((err) => {
  console.error('✗ 同步失败:', err)
  process.exit(1)
})
