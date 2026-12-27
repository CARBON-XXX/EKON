#!/usr/bin/env node
/**
 * Packs the pictures our Blender scripts write for the table (baked light, colours, surfaces) to about half the download, by
 * taking much longer over them than Blender does. Run it after building them; what is packed already is left alone, so
 * nothing is ever packed twice. The gloves stay as they are: without their finest grain they are no longer leather.
 *
 *   EKON_GLB_TOOLS_DIR=<folder with node_modules/sharp> node scripts/pack-table-pictures.mjs [name.webp ...]
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODELS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets', 'models');
const sharp = createRequire(path.join(process.env.EKON_GLB_TOOLS_DIR || '/tmp/ekon-glb-tools', 'package.json'))('sharp');
const MARK = 'packed for EKON';

const named = process.argv.slice(2);
const files = named.length > 0 ? named : fs.readdirSync(MODELS).filter((name) => name.endsWith('.webp') && !name.includes('glove'));
let before = 0;
let after = 0;
for (const name of files) {
  const file = path.join(MODELS, name);
  const old = fs.readFileSync(file);
  before += old.length;
  const { exif } = await sharp(old).metadata();
  if (exif?.includes(MARK)) {
    after += old.length;
    continue;
  }
  const packed = await sharp(old)
    .webp({ quality: 80, effort: 6, smartSubsample: true })
    .withExif({ IFD0: { ImageDescription: MARK } })
    .toBuffer();
  if (packed.length < old.length) fs.writeFileSync(file, packed);
  after += Math.min(packed.length, old.length);
  console.log(name.padEnd(28), `${Math.round(old.length / 1024)} KB -> ${Math.round(packed.length / 1024)} KB`);
}
console.log(`${files.length} pictures: ${(before / 1e6).toFixed(2)} MB -> ${(after / 1e6).toFixed(2)} MB`);
