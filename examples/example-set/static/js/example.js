/* global document, window */
// The class js is set by an inline script of the shell (templates/components/document.hbs)

// Email links arrive protected (emailProtection in the manifest): the address is shifted within
// the character ranges + to :, @ to Z and a to z; a click shifts it back and opens it.
const RANGES = [[0x2b, 0x3a], [0x40, 0x5a], [0x61, 0x7a]];

function unshift(token, shift) {
  return Array.from(token, character => {
    const code = character.codePointAt(0);
    const range = RANGES.find(([first, last]) => code >= first && code <= last);
    if (!range) {
      return character;
    }
    const size = range[1] - range[0] + 1;
    return String.fromCodePoint(range[0] + ((code - range[0] - shift) % size + size) % size);
  }).join('');
}

document.addEventListener('click', event => {
  const link = event.target instanceof window.Element ? event.target.closest('a[data-mailto-token][data-mailto-vector]') : null;
  if (link) {
    event.preventDefault();
    window.location.href = unshift(link.dataset.mailtoToken, parseInt(link.dataset.mailtoVector, 10));
  }
});
