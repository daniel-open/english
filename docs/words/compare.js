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

function openComparison(i, part) {
  if (!W[i] || state.at === i) return;
  const origin = activeCard();
  const target = part >= 0 ? {i, part, slot:-1} : null;
  comparisonTrail.push({
    at:state.at, name:origin.w, chosenUsage, example, review, looking, view,
    y:window.scrollY, dest:i,
    open:[...document.querySelectorAll('.wordcard details')].map(el => el.open)
  });
  looking = true;
  openWord(i, false, false, target);
  const card = document.querySelector('.wordcard');
  card.scrollIntoView({block:'start', behavior:'instant'});
  document.querySelector('.comparison-back').focus({preventScroll:true});
}

function comparisonBackButton() {
  const origin = comparisonTrail.at(-1);
  return origin ? '<button type="button" class="comparison-back" data-x="compare-back">' +
    I('prev') + '返回 ' + esc(origin.name) + '</button>' : '';
}

function returnToComparison() {
  const origin = comparisonTrail.pop();
  if (!origin) return;
  stop();
  state.at = origin.at;
  ({chosenUsage, example, review, looking, view} = origin);
  hidden = coverName(state);
  study();
  document.querySelectorAll('.wordcard details').forEach((el,i) => { el.open = !!origin.open[i]; });
  document.querySelector('.contrast-link[data-v="' + origin.dest + '"]')?.focus({preventScroll:true});
  window.scrollTo({top:origin.y, behavior:'instant'});
}

function contrastEntry(word, usage, phrase, sound, label, part, sense) {
  const name = '<strong lang="en-US">' + esc(word) + '</strong>';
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
    comparisonName(word, part, name, sense) + phonetic + badge + '</div>' + playerButton + '</div><p>' + esc(usage) + '</p>' + pattern + '</div>';
}

function renderComparison(card) {
  if (typeof wordContrasts === 'undefined') return '';
  // The headwords left, rose and found also teach a different verb's past
  // tense. After switching away from that tense, compare the underlying verb.
  const source = card.senses?.[card.choice];
  if (source?.[6] > 0 && card.slot >= 0 && card.slot !== source[6]) {
    const parts = meanings[card.verb];
    const choice = parts?.findIndex(row => row[5] === card.verb) ?? -1;
    if (choice >= 0) {
      const [p, z] = parts[choice];
      return renderComparison({w: card.verb, p, z, senses: parts, choice});
    }
  }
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
    contrastEntry(base, item.usage || card.z, item.phrase, sound, '') + rows + '</div>' +
    '<button type="button" class="contrast-reveal" ' + attr('hide','def') +
    ' aria-label="显示词义和辨析">' + I('eye') + '查看辨析</button></aside>';
}
