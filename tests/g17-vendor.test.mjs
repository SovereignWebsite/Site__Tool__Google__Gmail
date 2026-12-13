// G28: the vendored G17 v0.7.0 is the released folder byte for byte. Run: node tests/g17-vendor.test.mjs
// The manifest is pinned here by its sha256 (from Site__Tool__Google__Appdata site/api/v0/v0.7/v0.7.0/manifest.json),
// and every file must match the manifest's sha256, size and SRI. A changed or extra file fails.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = fileURLToPath(new URL('../site/app/vendor/g17/v0.7.0/', import.meta.url));
const MANIFEST_SHA256 = '73068da2355a8d8003c0af7fe52f6eb15d0000b595734f079cf64588dc2dfc22';
const raw = readFileSync(join(DIR, 'manifest.json'));
assert.equal(createHash('sha256').update(raw).digest('hex'), MANIFEST_SHA256, 'manifest.json is the pinned one');
const m = JSON.parse(raw);
assert.equal(m.version, 'v0.7.0');
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const onDisk = walk(DIR).map((f) => relative(DIR, f)).filter((p) => p !== 'manifest.json').sort();
assert.deepEqual(onDisk, m.files.map((f) => f.path).sort(), 'the same files as the manifest, no more');
for (const f of m.files) {
  const b = readFileSync(join(DIR, f.path));
  assert.equal(b.length, f.size, f.path);
  assert.equal(createHash('sha256').update(b).digest('hex'), f.sha256, f.path);
  assert.equal('sha384-' + createHash('sha384').update(b).digest('base64'), f.integrity, f.path);
}
console.log('g17 vendor test passed');
