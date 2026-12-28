import { Downloads, from } from '../lib/downloads';

const parakeet = from('https://huggingface.co/OpenVoiceOS-Model-Exports/nvidia-parakeet-tdt_ctc-110m-onnx/resolve/40cd0e28e787fc8a2635abf5258e0f886b5304a9/');

/** What writes down speech: NVIDIA's Parakeet, in two parts, and the pieces of words it knows. English only. */
export const SPEECH = {
  encoder: parakeet('encoder-model.int8.onnx', 131112569, '5a7f8c7dcba5b224b967b7b42ce4f1c84e91bc623d0cc76d954c6e0317f1325e'),
  decoder: parakeet('decoder_joint-model.int8.onnx', 5367901, 'e1b261a5888667e38d8f700d55ea51171117e14b1e2ee5ebd22f2957dc4fe4c8'),
  pieces: parakeet('vocab.txt', 9953, '450e56bd2f036fe5b6aa821865838cc5aa9d8b0106134ce9a9ba0664abe6cd10'),
};

export const SPEECH_CREDIT = 'Speech is written down by Parakeet, by NVIDIA (CC BY 4.0), converted by OpenVoiceOS.';

/** What the phone downloads once. */
export const SPEECH_BYTES = Object.values(SPEECH).reduce((sum, f) => sum + f.bytes, 0);

export const speechFiles = new Downloads('library-speech', 'speech model');
export const canWriteDown = () => speechFiles.has(Object.values(SPEECH));
