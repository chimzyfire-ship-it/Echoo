const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const exportsForTest = {};
vm.runInNewContext(
  ts.transpileModule(readFileSync(path.resolve(__dirname, '../src/services/trailer.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
  { exports: exportsForTest },
);
const { trailerDocument, trailerId, trailerError, TRAILER_ORIGIN } = exportsForTest;

test('trailer input rejects URLs and script injection; valid IDs retain fullscreen and inline playback', () => {
  for (const input of [null, '', 'https://youtube.com/watch?v=67vbA5ZJdKQ', "';alert(1);//", '<script>']) {
    assert.equal(trailerId(input), null);
    assert.equal(trailerDocument(input), null);
  }
  const html = trailerDocument('67vbA5ZJdKQ');
  assert.ok(html.includes('strict-origin-when-cross-origin'));
  assert.ok(html.includes(TRAILER_ORIGIN));
});

test('embedded player reports readiness and failures and pauses when hidden', () => {
  const html = trailerDocument('67vbA5ZJdKQ');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const messages = [];
  let config;
  let hidden;
  let pauses = 0;
  const context = {
    window: { ReactNativeWebView: { postMessage: (data) => messages.push(JSON.parse(data)) } },
    document: {
      hidden: false,
      addEventListener: (_name, cb) => {
        hidden = cb;
      },
    },
    YT: {
      Player: function (_id, options) {
        config = options;
        return { pauseVideo: () => pauses++ };
      },
    },
  };
  vm.createContext(context);
  vm.runInContext(script, context);
  context.onYouTubeIframeAPIReady();
  assert.equal(config.playerVars.playsinline, 1);
  assert.equal(config.playerVars.fs, 1);
  assert.equal(config.playerVars.controls, 1);
  assert.equal(config.playerVars.autoplay, undefined);
  config.events.onReady();
  config.events.onError({ data: 150 });
  assert.equal(messages[0].type, 'ready');
  assert.equal(messages[1].code, 150);
  hidden();
  assert.equal(pauses, 0);
  context.document.hidden = true;
  hidden();
  assert.equal(pauses, 1);
  context.pauseTrailer();
  assert.equal(pauses, 2);
  assert.match(trailerError(150), /unavailable/);
  assert.match(trailerError('network'), /connection/);
});
