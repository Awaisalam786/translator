// Leselampe translator. Runs in YOUR Google account at https://script.google.com
// Setup: Project Settings > Script Properties > add SECRET (any long random text).
// Then Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.

function doPost(e) {
  try {
    const { secret, word, sentence, from, to } = JSON.parse(e.postData.contents);
    const expected = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!expected || secret !== expected) return reply({ error: 'Wrong secret' });

    const cache = CacheService.getScriptCache();
    const key = Utilities.base64Encode(Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256, JSON.stringify([word, sentence, from, to]), Utilities.Charset.UTF_8));
    const saved = cache.get(key);
    if (saved) return reply({ translation: saved });

    const translation = translateInSentence(word, sentence, from, to) || LanguageApp.translate(word, from, to);
    if (translation) cache.put(key, translation, 21600); // 6 hours, the maximum
    return reply({ translation });
  } catch (err) {
    return reply({ error: String(err) });
  }
}

// Translates the whole sentence with the word marked, then reads the marked part back.
function translateInSentence(word, sentence, from, to) {
  if (!sentence || sentence === word) return '';
  const w = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp('(?<![\\p{L}\\p{N}])' + w + '(?![\\p{L}\\p{N}])', 'u').exec(sentence);
  if (!m) return '';

  const html = escapeHtml(sentence.slice(0, m.index)) + '<b>' + escapeHtml(word) + '</b>' +
    escapeHtml(sentence.slice(m.index + word.length));
  const out = LanguageApp.translate(html, from, to, { contentType: 'html' });
  const marked = [...out.matchAll(/<b>(.*?)<\/b>/g)].map(x => x[1].trim()).filter(Boolean).join(' ');
  const text = unescapeHtml(marked).replace(/^[\s.,;:!?"“”„]+|[\s.,;:!?"“”„]+$/g, '');

  // Sometimes the mark ends up around half the sentence. Then use the plain word instead.
  return text.split(/\s+/).length <= 4 ? text : '';
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function unescapeHtml(s) {
  return s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
