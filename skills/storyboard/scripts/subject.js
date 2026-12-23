// Where the subject is in pictures, by macOS's own Vision, on this Mac and for free. Run by own.mjs:
// osascript -l JavaScript subject.js <picture>... It prints a line of JSON a picture, { faces, people,
// eyes }, eyes where the eye goes first: each a list of boxes { x, y, w, h } in shares of the picture
// from its top left.
ObjC.import('Vision')
ObjC.import('Foundation')

function found(file, name) {
  const request = $[name].alloc.init
  $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(file), $()).performRequestsError($.NSArray.arrayWithObject(request), null)
  return request.results
}

function boxes(list) {
  const out = []
  if (!list || list.isNil()) return out
  for (let at = 0; at < list.count; at++) {
    const { origin, size } = list.objectAtIndex(at).boundingBox
    out.push({ x: origin.x, y: 1 - origin.y - size.height, w: size.width, h: size.height })
  }
  return out
}

function run(files) {
  return files.map((file) => {
    const seen = found(file, 'VNGenerateAttentionBasedSaliencyImageRequest')
    return JSON.stringify({ faces: boxes(found(file, 'VNDetectFaceRectanglesRequest')), people: boxes(found(file, 'VNDetectHumanRectanglesRequest')), eyes: seen.count ? boxes(seen.objectAtIndex(0).salientObjects) : [] })
  }).join('\n')
}
