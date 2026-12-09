# /// script
# requires-python = ">=3.10,<3.14"
# dependencies = ["onnxruntime==1.32.0", "numpy==2.5.5"]
# ///
# The letters heard in every 20 ms of a take, for align.mjs: the log-probability of each of the MMS
# forced-aligner model's 31 tokens, frame by frame. A take over LONGEST seconds is heard in windows of
# WINDOW seconds, each with PAD seconds of sound either side, so memory stays small.
# Run: uv run --no-project align.py <model.onnx> <take.f32> <out.f32>
#   take.f32: 16 kHz mono float32 samples. out.f32: frames x 31 float32.
import sys

import numpy as np
import onnxruntime as ort

RATE = 16000
STRIDE = 320
LONGEST = 40 * RATE
WINDOW = 30 * RATE
PAD = 2 * RATE


def log_probs(session, samples):
    samples = (samples - samples.mean()) / np.sqrt(samples.var() + 1e-7)
    logits = session.run(None, {session.get_inputs()[0].name: samples[None, :].astype(np.float32)})[0][0]
    logits = logits - logits.max(-1, keepdims=True)
    return logits - np.log(np.exp(logits).sum(-1, keepdims=True))


def main():
    model, take, out = sys.argv[1:4]
    samples = np.fromfile(take, dtype=np.float32)
    session = ort.InferenceSession(model, providers=['CPUExecutionProvider'])
    if len(samples) <= LONGEST:
        frames = log_probs(session, samples)
    else:
        parts = []
        for start in range(0, len(samples), WINDOW):
            low = max(0, start - PAD)
            heard = log_probs(session, samples[low:start + WINDOW + PAD])
            first = (start - low) // STRIDE
            parts.append(heard[first:first + WINDOW // STRIDE])
        frames = np.concatenate(parts)
    frames.astype(np.float32).tofile(out)


main()
