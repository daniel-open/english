// The vocabulary, masks and player belong to the lesson. A comparison never
// opens the other card, grades it or changes the bookmarked study position.
let comparisonIndex;
function comparisonAudio(word, part) {
  comparisonIndex ??= new Map(W.map(item => [item.w, item]));
  const match = comparisonIndex.get(word);
  if (!match) return null;
  const senses = meanings[word];
  if (!senses) return match;
  const sense = senses.find(row => row[0] === part);
  if (sense) return {w: word, k: sense[3], a: sense[4]};
  // A contrast can cross parts of speech. Avoid guessing between pronunciations.
  if (senses.every(row => row[3] === match.k)) return match;
  return null;
}

function contrastEntry(word, usage, phrase, sound, label) {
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
    name + phonetic + badge + '</div>' + playerButton + '</div><p>' + esc(usage) + '</p>' + pattern + '</div>';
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
      comparisonAudio(choice.word, card.p), hasSynonym && choice.related ? '易混' : '')
  ).join('');
  return '<aside class="panel contrast-card" aria-label="词语辨析">' +
    '<div ' + maskAttrs('def') + '><h2>' + icon + title + '<span class="pos">' + esc(card.p) + '</span></h2>' +
    contrastEntry(base, item.usage || card.z, item.phrase, sound, '') + rows + '</div>' +
    '<button type="button" class="contrast-reveal" ' + attr('hide','def') +
    ' aria-label="显示词义和辨析">' + I('eye') + '查看辨析</button></aside>';
}
