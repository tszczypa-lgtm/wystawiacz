import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
const source=ts.transpileModule(await readFile(new URL("../lib/mobile-camera.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {cameraCrop,fitCameraFrame}=await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
assert.deepEqual(cameraCrop(600,900,"auto"),{sx:0,sy:0,sw:600,sh:900,width:600,height:900});
assert.deepEqual(cameraCrop(600,900,"landscape"),{sx:0,sy:225,sw:600,sh:450,width:600,height:450});
assert.deepEqual(cameraCrop(1600,900,"landscape"),{sx:200,sy:0,sw:1200,sh:900,width:1200,height:900});
for(const [width,height] of [[600,900],[900,600],[1920,1080],[1080,1920]]){const crop=cameraCrop(width,height,"landscape");assert.ok(Math.abs(crop.width/crop.height-4/3)<0.002);assert.ok(crop.sx>=0&&crop.sy>=0&&crop.sw<=width&&crop.sh<=height);}
for(const [width,height] of [[390,600],[650,220]]){const frame=fitCameraFrame(width,height,4/3);assert.ok(frame.width<=width&&frame.height<=height);assert.equal(frame.width/frame.height,4/3);}
assert.throws(()=>cameraCrop(0,900,"auto"));assert.throws(()=>cameraCrop(NaN,900,"landscape"));
console.log("Mobile camera geometry: upright 4:3 crop from portrait/landscape sensors, native framing, exact preview fit and unavailable source guard passed.");
