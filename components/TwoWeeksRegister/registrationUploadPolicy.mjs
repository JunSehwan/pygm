export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;
export const IMAGE_INPUT_MAX_BYTES = 50 * 1024 * 1024;
export function isRegistrationImageCandidate(file) {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase().trim();
  return ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(type) ||
    ((!type || type === 'application/octet-stream') && /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || ''));
}
export async function prepareRegistrationImage(file, { document = false } = {}) {
  const label = document ? '직업 인증자료' : '프로필 사진';
  const max = document ? DOCUMENT_MAX_BYTES : PHOTO_MAX_BYTES;
  const fail = message => { const error = new Error(message); error.code = 'twoweeks/invalid-upload-file'; throw error; };
  if (!file || !isRegistrationImageCandidate(file)) fail(`${label}는 JPG, PNG, WEBP 파일로 첨부해주세요.`);
  if (typeof file.slice !== 'function') fail(`${label}를 다시 첨부해주세요. 새로고침한 뒤에는 파일을 다시 선택해야 해요.`);
  if (!file.size) fail(`${label} 파일이 비어 있어요. 다른 파일을 선택해주세요.`);
  if (file.size > IMAGE_INPUT_MAX_BYTES) fail(`${label} 원본은 50MB 이하로 선택해주세요. 사진 크기를 줄인 뒤 다시 첨부할 수 있어요.`);
  let bytes;
  try { bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer()); }
  catch { fail(`${label} 파일을 읽지 못했어요. 파일을 다시 선택해주세요.`); }
  const heic = new TextDecoder().decode(bytes.slice(4,8)) === 'ftyp' && /heic|heix|hevc|hevx|mif1|msf1/.test(new TextDecoder().decode(bytes.slice(8)));
  if (heic) {
    try { return await resizeOversizedImage(file,{maxBytes:max,document,label}); }
    catch { fail(`${label}의 HEIC 사진을 이 브라우저에서 변환하지 못했어요. 사진 앱에서 JPG로 저장해 다시 첨부해주세요. 작성한 내용은 유지돼요.`); }
  }
  const starts = values => values.every((value, i) => bytes[i] === value);
  const type = starts([255,216,255]) ? 'image/jpeg'
    : starts([137,80,78,71,13,10,26,10]) ? 'image/png'
    : starts([82,73,70,70]) && [87,69,66,80].every((value,i) => bytes[i+8] === value) ? 'image/webp' : '';
  if (!type) fail(`${label}의 실제 이미지 형식을 확인하지 못했어요. JPG, PNG, WEBP로 다시 저장해 첨부해주세요.`);
  const normalized = file.type === type ? file : new File([file], file.name, { type, lastModified: file.lastModified });
  if (normalized.size <= max) return normalized;
  return resizeOversizedImage(normalized, { maxBytes: max, document, label });
}
export function registrationSubmissionErrorMessage(error) {
  const code = String(error?.code || '').toLowerCase();
  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') return '사진·인증자료 업로드 권한을 확인하지 못했어요. 작성한 내용은 유지했으니 다시 시도해주세요. 계속 실패하면 운영자에게 문의해주세요.';
  if (code === 'storage/retry-limit-exceeded' || code === 'storage/canceled') return '파일 전송이 중단됐어요. 인터넷 연결을 확인하고 다시 시도해주세요. 작성한 내용은 유지했어요.';
  const message = String(error?.message || '').replace(/^FirebaseError:\s*/i, '').trim();
  if (code.startsWith('storage/') || /Firebase Storage|twoweeksApplications\//i.test(message)) return '사진·인증자료 업로드를 완료하지 못했어요. 작성한 내용은 유지했으니 다시 시도해주세요.';
  return message || '신청 저장 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.';
}

// Process one image at a time at call sites to bound mobile memory use.
async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return { image: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch { /* Safari / decoder fallback below. */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('decode'));
      img.src = url;
    });
    return { image, width: image.naturalWidth, height: image.naturalHeight, release: () => { URL.revokeObjectURL(url); image.src = ''; } };
  } catch (error) { URL.revokeObjectURL(url); throw error; }
}

async function resizeOversizedImage(file, { maxBytes, document: isDocument, label }) {
  let decoded;
  let canvas;
  try {
    decoded = await decodeImage(file);
    const { width, height } = decoded;
    if (!width || !height || width * height > 80000000) throw new Error('dimensions');
    canvas = globalThis.document.createElement('canvas');
    let scale = Math.min(1, (isDocument ? 3200 : 2560) / Math.max(width, height));
    for (let attempt = 0; attempt < 6; attempt += 1) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(decoded.image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', Math.max(0.72, 0.92 - attempt * 0.04)));
      if (!blob || blob.type !== 'image/jpeg' || !blob.size) throw new Error('encode');
      if (blob.size <= maxBytes) {
        const name = file.name.replace(/\.[^.]+$/, '') || 'photo';
        return new File([blob], `${name}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
      }
      scale *= 0.8;
    }
    throw new Error('size');
  } catch {
    const error = new Error(`${label}의 크기를 자동으로 줄이지 못했어요. 사진 편집에서 크기를 줄이거나 다른 사진을 선택해주세요. 작성한 내용은 유지돼요.`);
    error.code = 'twoweeks/invalid-upload-file';
    throw error;
  } finally {
    decoded?.release();
    if (canvas) { canvas.width = 1; canvas.height = 1; }
  }
}
