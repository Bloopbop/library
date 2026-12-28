import type { VoiceFile } from './files';

export type EngineId = 'pocket' | 'supertonic' | 'kokoro';

export interface Voice {
  id: string;
  name: string;
  about?: string;
  file: VoiceFile;
}

export interface Engine {
  id: EngineId;
  name: string;
  about: string;
  credit: string;
  /** What every voice needs, by the name the engine asks for. */
  files: Record<string, VoiceFile>;
  voices: Voice[];
}

/** Files under one address, each fixed by its size and SHA-256. */
const from =
  (base: string) =>
  (path: string, bytes: number, sha256: string): VoiceFile => ({ url: base + path, bytes, sha256 });

const here = from('');
const pocket = from('https://huggingface.co/KevinAHM/pocket-tts-onnx/resolve/58a6d00cf13d239b6748cb0769f35c580a8f606c/onnx/english_2026-04/');
const supertonic = from('https://huggingface.co/Supertone/supertonic-3/resolve/724fb5abbf5502583fb520898d45929e62f02c0b/');
const kokoro = from('https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/');

export const ENGINES: Record<EngineId, Engine> = {
  pocket: {
    id: 'pocket',
    name: 'Pocket TTS',
    about: 'The one from the trial on your Mac.',
    credit: 'Pocket TTS by Kyutai (CC BY 4.0), converted by KevinAHM, with voices from LibriVox readers (CC0).',
    files: {
      'bundle.json': pocket('bundle.json', 24381, 'bab643150f437f37df080a710520ff39ed9ebd9a339f8ebdc739f7eddfc28b3f'),
      'tokenizer.model': pocket('tokenizer.model', 59339, 'd461765ae179566678c93091c5fa6f2984c31bbe990bf1aa62d92c64d91bc3f6'),
      'bos_before_voice.npy': pocket('bos_before_voice.npy', 4224, 'f46edf4f7007b7ba4ea58831f49d003e59e167b4641c44bb3addfe9231a780b1'),
      'text_conditioner.onnx': pocket('text_conditioner.onnx', 16388344, '4ecee995fb69f85c7a7493d11f7b5ee15d9950facc7ab3f5c9c49ef1e03847bb'),
      'flow_lm_main_int8.onnx': pocket('flow_lm_main_int8.onnx', 76341079, 'f9bd8106b79a0192c1c43399ab938fb24900a95c1c599870d75a884e99000116'),
      'flow_lm_flow_int8.onnx': pocket('flow_lm_flow_int8.onnx', 9962530, '3dd781ee5abee9e195320bf0106bebd6372a852b3b36352524ee78b40554635d'),
      'mimi_decoder_int8.onnx': pocket('mimi_decoder_int8.onnx', 22684077, '3630450a3297a101792a6ac66619ebc70ab916b265e6220c2afaef8b1673f925'),
    },
    // Made from the recordings in kyutai/tts-voices, voice-zero, with this model's own encoder.
    voices: [
      { id: 'peter_yearsley', name: 'Peter Yearsley', about: 'from your trial', file: here('voices/readers/peter_yearsley.npy', 307328, '883d0bd56fa534274c9c331350591c24653937e5b45b9ab40b7f10701f93fa8a') },
      { id: 'stuart_bell', name: 'Stuart Bell', about: 'LibriVox reader', file: here('voices/readers/stuart_bell.npy', 434304, 'e630af14096342247bc22e455c2d5ceb268ea4f9344d17840ff75be020f7dcc3') },
      { id: 'bill_boerst', name: 'Bill Boerst', about: 'LibriVox reader', file: here('voices/readers/bill_boerst.npy', 557184, '7b5f6faa96639707588d3419ee961e309e3b69f6d13b9f82c8936a6309e436ae') },
      { id: 'caro_davy', name: 'Caro Davy', about: 'LibriVox reader', file: here('voices/readers/caro_davy.npy', 434304, 'e7290de71ee8fdecdf597306d8d7b207dc2f8bf01c60842b660b419135f141f7') },
    ],
  },
  supertonic: {
    id: 'supertonic',
    name: 'Supertonic 3',
    about: 'The biggest download, built for speed.',
    credit: 'Supertonic 3 by Supertone (OpenRAIL-M).',
    files: {
      config: supertonic('onnx/tts.json', 8253, '42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09'),
      letters: supertonic('onnx/unicode_indexer.json', 277676, '9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f'),
      length: supertonic('onnx/duration_predictor.onnx', 3700147, 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db'),
      words: supertonic('onnx/text_encoder.onnx', 36416150, 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff'),
      shape: supertonic('onnx/vector_estimator.onnx', 256534781, '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c'),
      voicing: supertonic('onnx/vocoder.onnx', 101424195, '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba'),
    },
    voices: [
      { id: 'M1', name: 'Male 1', file: supertonic('voice_styles/M1.json', 291748, 'e35604687f5d23694b8e91593a93eec0e4eca6c0b02bb8ed69139ab2ea6b0a5b') },
      { id: 'M2', name: 'Male 2', file: supertonic('voice_styles/M2.json', 292055, 'b76cbf62bac707c710cf0ae5aba5e31eea1a6339a9734bfae33ab98499534a50') },
      { id: 'M3', name: 'Male 3', file: supertonic('voice_styles/M3.json', 290198, 'ea1ac35ccb91b0d7ecad533a2fbd0eec10c91513d8951e3b25fbba99954e159b') },
      { id: 'M4', name: 'Male 4', file: supertonic('voice_styles/M4.json', 291522, 'ca8eefad4fcd989c9379032ff3e50738adc547eeb5e221b82593a6d7b3bac303') },
      { id: 'M5', name: 'Male 5', file: supertonic('voice_styles/M5.json', 291469, 'dd22b92740314321f8ae11c5e87f8dd60d060f15dd3a632b5adf77f471f77af2') },
      { id: 'F1', name: 'Female 1', file: supertonic('voice_styles/F1.json', 292046, 'bbdec6ee00231c2c742ad05483df5334cab3b52fda3ba38e6a07059c4563dbc2') },
      { id: 'F2', name: 'Female 2', file: supertonic('voice_styles/F2.json', 292423, '7c722c6a72707b1a77f035d67f0d1351ba187738e06f7683e8c72b1df3477fc6') },
      { id: 'F3', name: 'Female 3', file: supertonic('voice_styles/F3.json', 290794, '12f6ef2573baa2defa1128069cb59f203e3ab67c92af77b42df8a0e3a2f7c6ab') },
      { id: 'F4', name: 'Female 4', file: supertonic('voice_styles/F4.json', 291808, 'c2fa764c1225a76dfc3e2c73e8aa4f70d9ee48793860eb34c295fff01c2e032b') },
      { id: 'F5', name: 'Female 5', file: supertonic('voice_styles/F5.json', 291479, '45966e73316415626cf41a7d1c6f3b4c70dbc1ba2bee5c1978ef0ce33244fc8d') },
    ],
  },
  kokoro: {
    id: 'kokoro',
    name: 'Kokoro',
    about: 'American and British voices.',
    credit: 'Kokoro 82M by hexgrad (Apache 2.0), converted by onnx-community.',
    files: {
      tokenizer: kokoro('tokenizer.json', 3497, '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34'),
      model: kokoro('onnx/model_quantized.onnx', 92361116, 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478'),
    },
    voices: [
      { id: 'bm_george', name: 'George', about: 'British, male', file: kokoro('voices/bm_george.bin', 522240, 'c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc') },
      { id: 'bm_fable', name: 'Fable', about: 'British, male', file: kokoro('voices/bm_fable.bin', 522240, 'f889083196807b4adb15e9204252165f503b8d33d3982e681c52443c49d798f1') },
      { id: 'bf_emma', name: 'Emma', about: 'British, female', file: kokoro('voices/bf_emma.bin', 522240, '669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73') },
      { id: 'am_michael', name: 'Michael', about: 'American, male', file: kokoro('voices/am_michael.bin', 522240, '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1') },
      { id: 'am_fenrir', name: 'Fenrir', about: 'American, male', file: kokoro('voices/am_fenrir.bin', 522240, 'c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43') },
      { id: 'af_heart', name: 'Heart', about: 'American, female', file: kokoro('voices/af_heart.bin', 522240, 'd583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b') },
      { id: 'af_bella', name: 'Bella', about: 'American, female', file: kokoro('voices/af_bella.bin', 522240, 'f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b') },
    ],
  },
};

/** What the engine downloads once. A voice's own file adds half a megabyte at most. */
export function sizeOf(engine: Engine): number {
  return Object.values(engine.files).reduce((sum, f) => sum + f.bytes, 0);
}

/** A file by the name the engine asks for: one of its own, or a voice's. */
export function fileOf(engine: Engine, name: string): VoiceFile {
  const file = engine.files[name] ?? engine.voices.find((v) => v.id === name)?.file;
  if (!file) throw new Error(`${engine.name} asked for a file it doesn't have: ${name}`);
  return file;
}
