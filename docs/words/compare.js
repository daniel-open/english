// A lookup uses the existing lesson in browse mode. The progress snapshot
// still points at the study bookmark, including when following a second link.
const comparisonTrail = [];
let comparisonIndex;
function comparisonTarget(word, part, sense) {
  comparisonIndex ??= new Map(W.map((entry,i) => [entry.w, i]));
  const i = comparisonIndex.get(word);
  if (i === undefined) return null;
  const rows = meanings[word];
  const choice = rows?.findIndex(row => row[0] === part && (!sense || row[1] === sense)) ?? -1;
  return {i, part:choice, slot:-1};
}
function comparisonAudio(word, part, gloss) {
  const target = comparisonTarget(word, part, gloss);
  if (!target) return null;
  const match = W[target.i], rows = meanings[word];
  if (!rows) return match;
  const sense = rows[target.part];
  if (sense) return {w: word, k: sense[3], a: sense[4]};
  return match;
}

function comparisonName(word, part, name, sense) {
  if (!part) return name;
  const target = comparisonTarget(word, part, sense);
  if (!target) return name;
  return '<button type="button" class="contrast-link" ' + attr('compare-open',target.i) +
    ' data-choice="' + target.part + '" aria-label="查看 ' + esc(word) + ' 完整词卡">' + name + I('next') + '</button>';
}

function openComparison(i, part, search = '') {
  if (!W[i] || (state.at === i && !search)) return;
  const origin = activeCard();
  const found = search && senseUI.match(i,search);
  const target = found ? {i,part:found[3],slot:-1} : search ? lookupForm(i, search) : part >= 0 ? {i, part, slot:-1} : null;
  if (!found && state.at === i && (target ? target.part === origin.choice && target.slot === origin.slot
                               : !chosenUsage)) return;
  comparisonTrail.push({
    at:state.at, name:origin.w, meaning:senseUI.capture(), chosenUsage, example, review, looking, view, historyOne,
    y:search ? window.scrollY : Number(document.querySelector('.contrast-card')?.dataset.fromY ?? window.scrollY),
    dest:i, fromSearch:!!search,
    usage:document.querySelector('.usage-picker [aria-pressed=true]')?.dataset.pair,
    open:[...document.querySelectorAll('.wordcard details')].map(el => el.open)
  });
  historyOne = null;
  looking = true;
  senseUI.search(i,search);
  openWord(i, false, false, target);
  if (!search) document.querySelector('.return-strip').scrollIntoView({block:'start', behavior:'instant'});
  else window.scrollTo({top:0, behavior:'instant'});
  document.querySelector('.comparison-back').focus({preventScroll:true});
}

function comparisonBackButton() {
  const origin = comparisonTrail.at(-1);
  if (!origin) return '';
  const start = comparisonTrail[0];
  const home = comparisonTrail.length > 1
    ? '<button type="button" class="comparison-home" data-x="compare-home">回到起点 ' + esc(start.name) + '</button>'
    : '<span>第 ' + pad(group(origin.at)+1,3) + ' 组</span>';
  return '<div class="return-strip"><button type="button" class="comparison-back" data-x="compare-back">' +
    I('prev') + '返回 ' + esc(origin.name) + '</button>' + home + '</div>';
}

function returnToComparison(first=false) {
  const origin = first ? comparisonTrail.splice(0)[0] : comparisonTrail.pop();
  if (!origin) return;
  stop();
  state.at = origin.at;
  ({chosenUsage, example, review, looking, view, historyOne} = origin);
  hidden = coverName(state);
  senseUI.restore(origin.meaning);
  study();
  if (origin.usage) selectUsagePair(origin.usage);
  document.querySelectorAll('.wordcard details').forEach((el,i) => { el.open = !!origin.open[i]; });
  const focus = document.querySelector(origin.fromSearch ? '.banner h2' : '.contrast-link[data-v="' + origin.dest + '"]');
  if (origin.fromSearch) focus.tabIndex = -1;
  focus?.focus({preventScroll:true});
  window.scrollTo({top:origin.y, behavior:'instant'});
}

function contrastEntry(word, usage, phrase, sound, label, part, sense) {
  const name = '<strong lang="en-US">' + esc(word) + '</strong>';
  const lens = part ? '' : '<span class="contrast-lens" aria-hidden="true"></span>';
  const badge = label ? '<span class="contrast-tag">' + label + '</span>' : '';
  const playerButton = sound
    ? '<button type="button" class="ic" ' + attr('contrast', sound.a) +
      ' data-aud="contrast' + sound.a + '" aria-label="听 ' + esc(word) + '">' + I('sound') + '</button>'
    : '';
  const phonetic = sound ? '<small>[' + esc(sound.k) + ']</small>' : '';
  const pattern = phrase
    ? '<p class="contrast-phrase" lang="en-US">' + maskText('en', esc(phrase)) + '</p>'
    : '';
  return '<div class="contrast-entry"><div class="contrast-line"><div>' +
    comparisonName(word, part, name, sense) + phonetic + badge + '</div>' + playerButton + '</div><p>' + esc(usage) + '</p>' + pattern + lens + '</div>';
}

// Move just the glass. The pressed button (or current word) stays selected.
const lensLists = '.contrast-list, .wlist, .usages-list, .verb-forms';
const lensRows = '.contrast-entry, .wlist > .wr, .usages-list > button, .verb-forms > button';
function moveListLens(row) {
  const list = row.parentElement;
  let lens = list.querySelector('.contrast-lens, .word-lens, .choice-lens');
  if (!lens && row.matches('button')) {
    lens = document.createElement('span');
    lens.className = 'choice-lens';
    lens.setAttribute('aria-hidden','true');
    (list.querySelector('[aria-pressed=true]') || row).append(lens);
  }
  if (!lens || lens.parentElement === row) return;
  const from = lens.getBoundingClientRect();
  lens.getAnimations().forEach(animation => animation.cancel());
  row.append(lens);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = lens.getBoundingClientRect();
  // A wrapped row may change both position and size. Start at the current
  // painted bounds even if the previous move has not finished yet.
  lens.animate([
    {transform:'translate('+(from.left-to.left)+'px,'+(from.top-to.top)+'px)', width:from.width+'px', height:from.height+'px'},
    {transform:'translate(0,0)', width:to.width+'px', height:to.height+'px'}
  ], {duration:280, easing:'cubic-bezier(.2,.82,.22,1.04)'});
}

function trackListLens(event) {
  if (event.pointerType === 'touch') return;
  const list = event.target.closest(lensLists);
  if (!list) return;
  if (event.type === 'pointerout' || event.type === 'focusout') {
    if (list.contains(event.relatedTarget)) return;
    const current = list.querySelector(':scope > :is(.wr.sel,[aria-pressed=true],.contrast-entry:first-child)');
    const target = event.type === 'pointerout'
      ? current || list.querySelector(':focus-visible')?.closest(lensRows)
      : list.querySelector(':scope > :hover') || current;
    if (target) moveListLens(target);
    else list.querySelector('.choice-lens')?.remove();
  } else if (event.type === 'pointerover' || event.target.matches(':focus-visible')) {
    const row = event.target.closest(lensRows);
    if (row) moveListLens(row);
  }
}
for (const type of ['pointerover','pointerout','focusin','focusout']) {
  document.addEventListener(type, trackListLens);
}

function comparisonSense(card) {
  // The headwords left, rose and found also teach a different verb's past
  // tense. After switching away from that tense, compare the underlying verb.
  const source = card.senses?.[card.choice];
  if (source?.[6] > 0 && card.slot >= 0 && card.slot !== source[6]) {
    const parts = meanings[card.verb];
    const choice = parts?.findIndex(row => row[5] === card.verb) ?? -1;
    if (choice >= 0) {
      const [p, z] = parts[choice];
      return {w: card.verb, p, z, senses: parts, choice};
    }
  }
  return card;
}

function renderComparison(current) {
  if (typeof wordContrasts === 'undefined') return '';
  const card = comparisonSense(current);
  const source = card.senses?.[card.choice];
  const base = card.base || card.w;
  const item = wordContrasts[base]?.[card.p + ' ' + card.z];
  if (!item) return '';
  // Show dictionary forms side by side even when practising a conjugation.
  const sound = source ? { k: source[3], a: source[4] } : card;
  const hasSynonym = item.choices.some(choice => !choice.related);
  const title = hasSynonym ? '同义词辨析' : '易混词辨析';
  const icon = '<svg aria-hidden="true" class="s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h17l-4-4M21 17H4l4 4"/></svg>';
  const rows = item.choices.map(choice =>
    contrastEntry(choice.word, choice.usage, choice.phrase,
      comparisonAudio(choice.word, choice.part || card.p, choice.sense),
      hasSynonym && choice.related ? '易混' : '', choice.part || card.p, choice.sense)
  ).join('');
  return '<aside class="panel contrast-card" aria-label="词语辨析">' +
    '<div ' + maskAttrs('def') + '><h2>' + icon + title + '<span class="pos">' + esc(card.p) + '</span></h2>' +
    '<div class="contrast-list">' + contrastEntry(base, item.usage || card.z, item.phrase, sound, '') + rows + '</div></div>' +
    '<button type="button" class="contrast-reveal" ' + attr('hide','def') +
    ' aria-label="显示词义和辨析">' + I('eye') + '查看辨析</button></aside>';
}

// Mark embedded English as well as the two columns. Concealing either side
// keeps the original line breaks, including on narrow screens.
function usageText(text) {
  return text.split(/([A-Za-z]+(?:[ '’.-]+[A-Za-z]+)*)/g).map((part,i) =>
    i % 2 ? '<span lang="en-US">' + maskText('en',esc(part)) + '</span>' : esc(part)
  ).join('');
}

// Each contrast is tied to a sense and a pair of expressions. A link in the
// opposite direction should switch the examples, not drop the context.
const usageLessons = new Map();
for (const [a,b,title,first,second,tip] of guidedPairs) {
  usageLessons.set(a+'|'+b, {title, first, second, tip});
  usageLessons.set(b+'|'+a, {title, first:second, second:first, tip});
}

function usageReading([scene, en, zh, clip], original) {
  return '<div class="usage-reading">'+
    '<div class="usage-context">'+(original?'<span class="usage-source">词库例句</span>':'')+maskText('zh',usageText(scene))+'</div>'+
    '<div class="usage-en" lang="en-US">'+maskText('en',esc(en))+'</div>'+
    '<div class="usage-zh">'+maskText('zh',esc(zh))+'</div>'+
    '<div class="usage-tools"><button type="button" '+attr('copy-usage')+' aria-label="复制用法例句" '+maskAttrs('en')+'>'+I('copy')+'</button>'+
    '<button type="button" '+attr('line',clip)+' data-aud="line'+clip+'" aria-label="听用法例句">'+I('sound')+'</button></div></div>';
}

// For the rest of the dictionary, select a real lesson recording within
// the matching part of speech. Never create a sentence by swapping words.
function usageExample(word, part, gloss, phrase, cue, avoid) {
  const match = comparisonTarget(word, part, gloss);
  const row = meanings[word]?.[match.part];
  const def = row?.[1] || W[match.i].z;
  const labels = def.split(/、(?![^（]*）)/);
  const senses = senseExamples[word]?.[(row?.[0] || W[match.i].p)+' '+def] || [];
  const candidates = new Set([...senses,...(row?.[2] || W[match.i].e)]);
  const tokens = phrase.toLowerCase().match(/[a-z]+/g) || [];
  let best = -Infinity, selected;
  for (const id of candidates) {
    const [en,zh,clip] = E[id], text = en.toLowerCase();
    const label = labels[senses.indexOf(id)];
    let score = text.includes(phrase.toLowerCase()) ? 15 : 0;
    for (const token of tokens) if (token.length>2 && text.includes(token)) score++;
    if (label && cue.includes(label)) score+=6;
    for (let i=1;i<cue.length;i++) if (zh.includes(cue.slice(i-1,i+1))) score+=2;
    if (clip===avoid) score-=50;
    if (score>best) {
      best=score;
      selected=[scenes[id][0],en,zh,clip];
    }
  }
  return selected;
}

function usageRow(phrase, cue, reading, hint, original=false) {
  const extra = hint && !hint.includes(cue) && !cue.includes(hint)
    ? (/[。！？]$/.test(cue) ? '' : '。')+hint : '';
  return '<dt lang="en-US">'+maskText('en',esc(phrase))+'</dt><dd>'+
    '<span class="usage-cue" '+maskAttrs('zh')+'>'+usageText(cue)+'</span>'+
    (extra ? maskText('zh',usageText(extra)) : '')+
    (reading ? usageReading(reading,original) : '')+'</dd>';
}

// Some distinctions recur throughout the course. Only apply them to pairs
// explicitly tagged on both sides, rather than guessing from spelling.
function usagePattern([a,cue,b,diff]) {
  const match = (ca,cb) => ca.test(cue) && cb.test(diff) ? [a,b]
    : ca.test(diff) && cb.test(cue) ? [b,a] : null;
  let p = match(/^某个星期几$/, /^每星期这一天$/);
  if (p) return '约一次见面用 '+p[0]+'。如果课表上每周这一天都有课，用 '+p[1]+'。结尾多了一个 s，就从一次约定变成了固定安排。';
  p = match(/^数量$/, /^顺序$/);
  if (p) return '回答“旅行一共几天”可以说 '+p[0]+'。回答“旅行的第几天去了海边”时用 '+p[1]+'。前一种说法数天数，后一种找出其中一天。';
  p = match(/^末尾有鼻音$/, /^末尾是元音$/);
  if (p) return '听报价时留意数字的结尾。听到 teen 末尾的 /n/ 是十几，听到 ty 末尾的 /i/ 是几十。拿不准时可以请对方把两位数字分开念。';
  p = match(/^写全月份$/, /^日期简写$/);
  if (p) return '邀请函里可以写 '+p[0]+'，日历格子小，常写成 '+p[1]+'。两者指同一天，念出来都读完整的月份名。';
  p = match(/^美式(常用|口语|日常)$/, /^英式(常用|口语|日常)$/);
  if (p && p[0].includes('gray')) return 'gray 和 grey 的读音相同。给美国读者写文章时，通常拼作 gray。英国读者更常见到 grey。';
  if (p) return '跟美国朋友聊天时，可以优先记 '+p[0]+'。在英国的日常对话里也会听到 '+p[1]+'。这里的差别主要在地区习惯。';
  p = match(/^(日常|日常口语|口语|口语常用|日常简洁)$/, /^(书面|正式|较正式|稍正式|较书面|偏正式|略正式|书面语)$/);
  if (p) return '给朋友发消息，用 '+p[0]+' 比较自然。换成 '+p[1]+'，语气更像正式说明或工作邮件。';
  return '';
}

function usagePair(word, card, item, choice, pair, index) {
  const [a,cue,b,diff] = pair;
  const lesson = usageLessons.get(a+'|'+b);
  const first = lesson?.first || usageExample(word,card.p,card.z,a,cue);
  const second = lesson?.second || usageExample(choice.word,choice.part || card.p,choice.sense,b,diff,first[3]);
  const question = lesson?.title || word+' / '+choice.word;
  const takeaway = lesson?.tip || usagePattern(pair);
  return '<article data-pair="'+index+'"'+(index?' hidden':'')+'><h4>'+maskText(lesson?'zh':'en',usageText(question))+'</h4>'+
    '<dl class="usage-pair">'+usageRow(a,cue,first,!lesson && item.usage,!lesson)+
    usageRow(b,diff,second,!lesson && choice.usage,!lesson)+'</dl>'+
    (takeaway ? '<div class="usage-takeaway" '+maskAttrs('en zh')+'>'+usageText(takeaway)+'</div>' : '')+'</article>';
}

function selectUsagePair(index) {
  const panel = document.querySelector('.usage-guide');
  if (!panel) return;
  for (const button of panel.querySelectorAll('.usage-picker button'))
    button.setAttribute('aria-pressed',String(button.dataset.pair === index));
  for (const example of panel.querySelectorAll('article[data-pair]'))
    example.hidden = example.dataset.pair !== index;
}

document.addEventListener('click', event => {
  const button = event.target.closest('.usage-picker button');
  if (button) selectUsagePair(button.dataset.pair);
});

function usageGuide(current) {
  const card = comparisonSense(current), word = card.base || card.w, key = card.p+' '+card.z;
  const entry = usageNotes[word]?.[key], item = wordContrasts[word]?.[key];
  if (!entry || !item) return '';
  const college = card.p === 'n.' && ['period','year','day'].includes(word);
  let lead = '', tip = entry.tip;
  if (college) {
    lead = '<article><h4>'+maskText('zh','“在我大学期间”怎么说？')+'</h4><dl>'+
      usageRow('when I was in college', '日常聊天，讲上大学时做过的事。') +
      usageRow('during my college years', '把大学那几年看作人生的一个阶段。') +
      usageRow('back in my college days', '回忆学生时代，有点“想当年”的味道。') +
      usageRow('during that period', '指前面提过的那段时间，语气比较客观。') + '</dl></article>';
    tip = '回忆大学生活时，一般不说 my college period。要说人生中的一段低谷，可以用 a difficult period in my life。';
  }
  const picker = item.choices.length === 1 ? '' :
    '<div class="usage-picker" role="group" aria-label="选择对照词" '+maskAttrs('en')+'>'+
    item.choices.map((choice,i)=>'<button type="button" lang="en-US" data-pair="'+i+'" aria-pressed="'+
      (i===0)+'">'+esc(choice.word)+'</button>').join('')+'</div>';
  const pairs = item.choices.map((choice,i)=>usagePair(word,card,item,choice,entry.pairs[choice.word],i)).join('');
  const speed = '<select id="usage-speed" aria-label="用法例句语速">'+
    sentenceRates.map(rate=>'<option value="'+rate+'"'+(rate===state.sentenceSpeed?' selected':'')+'>'+rate+'×</option>').join('')+'</select>';
  const context = tip ? '<p class="usage-tip" '+maskAttrs('en zh')+'>'+usageText(tip)+'</p>' : '';
  return '<section class="panel usage-guide'+(college?' time-usage':'')+'" '+maskAttrs('def')+' aria-label="语感与用法">'+
    '<h3>'+I('book')+'语感与用法'+speed+'</h3>'+lead+(college?context:'')+picker+pairs+(college?'':context)+'</section>';
}
