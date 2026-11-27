import { createWorker, OEM, PSM, type Worker } from 'tesseract.js'
import workerUrl from 'tesseract.js/dist/worker.min.js?url'
import coreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import { loadImage, type Region } from './worksheet'

export async function recognizeQuestion(source: string, area: Region, signal: AbortSignal, maxLength = 400) {
  const combinedSignal = AbortSignal.any([signal, AbortSignal.timeout(45_000)])
  const image = await loadImage(source)
  combinedSignal.throwIfAborted()
  const left = Math.floor(area.x * image.naturalWidth)
  const top = Math.floor(area.y * image.naturalHeight)
  const width = Math.min(image.naturalWidth - left, Math.ceil(area.width * image.naturalWidth))
  const height = Math.min(image.naturalHeight - top, Math.ceil(area.height * image.naturalHeight))
  const scale = Math.min(2, 1800 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale)) + 16
  canvas.height = Math.max(1, Math.round(height * scale)) + 16
  const context = canvas.getContext('2d')!
  context.fillStyle = 'white'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, left, top, width, height, 8, 8, canvas.width - 16, canvas.height - 16)

  let worker: Worker | undefined
  let stop: (() => void) | undefined
  try {
    const result = await new Promise<string>((resolve, reject) => {
      stop = () => reject(combinedSignal.reason)
      combinedSignal.addEventListener('abort', stop, { once: true })
      const recognition = createWorker('eng+hin', OEM.LSTM_ONLY, {
        workerPath: workerUrl,
        corePath: coreUrl,
        workerBlobURL: false,
        langPath: new URL('ocr/', new URL(import.meta.env.BASE_URL, document.baseURI)).href,
        cachePath: 'panna-ocr-7',
        errorHandler: reject,
      })
      void recognition.then(async instance => {
        if (combinedSignal.aborted) {
          await instance.terminate()
          return
        }
        worker = instance
        const wholePage = area.width === 1 && area.height === 1
        await instance.setParameters({ tessedit_pageseg_mode: wholePage ? PSM.AUTO : PSM.SINGLE_BLOCK })
        const { data } = await instance.recognize(canvas)
        resolve(data.text.replace(/\s+/g, ' ').trim().slice(0, maxLength))
      }).catch(reject)
    })
    return result
  } finally {
    if (stop) combinedSignal.removeEventListener('abort', stop)
    await worker?.terminate()
  }
}
