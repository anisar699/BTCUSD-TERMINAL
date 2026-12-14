import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const publicRoot = new URL('../public/', import.meta.url);

test('BTC install manifest keeps its identity and declares valid versioned launch icons', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', publicRoot), 'utf8'));
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, manifest.theme_color);
  const icons = manifest.icons.map(({sizes, purpose}) => sizes + ':' + purpose);
  for (const expected of ['192x192:any', '512x512:any', '512x512:maskable']) assert.ok(icons.includes(expected));
  for (const {src, sizes, type} of manifest.icons) {
    assert.equal(type, 'image/png');
    assert.match(src, /^\/icons\/btc-launch-(?:maskable-)?(?:192|512)\.png$/);
    const bytes = await readFile(new URL(src.slice(1), publicRoot));
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), sizes);
  }
});
