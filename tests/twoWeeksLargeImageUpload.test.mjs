import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { prepareRegistrationImage, PHOTO_MAX_BYTES, IMAGE_INPUT_MAX_BYTES, DOCUMENT_MAX_BYTES } from '../components/TwoWeeksRegister/registrationUploadPolicy.mjs';

const jpeg = new Uint8Array([255,216,255,224,0,0,0,0,0,0,0,0,0,0,0,0]);
test('JPEG MIME alias is normalized without changing small file bytes', async () => {
  const file = new File([jpeg], 'photo.jpg', {type: 'image/jpg'});
  const result = await prepareRegistrationImage(file);
  assert.equal(result.type, 'image/jpeg');
  assert.deepEqual(await result.arrayBuffer(), await file.arrayBuffer());
});
test('empty, fake and over-50MB files are rejected before browser decoding', async () => {
  await assert.rejects(prepareRegistrationImage(new File([], 'a.jpg', {type:'image/jpeg'})), /비어/);
  await assert.rejects(prepareRegistrationImage(new File(['invalid'], 'a.jpg', {type:'image/jpeg'})), /실제 이미지/);
  await assert.rejects(prepareRegistrationImage({ name:'big.jpg', type:'image/jpeg', size:IMAGE_INPUT_MAX_BYTES+1, slice(){throw new Error('must not read');} }), /50MB/);
});
test('Storage limits remain unchanged; only source image limit increases', () => {
  assert.equal(PHOTO_MAX_BYTES, 10*1024*1024);
  assert.equal(DOCUMENT_MAX_BYTES, 15*1024*1024);
  const rules = readFileSync(new URL('../storage.rules', import.meta.url), 'utf8');
  assert.match(rules, /withinSizeLimit\(10 \* 1024 \* 1024\)/);
  assert.match(rules, /withinSizeLimit\(15 \* 1024 \* 1024\)/);
});
test('photo/document boundaries stay uploadable without browser conversion', async () => {
  for (const [size, options] of [[PHOTO_MAX_BYTES, {}], [DOCUMENT_MAX_BYTES, {document:true}]]) {
    const file = new File([jpeg, new Uint8Array(size-jpeg.length)], 'boundary.jpg', {type:'image/jpeg'});
    assert.equal(await prepareRegistrationImage(file, options), file);
  }
});
test('both signup and profile edit use preparation before Storage upload', () => {
  const signup = readFileSync(new URL('../components/TwoWeeksRegister/twoweeksApplicationService.js',import.meta.url),'utf8');
  const edit = readFileSync(new URL('../components/TwoWeeksProposal/proposalService.js',import.meta.url),'utf8');
  assert.match(signup, /for \(const file of profilePhotoFiles\) normalizedPhotos.push\(await prepareRegistrationImage\(file\)\)/);
  assert.match(edit, /async function uploadRawProfilePhotoFile[\s\S]*?file = await prepareRegistrationImage\(file\);[\s\S]*?return uploadRawFile/);
  assert.match(edit, /submitVerificationDocumentReplacement[\s\S]*?prepareRegistrationImage\(file, \{ document: true \}\)[\s\S]*?await uploadRawFile/);
});
test('real browser: oversized PNG/JPEG, document, fallback, unreadable image', {timeout:120000}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tw-image-test-'));
  const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(readFileSync(new URL('../components/TwoWeeksRegister/registrationUploadPolicy.mjs', import.meta.url))).toString('base64');
  const browserTest = async (url) => {
    const {prepareRegistrationImage, PHOTO_MAX_BYTES, DOCUMENT_MAX_BYTES} = await import(url);
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const canvas = document.createElement('canvas');
    canvas.width = 2200; canvas.height = 2200;
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    let seed = 123456;
    for (let i=0; i<pixels.data.length; i++) { seed = (Math.imul(seed,1664525)+1013904223)>>>0; pixels.data[i] = i%4===3 ? 255 : seed>>>24; }
    ctx.putImageData(pixels,0,0);
    const png = await new Promise(resolve=>canvas.toBlob(resolve, 'image/png'));
    check(png.size > DOCUMENT_MAX_BYTES, 'fixture must exceed both storage limits');
    const original = new File([png], 'large.png', {type:'image/png'});
    const photo = await prepareRegistrationImage(original);
    check(photo.size <= PHOTO_MAX_BYTES && photo.type==='image/jpeg' && photo.name==='large.jpg', 'large profile PNG');
    const doc = await prepareRegistrationImage(original, {document:true});
    check(doc.size <= DOCUMENT_MAX_BYTES, 'large verification document');
    const decoded = await createImageBitmap(doc);
    check(decoded.width===2200 && decoded.height===2200, 'document dimensions preserved within 3200'); decoded.close();
    const jpeg = await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.9));
    const largeJpeg = new File([jpeg, new Uint8Array(11*1024*1024)], 'large.jpeg', {type:'image/jpg'});
    const compressed = await prepareRegistrationImage(largeJpeg);
    check(compressed.size <= PHOTO_MAX_BYTES && compressed.type==='image/jpeg', 'large alias JPEG');
    const small = new File([jpeg], 'small.jpg', {type:'image/jpeg'});
    check(await prepareRegistrationImage(small)===small, 'small images unchanged');
    const bitmap = globalThis.createImageBitmap;
    globalThis.createImageBitmap = undefined;
    const fallback = await prepareRegistrationImage(original);
    check(fallback.size <= PHOTO_MAX_BYTES, 'HTMLImageElement fallback');
    globalThis.createImageBitmap = bitmap;
    let failed = false;
    try { await prepareRegistrationImage(new File([new Uint8Array([255,216,255]),new Uint8Array(11*1024*1024)],'broken.jpg',{type:'image/jpeg'})); }
    catch(error) { failed = error.code==='twoweeks/invalid-upload-file' && error.message.includes('작성한 내용은 유지'); }
    check(failed,'corrupt oversized image must show actionable message');
    document.body.textContent = 'PASS: real image preparation';
  };
  let browser;
  try {
    const require = createRequire(import.meta.url);
    const playwright = process.env.PLAYWRIGHT_MODULE ? require(process.env.PLAYWRIGHT_MODULE) : require('playwright');
    browser = await playwright.chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless:true, args:['--no-sandbox','--no-zygote','--single-process','--disable-dev-shm-usage']});
    const page = await browser.newPage();
    await page.goto('about:blank');
    await page.evaluate(browserTest, moduleUrl);
    assert.equal(await page.locator('body').textContent(),'PASS: real image preparation');
  } finally { await browser?.close(); rmSync(dir,{recursive:true,force:true}); }
});
