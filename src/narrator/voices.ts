import type { VoiceFile } from './files';

/** Someone who can read a book aloud. To add one, see docs/narrator.md. */
export interface Voice {
  id: string;
  name: string;
  about: string;
  file: VoiceFile;
}

/** Files under one address, each fixed by its size and SHA-256. */
const from =
  (base: string) =>
  (path: string, bytes: number, sha256: string): VoiceFile => ({ url: base + path, bytes, sha256 });

const here = from('narrators/');
const pocket = from('https://huggingface.co/KevinAHM/pocket-tts-onnx/resolve/58a6d00cf13d239b6748cb0769f35c580a8f606c/onnx/english_2026-04/');

/** Who can read, the usual one first. Each is a LibriVox reader, from recordings given to the public domain (CC0). */
export const VOICES: Voice[] = [
  { id: 'peter_yearsley', name: 'Peter Yearsley', about: 'British, unhurried', file: here('peter_yearsley.npy', 307328, '883d0bd56fa534274c9c331350591c24653937e5b45b9ab40b7f10701f93fa8a') },
  { id: 'stuart_bell', name: 'Stuart Bell', about: 'LibriVox reader', file: here('stuart_bell.npy', 434304, 'e630af14096342247bc22e455c2d5ceb268ea4f9344d17840ff75be020f7dcc3') },
  { id: 'bill_boerst', name: 'Bill Boerst', about: 'LibriVox reader', file: here('bill_boerst.npy', 557184, '7b5f6faa96639707588d3419ee961e309e3b69f6d13b9f82c8936a6309e436ae') },
  { id: 'caro_davy', name: 'Caro Davy', about: 'LibriVox reader', file: here('caro_davy.npy', 434304, 'e7290de71ee8fdecdf597306d8d7b207dc2f8bf01c60842b660b419135f141f7') },
];

/** What makes the speech, whoever is reading: Pocket TTS, by the names its code asks for. */
export const MODEL: Record<string, VoiceFile> = {
  'bundle.json': pocket('bundle.json', 24381, 'bab643150f437f37df080a710520ff39ed9ebd9a339f8ebdc739f7eddfc28b3f'),
  'tokenizer.model': pocket('tokenizer.model', 59339, 'd461765ae179566678c93091c5fa6f2984c31bbe990bf1aa62d92c64d91bc3f6'),
  'bos_before_voice.npy': pocket('bos_before_voice.npy', 4224, 'f46edf4f7007b7ba4ea58831f49d003e59e167b4641c44bb3addfe9231a780b1'),
  'text_conditioner.onnx': pocket('text_conditioner.onnx', 16388344, '4ecee995fb69f85c7a7493d11f7b5ee15d9950facc7ab3f5c9c49ef1e03847bb'),
  'flow_lm_main_int8.onnx': pocket('flow_lm_main_int8.onnx', 76341079, 'f9bd8106b79a0192c1c43399ab938fb24900a95c1c599870d75a884e99000116'),
  'flow_lm_flow_int8.onnx': pocket('flow_lm_flow_int8.onnx', 9962530, '3dd781ee5abee9e195320bf0106bebd6372a852b3b36352524ee78b40554635d'),
  'mimi_decoder_int8.onnx': pocket('mimi_decoder_int8.onnx', 22684077, '3630450a3297a101792a6ac66619ebc70ab916b265e6220c2afaef8b1673f925'),
};

export const CREDIT = 'Pocket TTS by Kyutai (CC BY 4.0), converted by KevinAHM, with voices from LibriVox readers (CC0).';

/** What the phone downloads once, whoever reads. A narrator's own file is half a megabyte at most. */
export const MODEL_BYTES = Object.values(MODEL).reduce((sum, f) => sum + f.bytes, 0);

/** The narrator chosen, or the usual one if that voice is no longer here. */
export function voiceOf(id?: string): Voice {
  return VOICES.find((v) => v.id === id) ?? VOICES[0];
}

/** A file by the name the speech code asks for: one of the model's, or a narrator's by id. */
export function fileOf(name: string): VoiceFile {
  const file = MODEL[name] ?? VOICES.find((v) => v.id === name)?.file;
  if (!file) throw new Error(`The narrator asked for a file it doesn't have: ${name}`);
  return file;
}
