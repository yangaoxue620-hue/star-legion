import fs from 'node:fs';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {root} from './browser-kit.mjs';

export const baseline=JSON.parse(gunzipSync(fs.readFileSync(path.join(root,'tests/fixtures/baseline-v502.json.gz'))));
export const previous=JSON.parse(gunzipSync(fs.readFileSync(path.join(root,'tests/fixtures/baseline-v510.json.gz'))));
export function writeV502(dir,fixture=baseline) {
  for (const [name,content] of Object.entries(fixture.files)) {
    if (!/^(?:src\/\w+\.js|index\.html|css\/style\.css|tools\/build\.mjs|package\.json)$/.test(name)) throw Error(name);
    const file=path.join(dir,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);
  }
}
