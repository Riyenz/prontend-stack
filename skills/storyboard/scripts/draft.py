# Reads each job's text in the draft voice, one after another with one load of the model, for draft.mjs:
# the voice of a short clip, so every script has the same one. Memory is given back as it ends.
# Run: <cache>/venv/bin/python draft.py <model folder> <clip> <jobs.json>
#   jobs.json: [{ "text", "seed", "out", "clip" }], clip another voice's for that job alone. out: a 48 kHz mono WAV.
import json
import os
import sys

os.environ['HF_HUB_OFFLINE'] = '1'

import mlx.core as mx
import numpy as np
import soundfile as sf
from mlx_audio.tts.utils import load


def main():
    folder, clip, jobs = sys.argv[1:4]
    model = load(folder)
    with open(jobs, encoding='utf8') as file:
        todo = json.load(file)
    for job in todo:
        mx.random.seed(job['seed'])
        parts = [np.array(part.audio).reshape(-1) for part in model.generate(job['text'], ref_audio=job.get('clip', clip))]
        sf.write(job['out'], np.concatenate(parts), model.sample_rate)
        mx.clear_cache()


main()
