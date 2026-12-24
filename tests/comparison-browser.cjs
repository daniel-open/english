// Run with node tests/comparison-browser.cjs [path-to-standalone-html].
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function check(p) {
  const {catalog} = await import('../src/catalog.mjs');
  const coverage = await p.evaluate(() => {
    const counts = {words: W.length, groups:T.length, examples:E.length, multiple:0, senses: 0, pairs: 0, synonyms: 0, clips: 0};
    const fail = why => {throw new Error(W[state.at].w + ': ' + why)};
    if (Object.keys(wordContrasts).length !== W.length) fail('dictionary size');
    if (Object.keys(usageNotes).length !== W.length) fail('usage dictionary size');
    const guide = document.createElement('div'), contrasts = new Set();
    counts.guides = counts.contrasts = counts.tips = 0;
    for (const [i, word] of W.entries()) {
      state.at = i;
      const n = meanings[word.w]?.length || 1;
      if (Object.keys(wordContrasts[word.w]).length !== n) fail('sense count');
      if (Object.keys(usageNotes[word.w]).length !== n) fail('sense guidance count');
      for (let part = 0; part < n; ++part) {
        chosenUsage = {i, part, slot: -1};
        const card = activeCard();
        const data = wordContrasts[word.w][card.p + ' ' + card.z];
        if (!data?.choices.length) fail('missing sense ' + part);
        const names = new Set([word.w]);
        const html = renderComparison(card);
        if (!html.includes('lang="en-US">' + esc(word.w) + '</strong>')) fail('source');
        if ((html.match(/class="contrast-lens"/g) || []).length !== 1) fail('comparison highlight');
        if ((html.match(/data-x="compare-open"/g) || []).length !== data.choices.length || /<a[\s>]/.test(html)) fail('internal links');
        const usage = usageNotes[word.w][card.p+' '+card.z];
        guide.innerHTML = usageGuide(card);
        const pairs = guide.querySelectorAll('.usage-pair');
        if (pairs.length !== data.choices.length || Object.keys(usage.pairs).length !== pairs.length)
          fail('missing comparison for '+card.z);
        for (const [j, {word: peer}] of data.choices.entries()) {
          const values = Array.from(pairs[j].querySelectorAll('dt,.usage-cue'), el => el.textContent);
          const examples = pairs[j].querySelectorAll('.usage-reading');
          if (examples.length !== 2) fail('missing context for '+peer);
          for (const example of examples) {
            for (const selector of ['.usage-en','.usage-zh','.usage-context'])
              if (!example.querySelector(selector)?.textContent.trim()) fail('incomplete example');
            const clip = Number(example.querySelector('[data-x=line]').dataset.v);
            if (!B[clip] || !sentenceClips.has(clip)) fail('missing sentence recording');
          }
          const expected = usage.pairs[peer];
          if (values.length !== 4 || values.some((v, k) => !v.trim() || /undefined|[|*<>_]/.test(v) || v !== expected?.[k]))
            fail('invalid or out of order usage for '+peer);
          if (values[0] === values[2] || values[1] === values[3]) fail('no distinction for '+peer);
          contrasts.add(JSON.stringify([values.slice(0,2),values.slice(2)].sort()));
        }
        if (usage.tip) {
          if (guide.querySelector('.usage-tip')?.textContent !== usage.tip) fail('missing context');
          counts.tips++;
        }
        counts.guides++;
        const labels = card.z.split(/、(?![^（]*）)/);
        const set = illustratedMeanings(card);
        if (labels.length > 1) {
          if (!set || labels.length !== set.ids.length || new Set(set.ids.map(id=>E[id][0])).size!==labels.length) fail('missing examples '+card.z);
          if (set.ids.some(id=>!card.e.includes(id))) fail('example attached to wrong sense');
          counts.multiple++;
        }
        if (!card.e.length || !B[card.a] || !card.k) fail('incomplete card');
        for (const id of card.e) {
          const [en,zh,clip] = E[id];
          if (!en || !zh || !B[clip] || !scenes[id][0] || !soundMap[id]) fail('incomplete example');
        }
        if (card.list?.some(([term,kk,clip,id])=>!term||!kk||!B[clip]||!E[id])) fail('incomplete form');
        const examples = sentence(card,0);
        if (examples.includes('>undefined<') || (examples.match(/class="sample"/g)||[]).length < labels.length) fail('example display');
        counts.senses++;
        if (data.choices.some(item => !item.related)) counts.synonyms++;
        for (const row of data.choices) {
          if (!row.word || !row.usage || names.has(row.word)) fail(row.word);
          names.add(row.word);
          if (row.phrase && !row.phrase.toLowerCase().split(/[^a-z-]+/).includes(row.word.toLowerCase().split(' ')[0]))
            fail('mismatched phrase for ' + row.word);
          if (!html.includes(esc(row.usage))) fail('missing distinction');
          const target = comparisonTarget(row.word, row.part || card.p, row.sense);
          if (!target || W[target.i].w!==row.word || !html.includes('data-x="compare-open" data-v="'+target.i+'"')) fail('unreachable '+row.word);
          if ((row.sense || meanings[row.word]?.length > 1) && target.part < 0) fail('wrong meaning for '+row.word);
          const sound = comparisonAudio(row.word, row.part || card.p, row.sense);
          if (sound && (!B[sound.a] || !sound.k)) fail('audio ' + row.word);
          if (sound) counts.clips++;
          counts.pairs++;
        }
      }
    }
    chosenUsage = null;
    counts.contrasts = contrasts.size;
    return counts;
  });
  assert.equal(coverage.words, catalog.words);
  assert.equal(coverage.groups, catalog.groups);
  assert.equal(coverage.examples, catalog.examples);
  assert.equal(coverage.clips, coverage.pairs);
  assert.equal(coverage.guides, coverage.senses);
  assert.ok(coverage.contrasts >= 3654 && coverage.tips >= 215);
  assert.ok(coverage.multiple >= 1488);
  console.log(coverage);

  const show = word => p.evaluate(name => {
    stop();
    state.at = W.findIndex(item => item.w === name);
    example = 0; hidden = ''; chosenUsage = null; study();
  }, word);
  const panel = p.locator('.contrast-card');
  const words = () => panel.locator('strong').allTextContents();
  const guide = p.locator('.study-side .notes-panel + .usage-guide');
  const phrases = () => guide.locator('.usage-pair dt').allTextContents();
  const rows = panel.locator('.contrast-entry');
  const positions = (items = rows) => items.evaluateAll(items => items.map(el => {
    const r = el.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height];
  }));
  async function checkLens(index, entry = '.contrast-entry', glass = '.contrast-lens') {
    await p.waitForFunction(([i, selector, frame]) => {
      const el = document.querySelectorAll(selector)[i], lens = el.querySelector(frame);
      if (!lens || lens.getAnimations().length) return false;
      const r = el.getBoundingClientRect(), l = lens.getBoundingClientRect();
      return ['left','top','width','height'].every(key => Math.abs(r[key]-l[key]) < 1);
    }, [index, entry, glass]);
  }
  await show('else');
  await panel.scrollIntoViewIfNeeded();
  await panel.locator('h2').hover();
  await checkLens(0);
  const initial = await positions(), saved = await p.evaluate(() => snapshot());
  await panel.locator('.contrast-link').hover();
  await p.waitForFunction(() => {
    const y = document.querySelector('.contrast-lens').getBoundingClientRect().top;
    const [first, second] = document.querySelectorAll('.contrast-entry');
    return y > first.getBoundingClientRect().top && y < second.getBoundingClientRect().top;
  });
  await checkLens(1);
  await rows.nth(1).locator('p').first().hover();
  await checkLens(1);
  await panel.locator('h2').hover();
  await checkLens(0);
  assert.deepEqual(await positions(), initial, 'the glass moves without shifting the entries');
  assert.equal(await p.evaluate(() => snapshot()), saved);
  await show('reach');
  const open = name => panel.getByRole('button', {name:'查看 '+name+' 完整词卡',exact:true}).click();
  const goBack = () => p.locator('.comparison-back').click();
  const title = () => p.locator('.banner h2').textContent();
  const prompts = () => p.locator('.content > .eg > .sample .quote strong').allTextContents();
  assert.deepEqual(await phrases(), ['reach the station','arrive at the station']);
  assert.match(await guide.textContent(), /够不到/);
  assert.deepEqual((await p.locator('.sense-title').allTextContents()).slice(0,2),['到达','够到']);
  const lines = ['Drive along this road until you reach the river.',"I can't reach the top shelf."];
  assert.deepEqual(await prompts(), [lines[0]]);
  await p.click('[data-sense=pick][data-value="1"]');
  assert.deepEqual(await prompts(), [lines[1]]);
  await p.evaluate(() => {
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}});
  });
  await p.locator('.content > .eg .copy-line').click();
  assert.equal(await p.evaluate(()=>window.copied),lines[1]);
  await p.selectOption('#sentenceSpeed','0.6');
  await p.locator('.content > .eg .read-line').click();
  await p.waitForFunction(()=>player.currentTime>0 && player.playbackRate===.6 && !player.paused);
  assert.ok(await p.locator('.content > .eg .read-line').evaluate(b=>b.classList.contains('playing')));
  const start = await p.evaluate(()=>snapshot());
  await panel.getByRole('button',{name:'听 arrive',exact:true}).click();
  await p.waitForFunction(()=>player.currentTime>0 && player.playbackRate===state.speed && !player.paused);
  assert.equal(await title(),'reach');
  await p.locator('.sample .coach').first().evaluate(el=>{el.open=true});
  await open('arrive');
  assert.equal(await title(),'arrive');
  assert.deepEqual(await phrases(),['arrive at the station','reach the station']);
  assert.equal(await p.locator('.verb-forms button').count(),5);
  assert.match((await prompts())[0],/arrive at the airport/);
  await p.click('.sense-examples > summary');
  assert.ok(await p.locator('.sense-examples > .eg').first().isVisible());
  const second=await prompts();
  await open('reach');
  await goBack();
  assert.deepEqual(await prompts(),second);
  assert.ok(await p.locator('.sense-examples > .eg').first().isVisible());
  await p.keyboard.press('Escape');
  assert.equal(await title(),'reach');
  assert.ok(await p.locator('.sample .coach').first().evaluate(el=>el.open));
  assert.deepEqual(await prompts(),[lines[1]]);
  assert.equal(await p.evaluate(()=>snapshot()),start);
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('.usage[data-v="1"]');
  assert.equal(await p.locator('.content > .eg > .sample').count(),1);
  assert.match((await prompts())[0],/out of reach/i);
  assert.deepEqual(await phrases(),['within reach','within range']);
  await show('such');
  await open('so');
  assert.match(await p.locator('.usage[aria-pressed=true]').textContent(),/adv.*这么/);
  await goBack();
  await show('lay');
  await open('lie');
  assert.match(await p.locator('.usage[aria-pressed=true]').textContent(),/躺/);
  await goBack();
  await show('suspect');
  assert.match(await guide.textContent(),/I suspect it's true.*I doubt it's true/);
  await show('want');
  await open('would like');
  assert.equal(await title(),'would like');
  assert.equal(await p.locator('.quote mark').count(),2);
  assert.ok(await p.locator('.eg .scene').isVisible());
  await goBack();
  await show('speed');
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('.usage[data-v="1"]');
  await open('accelerate');
  assert.equal(await title(),'accelerate');
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('[data-x="form"][data-v="2"]');
  assert.equal(await title(),'accelerated');
  await goBack();
  assert.equal(await title(),'speed');
  assert.deepEqual(await words(), ['speed','accelerate']);
  await show('checkout');
  await open('register');
  assert.equal(await p.locator('.usage[aria-pressed=true]').textContent(),'n.收银机');
  assert.deepEqual(await prompts(),['Please pay at the register.']);
  await goBack();
  await show('establish');
  await open('found');
  assert.equal(await p.locator('.usage[aria-pressed=true]').textContent(),'v.创立、建立');
  await goBack();
  await show('young');
  await open('youthful');
  const remainder = catalog.words%10||10;
  assert.equal(await p.locator('.list .wr').count(),remainder);
  assert.ok(await p.locator('.list [data-x="ng"]').isDisabled());
  await p.click('.list [data-x="groups"]');
  assert.equal(await p.locator('#grange option').count(),Math.ceil(catalog.groups/20));
  assert.equal(await p.locator('.gp').count(),catalog.groups%20||20);
  assert.equal(await p.locator('.gp .bar span').last().textContent(),'0/'+remainder);
  await p.locator('.gp').last().click();
  assert.equal(await p.locator('.comparison-back').count(),0);
  assert.equal(await p.evaluate(()=>bookmark),(catalog.groups-1)*10);
  await p.locator('.wlist .wbtn').last().click();
  await p.locator('[data-x="rate"][data-v="k"]').click();
  assert.equal(await p.evaluate(()=>state.h[W.length-1]?.s),'k');
  await p.evaluate(()=>{stop();closeModal();state.cover='';state.hidden=false});
  await show('share');
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('.usage[data-v="1"]');
  assert.deepEqual(await words(), ['share', 'portion', 'part']);
  assert.match(await guide.textContent(), /This is your share/);
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('.usage[data-v="0"]');
  assert.deepEqual(await words(), ['share', 'split', 'tell']);
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('[data-x="form"][data-v="2"]');
  assert.equal(await p.locator('.banner h2').textContent(), 'shared');
  assert.equal((await phrases())[0], 'share a pizza');
  assert.doesNotMatch(await guide.textContent(), /This is your share/);
  assert.deepEqual(await words(), ['share', 'split', 'tell']);
  await show('lie');
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('.usage[data-v="1"]');
  assert.ok((await words()).includes('mislead'));
  await show('found');
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('.usage[data-v="0"]');
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('[data-x="form"][data-v="0"]');
  assert.equal((await words())[0], 'find');
  assert.match((await phrases())[0], /find/);
  await show('record');
  const clip = () => panel.locator('[data-x="contrast"]').first().getAttribute('data-v');
  const noun = await clip();
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('.usage[data-v="1"]');
  assert.notEqual(await clip(), noun);

  await show('probably');
  assert.deepEqual(await words(), ['probably', 'maybe', 'likely', 'perhaps']);
  await rows.nth(1).hover();
  await rows.nth(3).hover();
  await rows.nth(2).hover();
  await checkLens(2);
  await p.mouse.move(1,1);
  await checkLens(0);
  const layout = () => p.evaluate(() =>
    ['.wordcard', '.eg', '.contrast-card', '.status', '.notes-panel', '.usage-guide', '.study-left .list'].map(selector => {
      const r = document.querySelector(selector).getBoundingClientRect();
      return [r.left, r.top + scrollY, r.width, r.height];
    }));
  // Compare every panel and the actual scroll offset across the click itself.
  async function stableClick(button, reason) {
    await button.scrollIntoViewIfNeeded();
    const before = await layout(), y = await p.evaluate(() => scrollY);
    await button.click();
    assert.equal(await p.evaluate(() => scrollY), y, 'scroll '+reason);
    assert.deepEqual(await layout(),before, 'movement '+reason);
  }
  for (const width of [1849, 1650, 1500, 1499, 1440, 1366, 1280, 1240, 1239, 1150, 1149, 1024, 811, 810, 390, 320]) {
    await p.setViewportSize({width, height: 980});
    // The existing title fitter runs in the resize event before the next paint.
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const before = await layout();
    const [main,, rail,, notes, usage, group] = before;
    assert.equal(usage[0], notes[0], 'guide aligned with notes at '+width);
    assert.equal(usage[2], notes[2], 'guide fits the same column at '+width);
    assert.ok(usage[1] > notes[1] + notes[3], 'guide below notes at '+width);
    assert.equal(await p.locator('.wordcard .usage-guide').count(),0);
    assert.equal(rail[0], group[0], 'same left edge '+width);
    assert.equal(rail[2], group[2], 'same column width '+width);
    assert.ok(rail[1] > group[1] + group[3], 'comparison below word group '+width);
    assert.ok(rail[0] + rail[2] <= width && rail[0] >= 0, 'outside viewport ' + width);
    if (width > 810) {
      assert.equal(group[1], main[1], 'word group at top '+width);
      assert.ok(rail[0]+rail[2] < main[0], 'compare at left '+width);
    } else assert.ok(group[1] > main[1] + main[3], 'mobile word card first '+width);
    assert.ok(notes[0] + notes[2] <= width && notes[0] >= 0);
    if (width >= 1150) assert.ok(notes[0] > main[0] + main[2], 'notes on right '+width);
    else assert.ok(notes[1] > main[1] + main[3]);
    for (const field of ['def', 'en', 'zh']) {
      await stableClick(p.locator('.eye-btn[data-v="' + field + '"]').first(),width+' '+field);
      assert.equal(await panel.locator('strong').first().isVisible(), field !== 'def');
      assert.equal(await guide.isVisible(),field !== 'def');
      assert.equal(await guide.locator('dt span').first().isVisible(),field === 'zh');
      assert.equal(await guide.locator('dd span').first().isVisible(),field === 'en');
      assert.equal(await guide.locator('.usage-tip').isVisible(),false);
      assert.equal(await panel.locator('.contrast-phrase span').first().isVisible(), field === 'zh');
    }
    await stableClick(p.locator('.eye-btn[data-v="def"]'),width+' conceal');
    await stableClick(panel.locator('.contrast-reveal'),width+' reveal');
  }
  await p.evaluate(() => { state.speed = .85; state.sentenceSpeed = .65; state.repeat = 1; });
  const progress = await p.evaluate(() => snapshot());
  await panel.getByRole('button', {name:'听 maybe', exact:true}).click();
  await p.waitForFunction(() => player.currentTime > 0 && !player.paused);
  assert.ok(await p.evaluate(() => clipNow === W.find(row => row.w === 'maybe').a && player.playbackRate === .85));
  assert.equal(await p.evaluate(() => snapshot()), progress);
  await p.locator('.content > .eg .read-line').click();
  await p.waitForFunction(() => player.currentTime > 0 && !player.paused && player.playbackRate === .65);
  await show('reach');
  for (const width of [1440,390,320]) {
    await p.setViewportSize({width,height:900});
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    for (const field of ['def','zh','en','en']) {
      await stableClick(p.locator('.eye-btn[data-v="'+field+'"]').last(),'multisense '+field+' '+width);
    }
    await open('arrive');
    assert.equal(await title(),'arrive');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await goBack();
    assert.deepEqual(await prompts(),[lines[0]]);
  }
  await show('general');
  assert.match(await guide.innerText(), /上课不能用手机/);
  const scene = guide.locator('.usage-reading').first();
  assert.match(await scene.innerText(), /As a general rule/);
  await scene.locator('[data-x=copy-usage]').click();
  assert.equal(await p.evaluate(()=>window.copied),await scene.locator('.usage-en').textContent());
  await guide.locator('#usage-speed').selectOption('0.65');
  assert.equal(await p.locator('#sentenceSpeed').inputValue(),'0.65');
  await scene.locator('[data-x=line]').click();
  await p.waitForFunction(()=>player.currentTime>0 && !player.paused && player.playbackRate===.65);
  await p.selectOption('#sentenceSpeed','0.7');
  assert.equal(await guide.locator('#usage-speed').inputValue(),'0.7');
  if(!await p.locator('.sense-legacy[open]').count())await p.click('[data-sense=forms]');
  await p.click('.usage[data-v="1"]');
  assert.match(await guide.innerText(),/军衔/);
  assert.doesNotMatch(await guide.innerText(),/上课/);
  await show('social');
  await p.click('[data-note=usage]');
  assert.ok((await guide.boundingBox()).y < 160);
  await guide.locator('.usage-picker button').last().click();
  assert.equal(await guide.locator('article:visible').count(),1);
  assert.match(await guide.innerText(), /sociable person/);
  await open('communal');
  await goBack();
  assert.match(await guide.innerText(), /sociable person/);
  await show('Monday');
  assert.match(await panel.locator('h2').textContent(), /易混词/);
  await p.setViewportSize({width:1848,height:1050});
  await p.mouse.move(1,1);
  await show('social');
  const groupRows = p.locator('.wlist .wr');
  const wordLens = i => checkLens(i, '.wlist .wr', '.word-lens');
  await groupRows.first().scrollIntoViewIfNeeded();
  await wordLens(5);
  const original = await positions(groupRows), beforeHover = await p.evaluate(() => snapshot());
  await groupRows.nth(1).locator('.wbtn').hover();
  await p.waitForFunction(([top, bottom]) => {
    const y = document.querySelector('.word-lens').getBoundingClientRect().top;
    return top < y && y < bottom;
  }, [original[1][1], original[5][1]]);
  await wordLens(1);
  await groupRows.last().hover();
  await groupRows.nth(3).locator('.ic').hover();
  await wordLens(3);
  assert.equal(await p.locator('.word-lens').count(), 1);
  assert.equal(await title(), 'social');
  assert.deepEqual(await positions(groupRows), original);
  assert.equal(await p.evaluate(() => snapshot()), beforeHover);
  await p.mouse.move(1,1);
  await wordLens(5);
  await groupRows.nth(4).locator('.wbtn').click();
  assert.equal(await title(), 'reach');
  await groupRows.nth(8).hover();
  await wordLens(8);
  await p.mouse.move(1,1);
  await wordLens(4);
  await p.locator('.list [data-x=ng]').click();
  await wordLens(0);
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
