const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto, createHmac } = require('node:crypto');
const ts = require('typescript');

function loadSigner(publicUrl) {
  const filename = path.resolve(__dirname, '../../supabase/functions/explore-search/index.ts');
  const source = readFileSync(filename, 'utf8') + '\nexport { signedPhotoUrl };';
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(js, {
    exports, URL, TextEncoder, crypto: webcrypto, btoa,
    Deno: { serve() {}, env: { get: name => ({ SUPABASE_URL: publicUrl, PLACE_MEDIA_SIGNING_SECRET: 'test-secret' })[name] } },
    require: () => ({ cleanDiscoveryText: (value, max = 180) => String(value || '').trim().slice(0, max) }),
  });
  return exports.signedPhotoUrl;
}

test('discovery media uses the public HTTPS endpoint despite an HTTP edge request', async () => {
  const signer = loadSigner('https://project.supabase.co');
  for (const requestUrl of ['http://project.supabase.co/explore-search', 'http://localhost:9000/explore-search']) {
    const result = new URL(await signer(new Request(requestUrl), 'places/test/photos/photo-reference'));
    assert.equal(result.origin, 'https://project.supabase.co');
    assert.equal(result.pathname, '/functions/v1/place-photo');
    const token = result.searchParams.get('token');
    const payload = JSON.parse(Buffer.from(token, 'base64url').toString());
    assert.equal(payload.photoName, 'places/test/photos/photo-reference');
    assert.ok(payload.expiresAt > Date.now());
    assert.ok(payload.expiresAt <= Date.now() + 600000);
    assert.equal(result.searchParams.get('signature'), createHmac('sha256', 'test-secret').update(token).digest('hex'));
  }
});

test('missing public configuration does not leak an internal image URL', async () => {
  assert.equal(await loadSigner(undefined)(new Request('http://localhost:9000'), 'places/test/photos/reference'), null);
});

test('an expired photo is rejected before provider access, then a fresh URL loads', async () => {
  const signer = loadSigner('https://project.supabase.co');
  const url = await signer(new Request('https://example.invalid'), 'places/test/photos/cover');
  let now = Date.now(), requests = 0, handler;
  const file = path.resolve(__dirname, '../../supabase/functions/place-photo/index.ts');
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(js, {
    exports: {}, URL, Response, TextEncoder, atob, crypto: webcrypto, Date: { now: () => now },
    Deno: { serve(fn) { handler = fn; }, env: { get: () => 'test-secret' } },
    require: () => ({ CORS_HEADERS: {}, jsonResponse: (body, status) => Response.json(body, { status }) }),
    fetch: async () => { requests++; return Response.redirect('https://images.example.invalid/cover'); },
  });
  now += 601000;
  assert.equal((await handler(new Request(url))).status, 403);
  assert.equal(requests, 0);
  const fresh = await signer(new Request('https://example.invalid'), 'places/test/photos/replacement');
  now = Date.now();
  assert.equal((await handler(new Request(fresh))).status, 302);
  assert.equal(requests, 1);
});

test('the client renews a failed signed image only once and only for its own venue', async () => {
  const file = path.resolve(__dirname, '../src/components/use-discovery-image.ts');
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let failed, query, data;
  const exports = {};
  vm.runInNewContext(js, {
    exports, require: () => ({
      useState: () => [failed, url => { failed = url; }],
      useQuery: options => { query = options; return { data }; },
      edgeRequest: async (name, { body }) => {
        assert.equal(name, 'explore-search');
        assert.equal(body.photoCards[0].googlePlaceId, 'venue');
        return { photos: [{ key: 'other', image: { url: 'wrong' } }, { key: 'google:venue', image: { url: 'new' } }] };
      },
    }),
  });
  const render = () => exports.useDiscoveryImage({ id: 'google:venue', image: { source: 'google_places', url: 'old' } });
  const first = render();
  assert.equal(query.enabled, false);
  first.fail('old');
  assert.equal(render().image, null);
  assert.equal(query.enabled, true);
  data = await query.queryFn({});
  assert.equal(render().image.url, 'new');
  render().fail('new');
  assert.equal(render().image, null);
  assert.equal(query.enabled, false);

  failed = data = undefined;
  const gallery = () => exports.useDiscoveryImage({
    id:'gallery',image:{source:'google_places',url:'original'},gallery:[{url:'backup'}],
  });
  gallery().fail('original');
  assert.equal(gallery().image.url,'backup');
  assert.equal(query.enabled,false);
});
