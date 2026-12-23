// Run with node tests/comparison-browser.cjs [path-to-standalone-html].
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function check(p) {
  const coverage = await p.evaluate(() => {
    const counts = {words: W.length, senses: 0, pairs: 0, synonyms: 0, clips: 0};
    const fail = why => {throw new Error(W[state.at].w + ': ' + why)};
    if (Object.keys(wordContrasts).length !== W.length) fail('dictionary size');
    for (const [i, word] of W.entries()) {
      state.at = i;
      const n = meanings[word.w]?.length || 1;
      if (Object.keys(wordContrasts[word.w]).length !== n) fail('sense count');
      for (let part = 0; part < n; ++part) {
        chosenUsage = {i, part, slot: -1};
        const card = activeCard();
        const data = wordContrasts[word.w][card.p + ' ' + card.z];
        if (!data?.choices.length) fail('missing sense ' + part);
        const names = new Set([word.w]);
        const html = renderComparison(card);
        if (!html.includes('lang="en-US">' + esc(word.w) + '</strong>')) fail('source');
        counts.senses++;
        if (data.choices.some(item => !item.related)) counts.synonyms++;
        for (const row of data.choices) {
          if (!row.word || !row.usage || names.has(row.word)) fail(row.word);
          names.add(row.word);
          if (row.phrase && !row.phrase.toLowerCase().split(/[^a-z-]+/).includes(row.word.toLowerCase().split(' ')[0]))
            fail('mismatched phrase for ' + row.word);
          if (!html.includes(esc(row.usage))) fail('missing distinction');
          const sound = comparisonAudio(row.word, card.p);
          if (sound && (!B[sound.a] || !sound.k)) fail('audio ' + row.word);
          if (sound) counts.clips++;
          counts.pairs++;
        }
      }
    }
    chosenUsage = null;
    return counts;
  });
  assert.equal(coverage.words, 3000);
  assert.equal(coverage.senses, 3903);
  console.log(coverage);

  const show = word => p.evaluate(name => {
    stop();
    state.at = W.findIndex(item => item.w === name);
    example = 0; hidden = ''; chosenUsage = null; study();
  }, word);
  const panel = p.locator('.contrast-card');
  const words = () => panel.locator('strong').allTextContents();
  await show('share');
  await p.click('.usage[data-v="1"]');
  assert.deepEqual(await words(), ['share', 'portion', 'part']);
  await p.click('.usage[data-v="0"]');
  assert.deepEqual(await words(), ['share', 'split', 'tell']);
  await p.click('[data-x="form"][data-v="2"]');
  assert.equal(await p.locator('.banner h2').textContent(), 'shared');
  assert.deepEqual(await words(), ['share', 'split', 'tell']);
  await show('lie');
  await p.click('.usage[data-v="1"]');
  assert.ok((await words()).includes('mislead'));
  await show('found');
  await p.click('.usage[data-v="0"]');
  await p.click('[data-x="form"][data-v="0"]');
  assert.equal((await words())[0], 'find');
  await show('record');
  const clip = () => panel.locator('[data-x="contrast"]').first().getAttribute('data-v');
  const noun = await clip();
  await p.click('.usage[data-v="1"]');
  assert.notEqual(await clip(), noun);

  await show('probably');
  assert.deepEqual(await words(), ['probably', 'maybe', 'likely', 'perhaps']);
  const layout = () => p.evaluate(() =>
    ['.wordcard', '.eg', '.contrast-card', '.status'].map(selector => {
      const r = document.querySelector(selector).getBoundingClientRect();
      return [r.left, r.top + scrollY, r.width, r.height];
    }));
  for (const width of [1849, 1440, 1366, 1280, 1240, 1239, 1024, 811, 810, 390, 320]) {
    await p.setViewportSize({width, height: 980});
    // The existing title fitter runs in the resize event before the next paint.
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const before = await layout();
    const [main,, rail] = before;
    assert.ok(rail[0] + rail[2] <= width && rail[0] >= 0, 'outside viewport ' + width);
    if (width >= 1240) {
      assert.equal(rail[1], main[1]);
      assert.ok(rail[0] > main[0] + main[2]);
    } else assert.ok(rail[1] > main[1] + main[3]);
    for (const field of ['def', 'en', 'zh']) {
      await p.locator('.eye-btn[data-v="' + field + '"]').click();
      assert.equal(await panel.locator('strong').first().isVisible(), field !== 'def');
      assert.equal(await panel.locator('.contrast-phrase span').first().isVisible(), field === 'zh');
      assert.deepEqual(await layout(), before, 'movement ' + width + ' ' + field);
    }
    await p.locator('.eye-btn[data-v="def"]').click();
    await panel.locator('.contrast-reveal').click();
    assert.deepEqual(await layout(), before);
  }
  await p.evaluate(() => { state.speed = .85; state.sentenceSpeed = .65; state.repeat = 1; });
  const progress = await p.evaluate(() => snapshot());
  await panel.getByRole('button', {name:'听 maybe', exact:true}).click();
  await p.waitForFunction(() => player.currentTime > 0 && !player.paused);
  assert.ok(await p.evaluate(() => clipNow === W.find(row => row.w === 'maybe').a && player.playbackRate === .85));
  assert.equal(await p.evaluate(() => snapshot()), progress);
  await p.locator('.read-line').click();
  await p.waitForFunction(() => player.currentTime > 0 && !player.paused && player.playbackRate === .65);
  await show('Monday');
  assert.match(await panel.locator('h2').textContent(), /易混词/);
  console.log('Senses, forms, masks, responsive layout, clip playback and progress OK');
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on('pageerror', err => errors.push(err.message));
    await p.route(/^https?:/, route => route.abort());
    p.setDefaultTimeout(6000);
    const file = process.argv[2] || path.resolve(__dirname, '../docs/words/index.html');
    await p.goto(pathToFileURL(file).href, {timeout:30000});
    await check(p);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => {console.error(err); process.exitCode = 1});
