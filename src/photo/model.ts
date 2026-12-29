import { Downloads, from } from '../lib/downloads';

const finder = from('https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx/resolve/28fe5895c24fd108c19eb3e8479f4ab385fbfc62/');
const reader = from('https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx/resolve/b8f84f0b80c529de40b4fbb3544b84fa7233a513/');

/** What reads photos of pages: PP-OCR's two halves, one to find the lines and one to read them, and the characters it knows. */
export const PRINT = {
  find: finder('inference.onnx', 9880512, 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e'),
  read: reader('inference.onnx', 21159378, '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634'),
  letters: reader('inference.yml', 150579, 'ab078671bb49f06228eadccd34f1bb501e157f7a047095ffb943ba81512c77d1'),
};

export const PRINT_CREDIT = 'Photos of pages are read by PP-OCRv6, by PaddlePaddle (Apache 2.0).';

/** What the phone downloads once. */
export const PRINT_BYTES = Object.values(PRINT).reduce((sum, f) => sum + f.bytes, 0);

export const printFiles = new Downloads('library-photos', 'page reader');
export const canReadPhotos = () => printFiles.has(Object.values(PRINT));
