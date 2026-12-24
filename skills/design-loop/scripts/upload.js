// Sends a file to the studio server on this Mac in pieces, upload.mjs's: from a phone a video of hundreds
// of MB goes over Tailscale, and one lost piece, as when the phone sleeps, is sent again alone. Nothing
// here is about what the file is for: uploadFile gives the id the server keeps it under. It reads
// viewer.js's studioFetch only when called.

const UPLOAD_TRIES = 12;
const UPLOAD_PIECE_MS = 120000;

// { id } once the whole file is there, or { error } in plain words, or { stopped: true } when signal
// aborts. onProgress gets the part of it that is there, 0 to 1. photos true takes a photo as well as a
// video.
async function uploadFile(file, { signal, onProgress, photos = false } = {}) {
  const post = async function post(path, body) {
    const response = await studioFetch(path, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, signal: AbortSignal.any([AbortSignal.timeout(UPLOAD_PIECE_MS), ...(signal ? [signal] : [])]) });
    return response.json().catch(function noJson() { return { error: 'The studio did not take that video.' }; });
  };
  // Asks again after a lost answer, a little later each time.
  const surely = async function surely(path, body) {
    for (let tries = 1; ; tries++) {
      try { return await post(path, body); }
      catch (error) {
        if (signal?.aborted || tries === UPLOAD_TRIES) throw error;
        await new Promise(function later(done) { setTimeout(done, Math.min(5000, 400 * tries)); });
      }
    }
  };
  try {
    const begun = await surely('/upload', JSON.stringify({ name: file.name, size: file.size, ...(photos ? { photos } : {}) }));
    if (begun.error) return begun;
    let have = 0;
    for (;;) {
      const answer = await surely('/upload/' + begun.id + '.' + have, file.slice(have, have + begun.piece));
      if (answer.error) return { error: answer.error };
      have = answer.have;
      onProgress?.(have / file.size);
      if (answer.done) return { id: begun.id };
    }
  }
  catch {
    return signal?.aborted ? { stopped: true } : { error: 'The connection to ' + studioPlace() + ' was lost. Try again.' };
  }
}
