import test from 'node:test';
import assert from 'node:assert/strict';
import {foldVietnamese} from '../src/lib/text.ts';

test('foldVietnamese strips diacritics, handles đ and decomposed input, keeps length', () => {
  assert.equal(foldVietnamese('Xác suất Đại số'), 'xac suat dai so');
  assert.equal(foldVietnamese('Toán'.normalize('NFD')), 'toan');
  assert.equal(foldVietnamese('Nộp bài 20/11').length, 'Nộp bài 20/11'.length);
});

test('foldVietnamese keeps the length of letters that fold to more characters', () => {
  assert.equal(foldVietnamese('한국어 İ Toán'), '한국어 i toan');
});

test('folding never changes the length of any character, so offsets fit the original', () => {
  for (let code = 0; code <= 0xffff; code++) {
    const letter = String.fromCharCode(code).normalize('NFC');
    if (foldVietnamese(letter).length !== letter.length) assert.fail('U+' + code.toString(16));
  }
});
