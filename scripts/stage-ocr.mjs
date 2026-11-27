import { copyFile, mkdir } from 'node:fs/promises'

const target = new URL('../public/ocr/', import.meta.url)
await mkdir(target, { recursive: true })
await Promise.all(['eng', 'hin'].map(code => copyFile(
  new URL(`../node_modules/@tesseract.js-data/${code}/4.0.0_best_int/${code}.traineddata.gz`, import.meta.url),
  new URL(`${code}.traineddata.gz`, target),
)))
