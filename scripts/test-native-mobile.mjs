import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { newCapture, readCapture, manifest, preparePhoto } from '../mobile/src/capture.ts';
import { validateCapture } from '../lib/mobile-capture.ts';

const config = JSON.parse(await readFile(new URL('../mobile/app.json', import.meta.url), 'utf8'));
assert.equal(config.expo.extra.eas.projectId, '133a4035-85cd-4246-8ce4-22f3ac8f0266');
assert.equal(config.expo.slug, 'tymo');
assert.equal(config.expo.android.versionCode, 9);
assert.equal(config.expo.android.package, 'pl.wystawiacz.mobile');
assert.equal(config.expo.version, '0.2.4');
assert.ok(config.expo.android.blockedPermissions.includes('android.permission.READ_MEDIA_IMAGES'),'Capture does not need broad gallery read access');
assert.ok(config.expo.android.blockedPermissions.includes('android.permission.SYSTEM_ALERT_WINDOW'),'Store builds must not request the development overlay permission');
const build = JSON.parse(await readFile(new URL('../mobile/eas.json', import.meta.url), 'utf8'));
assert.equal(build.build.preview.android.buildType, 'apk');
assert.equal(build.build.production.android.buildType, 'app-bundle');
const lock = JSON.parse(await readFile(new URL('../mobile/package-lock.json', import.meta.url), 'utf8'));
assert.equal(lock.packages['node_modules/@expo/config/node_modules/typescript'].version, '5.9.3', 'EAS npm 10 requires the optional TypeScript 5 peer of its config tooling');
assert.ok(Object.entries(lock.packages).every(([path, entry]) => !path.startsWith('../') && !entry.link && !entry.resolved?.startsWith('file:')), 'Native cloud dependencies must not reference local workspace paths');
const session = newCapture(randomUUID(), randomUUID());
const part = session.parts[0], id = randomUUID(), bytes = Buffer.from('native photo fixture');
let completeCopy, copied = false, digestCalls = 0;
const pendingCopy = new Promise(resolve => { completeCopy = resolve; });
const copiedFile = {
  get size() { assert.ok(copied, 'Never read native metadata before the async copy finishes'); return bytes.length; },
  uri: 'file:///app/capture/test.jpg',
  async digest(algorithm) { assert.ok(copied); assert.equal(algorithm, 'SHA-256'); digestCalls++; return createHash('sha256').update(bytes).digest('hex'); },
};
const preparing = preparePhoto(async () => { await pendingCopy; copied = true; }, copiedFile, part.id, id);
await Promise.resolve();
assert.equal(digestCalls, 0);
completeCopy();
const prepared = await preparing;
assert.equal(prepared.size, bytes.length);
assert.equal(digestCalls, 1);
assert.equal(prepared.inGallery, false);
const preparedSession = structuredClone(session);
preparedSession.parts[0].photos.push(prepared);
assert.deepEqual(readCapture(preparedSession), preparedSession);
assert.deepEqual(validateCapture(manifest(preparedSession)), manifest(preparedSession));
await assert.rejects(preparePhoto(async () => { throw Error('Copy failed'); }, copiedFile, part.id, id), /Copy failed/);
for (const size of [0, -1, null, NaN, 20 * 1024 * 1024 + 1]) {
  await assert.rejects(preparePhoto(async () => {}, { ...copiedFile, size }, part.id, id), /pusta|20 MB/);
}
await assert.rejects(preparePhoto(async () => {}, { ...copiedFile, async digest() { return 'bad'; } }, part.id, id), /suma kontrolna/);
const nativeApp = await readFile(new URL('../mobile/src/CaptureScreen.tsx', import.meta.url), 'utf8');
const repository = await readFile(new URL('../mobile/src/repository.ts', import.meta.url), 'utf8');
assert.match(nativeApp, /await makePhoto\(/, 'Capture waits for full native photo preparation');
assert.match(repository, /file\.writeSync\(/, 'Local state must not advance before the session write completes');
assert.doesNotMatch(repository, /file\.write\(/);
assert.match(nativeApp,/recordingOptions:\{persist:false\}/,'Dictation never creates an audio recording');
assert.equal(config.expo.plugins.find(p=>Array.isArray(p)&&p[0]==='expo-image-picker')[1].cameraPermission===false,false,'The picker must not block camera permission supplied by the camera module');
assert.equal(config.expo.plugins.find(p=>Array.isArray(p)&&p[0]==='expo-image-picker')[1].microphonePermission===false,false,'The picker must not block speech permission');
part.comment = 'Sterownik uzywany, regal A2';
part.photos.push({id,name:`WYST_${part.id}_${id}.jpg`,mime:'image/jpeg',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),uri:'file:///app/capture/test.jpg',inGallery:true});
assert.deepEqual(readCapture(JSON.parse(JSON.stringify(session))),session);
const payload = manifest(session);
assert.deepEqual(validateCapture(payload),payload,'Native manifest is accepted by the existing server validator');
assert.equal('uri' in payload.parts[0].photos[0],false,'Private file paths are not part of the server manifest');
assert.equal('inGallery' in payload.parts[0].photos[0],false);
for (const mutate of [s=>{s.currentPartId=randomUUID();},s=>{s.parts[0].photos[0].name='wrong.jpg';},s=>{s.parts[0].photos[0].sha256='bad';},s=>{s.parts[0].comment='x'.repeat(6001);},s=>{s.parts.push(structuredClone(s.parts[0]));}]) {
  const invalid=structuredClone(session);mutate(invalid);assert.throws(()=>readCapture(invalid));
}
const rootTsconfig=JSON.parse(await readFile(new URL('../tsconfig.json',import.meta.url),'utf8'));
assert.ok(rootTsconfig.exclude.includes('mobile'),'The web build must not typecheck the separate native project');
console.log('Native project ID, APK profile, session validation and desktop/server manifest compatibility passed. No device or Expo cloud build was run.');
