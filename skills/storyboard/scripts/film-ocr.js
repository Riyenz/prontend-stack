// Reads the text in pictures with macOS's own text recognition, on this Mac and for free. Run by
// film-text.mjs: osascript -l JavaScript film-ocr.js <picture>... It prints a line of JSON a picture:
// [{ text, sure, x, y, w, h }], sure 0 to 1, the box in shares of the picture from its top left.
ObjC.import('Vision')
ObjC.import('Foundation')

function run(files) {
  return files.map((file) => {
    const request = $.VNRecognizeTextRequest.alloc.init
    request.recognitionLevel = 0
    request.usesLanguageCorrection = false
    $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(file), $()).performRequestsError($.NSArray.arrayWithObject(request), null)
    const lines = []
    for (let at = 0; at < request.results.count; at++) {
      const line = request.results.objectAtIndex(at)
      const best = line.topCandidates(1).objectAtIndex(0)
      const box = line.boundingBox
      lines.push({ text: ObjC.unwrap(best.string), sure: best.confidence, x: box.origin.x, y: 1 - box.origin.y - box.size.height, w: box.size.width, h: box.size.height })
    }
    return JSON.stringify(lines)
  }).join('\n')
}
