const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const steps = {};
const source = (file) => readFileSync(path.join(__dirname, '..', file), 'utf8');
const js = ts.transpileModule(source('src/components/first-use/steps.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
new Function('exports', js)(steps);
test('chapters resume on tabs, never on auth, consent or purchase screens', () => {
  for (const lens of [false, true]) {
    const tour = steps.tourFor(lens);
    assert.equal(tour[0].target, 'city');
    assert.equal(tour.at(-1).target, 'home');
    assert.equal(new Set(tour.map(s => s.target)).size, tour.length);
    assert.equal(tour.some(s => s.target === 'mood'), !lens);
    assert.equal(steps.chapters.length, 8);
    steps.chapters.forEach((_, i) => assert.equal(tour.find(s => s.chapter === i).screen, '(tabs)'));
    for (const step of tour) assert.doesNotMatch(step.screen, /auth|onboarding|subscription|legal/);
  }
  assert.match(source('app/_layout.tsx'), /profile\?\.completedAt && subscription.access\?\.active/);
  assert.match(source('app/(tabs)/profile.tsx'), /onPress=\{tour\?\.replay\}/);
});
test('spotlight stays inside the window with room for captions above or below', () => {
  for (const [w,h,top,bottom] of [[320,568,20,0],[390,844,59,34],[812,375,0,21],[768,1024,24,20]]) {
    for (const y of [top, h/2 - 24, h - bottom - 52]) {
      const { hole, card } = steps.placement({x: 2, y, width: 20, height: 22},w,h,top,bottom);
      assert.ok(hole.left >= 0 && hole.left + hole.width <= w && hole.width >= 44 && hole.height >= 44);
      const cardTop = card.top ?? h - card.bottom - card.maxHeight;
      assert.ok(cardTop >= top && cardTop + card.maxHeight <= h - bottom);
      assert.ok(cardTop >= hole.top + hole.height || cardTop + card.maxHeight <= hole.top);
    }
  }
});
