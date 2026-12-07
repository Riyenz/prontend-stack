// What a model sends back, kept as a PNG: generate.mjs's pictures and the storyboard's cast looks.

export function isPng(bytes) {
  return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
}

// A model asked for a PNG may still send a JPEG or WebP: it is kept as a PNG of the same pixels, drawn
// again in the browser, a launched Chromium.
export async function asPng(browser, bytes) {
  if (isPng(bytes)) return bytes
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : 'image/png'
  const page = await browser.newPage()
  const dataUrl = await page.evaluate(async (source) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL('image/png')
  }, `data:${type};base64,${bytes.toString('base64')}`)
  await page.close()
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
}

export function pngSize(png) {
  return [png.readUInt32BE(16), png.readUInt32BE(20)]
}
