import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { newCapture, readCapture, manifest } from '../mobile/src/capture.ts';
import { validateCapture } from '../lib/mobile-capture.ts';

const config = JSON.parse(await readFile(new URL('../mobile/app.json', import.meta.url), 'utf8'));
assert.equal(config.expo.extra.eas.projectId, '133a4035-85cd-4246-8ce4-22f3ac8f0266');
assert.equal(config.expo.slug, 'tymo');
assert.ok(config.expo.android.blockedPermissions.includes('android.permission.READ_MEDIA_IMAGES'),'Capture does not need broad gallery read access');
const build = JSON.parse(await readFile(new URL('../mobile/eas.json', import.meta.url), 'utf8'));
assert.equal(build.build.preview.android.buildType, 'apk');
const session = newCapture(randomUUID(), randomUUID());
const part = session.parts[0], id = randomUUID(), bytes = Buffer.from('native photo fixture');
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
