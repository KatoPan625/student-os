import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAdd } from '../src/lib/quick-add.ts';

const now = new Date('2026-12-30T04:00:00Z'); // Wednesday, 11:00 in Vietnam
const subjects = [
  { id: 'short', name: 'Toán', code: 'M' },
  { id: 'long', name: 'Toán cao cấp', code: 'M101' },
  { id: 'cpp', name: 'C++', code: null },
];
const parse = (text: string) => parseQuickAdd(text, subjects, now);

test('Vietnam dates, weekday modifiers, time formats and defaults', () => {
  for (const [words, due] of [
    ['', '2026-12-30T23:59'], ['hôm nay 23h', '2026-12-30T23:00'],
    ['hom nay 8h30', '2026-12-30T08:30'], ['mai 8:30', '2026-12-31T08:30'],
    ['ngày mai 8h tối', '2026-12-31T20:00'], ['ngay mai 7h sang', '2026-12-31T07:00'],
    ['mốt 2h chiều', '2027-01-01T14:00'], ['ngày kia 12h trưa', '2027-01-01T12:00'],
    ['mot', '2027-01-01T23:59'], ['thứ tư 8h', '2027-01-06T08:00'],
    ['thu 4 11h', '2026-12-30T11:00'], ['thứ tư 12h', '2026-12-30T12:00'],
    ['thứ 2 tuần này', '2026-12-28T23:59'], ['thu sau tuan sau', '2027-01-08T23:59'],
    ['chủ nhật tới', '2027-01-03T23:59'], ['CN tuần sau', '2027-01-10T23:59'],
    ['chu nhat tuan nay', '2027-01-03T23:59'], ['1/1', '2027-01-01T23:59'],
    ['31/12', '2026-12-31T23:59'], ['ngày 1/2/2026', '2026-02-01T23:59'],
    ['29/2/2028', '2028-02-29T23:59'], ['7h sáng', '2026-12-30T07:00'],
  ]) {
    assert.deepEqual(parse('Nộp Toán ' + words), { kind: 'task', title: 'Nộp Toán', subjectId: 'short', dueAt: due }, words);
  }
});

test('all numbered and named weekdays', () => {
  for (const [index, word] of ['hai', 'ba', 'tư', 'năm', 'sáu', 'bảy'].entries()) {
    const day = ['2027-01-04','2027-01-05','2026-12-30','2026-12-31','2027-01-01','2027-01-02'][index];
    for (const label of [word, index + 2]) assert.equal(parse('thứ ' + label).dueAt, day + 'T23:59');
  }
});

test('month rollover follows Vietnam midnight', () => {
  assert.equal(parseQuickAdd('mai', [], new Date('2026-01-30T17:00:00Z')).dueAt, '2026-02-01T23:59');
});

test('ranges yield classes and preserve original title spelling', () => {
  for (const range of ['từ 8h đến 10h', 'tu 8h den 10h', '8h-10h', '8:00 – 10:00']) {
    assert.deepEqual(parse('Học M101 ' + range + ' mai'), {
      kind: 'class_session', title: 'Học M101', subjectId: 'long',
      startsAt: '2026-12-31T08:00', endsAt: '2026-12-31T10:00',
    });
  }
});

test('longest subject name or code on word boundaries', () => {
  for (const [text, id] of [['Toan cao cap', 'long'], ['(m101)', 'long'], ['C++', 'cpp'],
    ['m101b', null], ['XM101', null], ['Toàncầu', null], ['Nộp bài', null]]) {
    assert.equal(parse(text!).subjectId, id);
  }
  assert.deepEqual(parse('Viết một email mai'), {
    kind: 'task', subjectId: null, title: 'Viết một email', dueAt: '2026-12-31T23:59',
  });
  assert.equal(parse('mai').title, 'Bài tập');
  assert.equal(parse('8h-10h').title, 'Buổi học');
});

test('invalid input never suggests a date', () => {
  for (const text of ['30/2', '29/2/2027', '31/4 8h-10h', '25h', '8:72', '10h-8h']) {
    const result = parse(text);
    assert.ok(result.problem, text);
    assert.equal(result.dueAt ?? result.startsAt ?? result.endsAt, undefined);
  }
});

test('arbitrary junk is safe', () => {
  const junk = Array.from({ length: 40 }, (_, i) =>
    Array.from({ length: 80 }, (_, j) => String.fromCharCode(32 + (i * 137 + j * j) % 94)).join(''));
  for (const text of [...junk, '', '!?[[[', '\u0000', '///', 'a'.repeat(5000), '8h *? (())', '\ud800']) {
    assert.doesNotThrow(() => parse(text));
  }
});

test('regex characters in subject names match literally, longest first', () => {
  const courses = [{ id: 'c', name: 'C', code: null }, { id: 'cpp', name: 'C++', code: null }, { id: 'a', name: 'Toán (A)', code: 'MA.01' }];
  for (const [text, id, title] of [['Bài C++ mai', 'cpp', 'Bài C++'], ['Bài C mai', 'c', 'Bài C'], ['ôn toan (a) 8h', 'a', 'ôn toan (a)'],
    ['MA.01 mai', 'a', 'MA.01'], ['MAx01 mai', null, 'MAx01']]) {
    const draft = parseQuickAdd(text!, courses, now);
    assert.deepEqual([draft.subjectId, draft.title], [id, title]);
  }
});

test('300 characters of the worst repeats parse quickly', () => {
  const courses = Array.from({ length: 50 }, (_, i) => ({ id: String(i), name: 'a(b+)*'.repeat(19) + i, code: 'x'.repeat(28) + i }));
  const start = performance.now();
  for (const unit of ['8', '8h ', 'tối mai ', '8 giờ 30 phút ', '8h-', '1/', 'mai ', 'thu 4 ', ' ', ', ', '- ', 'tu 8h den ', 'a(b+)*']) {
    parseQuickAdd(unit.repeat(300).slice(0, 300), courses, now);
  }
  assert.ok(performance.now() - start < 2000);
});

test('“tuần sau” without a weekday never lands in this week', () => {
  const { dueAt, problem } = parse('Nộp bài tuần sau');
  assert.ok(problem || dueAt! >= '2027-01-04', `got ${dueAt}`);
});

test('“11h trưa” is late morning, not 23:00', () => {
  assert.equal(parse('nộp bài 11h trưa mai').dueAt, '2026-12-31T11:00');
});

test('a part of day after a range applies to both ends', () => {
  const { startsAt, endsAt } = parse('học 2h-4h chiều mai');
  assert.deepEqual([startsAt, endsAt], ['2026-12-31T14:00', '2026-12-31T16:00']);
});

test('dates are cut out of the right place after Korean text', () => {
  assert.equal(parse('Ôn 한국어 mai 8h').title, 'Ôn 한국어');
});

test('parts of day fit the hour, before or after the date and time', () => {
  for (const [words, due] of [
    ['1h trưa', '2026-12-30T13:00'], ['12h trưa', '2026-12-30T12:00'], ['11h đêm', '2026-12-30T23:00'],
    ['tối mai 8h', '2026-12-31T20:00'], ['sáng mai 8h', '2026-12-31T08:00'], ['tối nay 8h', '2026-12-30T20:00'],
    ['tối thứ 6 8h', '2027-01-01T20:00'], ['thứ 6 tối 8h', '2027-01-01T20:00'], ['thứ 6 tới 8h', '2027-01-01T08:00'],
    ['8 giờ', '2026-12-30T08:00'], ['8 giờ 30', '2026-12-30T08:30'], ['8 giờ tối', '2026-12-30T20:00'],
    ['15/3/27', '2027-03-15T23:59'], ['tuần sau 8h', '2027-01-06T08:00'],
  ]) {
    const { title, dueAt } = parse('Nộp bài ' + words);
    assert.deepEqual([title, dueAt], ['Nộp bài', due], words);
  }
});

test('each end of a range keeps its own part of day, or shares the only one', () => {
  for (const [words, start, end] of [
    ['8h-10h tối', '20:00', '22:00'], ['tối 8h-10h', '20:00', '22:00'], ['10h-1h chiều', '10:00', '13:00'],
    ['8h sáng - 2h chiều', '08:00', '14:00'], ['sáng 8h - 2h chiều', '08:00', '14:00'],
  ]) {
    const { startsAt, endsAt } = parse(words + ' mai');
    assert.deepEqual([startsAt, endsAt], ['2026-12-31T' + start, '2026-12-31T' + end], words);
  }
});

test('unclear time words set a problem instead of a guess', () => {
  for (const text of ['12h tối', '12h đêm', '2h đêm', '8h chiều', 'tối mai', 'buổi tối', 'thu 6 toi 8h', '8h rưỡi', '8h kém 15', '8pm',
    '8-10h', 'ngày 15', '15 tháng 3', '3 ngày nữa', 'tuần này', 'cuối tuần sau', 'mai thứ 6', '8h sáng 10h']) {
    const result = parse(text);
    assert.ok(result.problem, text);
    assert.equal(result.dueAt ?? result.startsAt ?? result.endsAt, undefined);
  }
});

test('words that only look like time words once folded stay in the title', () => {
  for (const title of ['Luật thương mại', 'Tối ưu hoá', 'chiếu phim', 'đem máy tính', 'thử 2 cách']) {
    const draft = parse('mai 2h ' + title);
    assert.deepEqual([draft.title, draft.dueAt], [title, '2026-12-31T02:00']);
  }
});

test('numbers and time-like words in a title are not read as times', () => {
  for (const title of ['làm 2 câu', 'nộp 3 bài', 'bài 3 chương 4', 'thuyết trình sáng tạo', 'bài tập tối giản', 'đêm nhạc trường',
    'nộp Tư tưởng', 'Tiếng Anh 2', 'kiểm tra 15 phút', 'đọc trang 20 - 30', 'bài 1-5', 'ôn thi 3 tiếng', 'phòng 301', 'Lab 2: OSPF', 'tiết 3']) {
    for (const [words, due] of [['thứ 6', '2027-01-01T23:59'], ['mai 8h', '2026-12-31T08:00'], ['8h tối thứ 7', '2027-01-02T20:00']]) {
      const draft = parse(title + ' ' + words);
      assert.deepEqual([draft.title, draft.dueAt], [title, due], title + ' ' + words);
    }
  }
});

test('dates and times in any order, with or without accents', () => {
  for (const [text, due] of [
    ['nop bai toi mai 9h', '2026-12-31T21:00'], ['nop bai 5h chieu nay', '2026-12-30T17:00'], ['nop bai luc 8h30 toi thu 7', '2027-01-02T20:30'],
    ['sang thu 2 tuan sau 7h30 nop bai', '2027-01-04T07:30'], ['8h tối thứ 6 tuần sau nộp bài', '2027-01-08T20:00'],
    ['tối thứ 6 tuần này 8h nộp bài', '2027-01-01T20:00'], ['chiều mai nộp bài lúc 3 giờ', '2026-12-31T15:00'],
    ['nộp bài 23h59 - 10/1', '2027-01-10T23:59'], ['tối 30/12 8h nộp bài', '2026-12-30T20:00'], ['nộp bài 0h30 sáng mai', '2026-12-31T00:30'],
    ['đêm nay 11h nộp bài', '2026-12-30T23:00'], ['NỘP BÀI THỨ SÁU 8H TỐI', '2027-01-01T20:00'],
  ]) {
    const draft = parse(text);
    assert.deepEqual([draft.title.toLowerCase().replace('nộp bài', 'nop bai'), draft.dueAt], ['nop bai', due], text);
  }
});

test('Sunday belongs to the week that ends on it', () => {
  const sunday = new Date('2027-01-03T05:00:00Z');
  for (const [text, due] of [['chủ nhật', '2027-01-03'], ['chủ nhật tới', '2027-01-10'], ['thứ 2 tuần sau', '2027-01-04'], ['thứ 2 tuần này', '2026-12-28']]) {
    assert.equal(parseQuickAdd(text, [], sunday).dueAt, due + 'T23:59', text);
  }
});

/** The phrases whose date or time is neither the expected one nor a problem; an end after “–” makes it a class. */
const misread = (cases: string[][]) => cases.flatMap(([text, expected]) => {
  const { problem, dueAt, startsAt, endsAt } = parse(text);
  const got = dueAt ?? `${startsAt}–${endsAt?.slice(11)}`;
  return problem || got === expected ? [] : [`${text}: ${got}, expected ${expected}`];
});

test('a verb or a subject name never decides the part of day, and a contradiction is asked about', () => {
  assert.deepEqual(misread([['dời deadline sang 8h tối mai', '2026-12-31T20:00'], ['dời sang 14h mai', '2026-12-31T14:00'],
    ['dời sang 2h-4h chiều mai', '2026-12-31T14:00–16:00'], ['doi sang 8h toi mai', '2026-12-31T20:00'], ['doi sang 2h-4h chieu mai', '2026-12-31T14:00–16:00'],
    ['nộp Kỹ thuật chiếu sáng 8h tối mai', '2026-12-31T20:00'], ['8h tối đá bóng', '2026-12-30T20:00'], ['họp tối, 8h', '2026-12-30T20:00'],
    ['họp trong 2 giờ tới', '2026-12-30T13:00']]), []);
  for (const text of ['tối 8h sáng mai', 'thứ 7, 1/1', 'mai 5/1']) assert.ok(parse(text).problem, text);
});

test('dates written another way are read or asked about, never replaced by today', () => {
  assert.deepEqual(misread([['thi 31-12-2026 8h', '2026-12-31T08:00'], ['thi 31-12 8h', '2026-12-31T08:00'], ['thi 31.12 8h', '2026-12-31T08:00'],
    ['thi 2026-12-31 8h', '2026-12-31T08:00'], ['thi 1/1 thứ 6 8h', '2027-01-01T08:00'], ['thứ 6 ngày 15/1 8h', '2027-01-15T08:00']]), []);
  for (const text of ['tháng 3 thi', 'mùng 5 tết', 'T4/2027', 'mot nop bai']) assert.ok(parse(text).problem, text);
});

test('minutes after a space count only when nothing else can follow them', () => {
  assert.deepEqual(misread([['họp 8h 30 tối mai', '2026-12-31T20:30'], ['học 8h 30 - 10h mai', '2026-12-31T08:30–10:00'], ['8h30 20 câu mai', '2026-12-31T08:30'],
    ['8 giờ 30 nộp bài mai', '2026-12-31T08:30']]), []);
});

test('T2 to T7, as the week view itself labels the days, are weekdays', () => {
  assert.deepEqual(misread([['nộp bài T6', '2027-01-01T23:59'], ['nộp bài t7 8h', '2027-01-02T08:00'], ['nộp bài T5 tuần sau', '2027-01-07T23:59'],
    ['học T2 7h-9h', '2027-01-04T07:00–09:00'], ['nộp bài thứ6', '2027-01-01T23:59']]), []);
});

test('a range with the hour mark on only one end is never read as a single time', () => {
  assert.deepEqual(misread([['học từ 8 đến 10h mai', '2026-12-31T08:00–10:00'], ['học từ 8 đến 10 giờ sáng mai', '2026-12-31T08:00–10:00'],
    ['học từ 1 đến 3h chiều mai', '2026-12-31T13:00–15:00'], ['học 8h đến 10 mai', '2026-12-31T08:00–10:00']]), []);
});

test('“khuya” is late at night', () => {
  assert.deepEqual(misread([['họp nhóm 11h khuya', '2026-12-30T23:00'], ['nộp bài 10h khuya mai', '2026-12-31T22:00']]), []);
});

test('other common spellings of a time are not dropped for 23:59', () => {
  assert.deepEqual(misread([['nộp bài 8h30p mai', '2026-12-31T08:30'], ['nộp bài 8g30 mai', '2026-12-31T08:30'], ['nộp bài 8 h mai', '2026-12-31T08:00']]), []);
});

test('words that fold to a weekday or “mốt” are not dates', () => {
  assert.deepEqual(misread([['tính diện tích hình chữ nhật', '2026-12-30T23:59'], ['bài tập hình chữ nhật 8h', '2026-12-30T08:00'],
    ['bài tập thứ tự ưu tiên 8h', '2026-12-30T08:00'], ['tính doanh thu 2 quý', '2026-12-30T23:59'], ['viet mot doan van 8h', '2026-12-30T08:00']]), []);
});

test('days and weeks counted from now are not read as today or next week', () => {
  assert.deepEqual(misread([['nộp bài 3 ngày sau', '2027-01-02T23:59'], ['nộp bài trong 3 ngày tới', '2027-01-02T23:59'], ['nộp bài sau 3 ngày', '2027-01-02T23:59'],
    ['nộp bài 2 tuần sau', '2027-01-13T23:59'], ['nộp bài sau 2 tuần', '2027-01-13T23:59']]), []);
});

test('full dates with dashes or dots are not read as today', () => {
  assert.deepEqual(misread([['nộp bài 5-1-2027', '2027-01-05T23:59'], ['nộp bài 05.01.2027', '2027-01-05T23:59']]), []);
});

test('several weekdays in one list do not silently become the first', () => {
  assert.ok(parse('học toán thứ 2, 4, 6 8h-10h').problem);
});

test('durations and counts after an hour are not part of the time', () => {
  assert.deepEqual(misread([['làm đề trong 2 giờ thứ 7', '2027-01-02T23:59'], ['mai 8h 20 câu trắc nghiệm', '2026-12-31T08:00']]), []);
});

test('time words inside a known subject name are part of the name', () => {
  const courses = [{ id: 'tm', name: 'Thương mại điện tử', code: null }, { id: 'cs', name: 'Kỹ thuật chiếu sáng', code: null }];
  for (const [text, title, due] of [['nop bai thuong mai dien tu 8h', 'nop bai thuong mai dien tu', '2026-12-30T08:00'],
    ['Kỹ thuật chiếu sáng mai 8h', 'Kỹ thuật chiếu sáng', '2026-12-31T08:00']]) {
    const draft = parseQuickAdd(text, courses, now);
    assert.deepEqual([draft.title, draft.dueAt], [title, due]);
  }
});

test('the most common ways to write a class or a date are understood, not refused', () => {
  const refused = ['học từ 8h tới 10h mai', 'thi thứ sáu ngày 1/1', 'học 8h-12h sáng mai'].filter(text => parse(text).problem);
  assert.deepEqual(refused, []);
});

test('words that belong to the date leave the title with it', () => {
  for (const words of ['thứ 6 này', 'ngày mốt', "8h30' mai"]) assert.equal(parse('Nộp bài ' + words).title, 'Nộp bài', words);
});

test('a differently accented word is not a subject', () => {
  for (const text of ['nộp báo cáo an toàn lao động mai', 'mua đồ toàn phần mai']) assert.equal(parse(text).subjectId, null, text);
  assert.equal(parse('nop bai toan mai').subjectId, 'short');
});

test('unaccented “tuan toi” after a number is never split into “tuan” and “tối”', () => {
  assert.deepEqual(misread([['nop lab 3 tuan toi 8h', '2027-01-06T08:00'], ['nop quiz 2 tuan toi luc 23h59', '2027-01-06T23:59']]), []);
});

test('weekday lists written with spaces or as one number are asked about', () => {
  const guessed = ['học thứ 2 4 6 19h-21h', 'hoc them T3 5 7 18h-20h', 'học thứ 246 19h-21h', 'học tối 357 19h-21h'].filter(text => !parse(text).problem);
  assert.deepEqual(guessed, []);
});

test('“5G” in a title is the network, not 5 o’clock', () => {
  assert.deepEqual(misread([['báo cáo về mạng 5G thứ 6', '2027-01-01T23:59'], ['nộp bài 8G tối mai', '2026-12-31T20:00']]), []);
});

test('minutes and am/pm in less usual spellings are read or asked about', () => {
  assert.deepEqual(misread([['thi 7h:30 sáng mai', '2026-12-31T07:30'], ['học 7h:30-9h:30 mai', '2026-12-31T07:30–09:30'], ['họp 8h.30 mai', '2026-12-31T08:30'],
    ['họp 20h30m mai', '2026-12-31T20:30'], ['họp 8h30pm mai', '2026-12-31T20:30'], ['họp nhóm hai giờ chiều mai', '2026-12-31T14:00']]), []);
  assert.equal(parse('họp nhóm 8h P.301 mai').title, 'họp nhóm P.301');
  assert.equal(parse('viết đoạn văn 200 từ 8h tối mai').title, 'viết đoạn văn 200 từ');
});

test('without accents, a part of day away from the hour still counts', () => {
  assert.deepEqual(misread([['chieu hop nhom 3h mai', '2026-12-31T15:00'], ['trua nop bai 1h', '2026-12-30T13:00'], ['chieu hoc 2h-4h', '2026-12-30T14:00–16:00']]), []);
});

test('vague weeks and mistyped days ask, but a written date settles them', () => {
  for (const text of ['nộp bài thứ 6 tuần tiếp theo', 'nộp bài hết tuần', 'thi tháng tư', 'nộp sáu tuần sau', 'nghỉ học 5-10/1', 'thi 05-01 8h', 'nộp bài thư 6 8h']) {
    assert.ok(parse(text).problem, text);
  }
  assert.equal(parse('thi cuối năm 15/5 7h').dueAt, '2027-05-15T07:00');
});

test('the common spellings “thứ bẩy” and “rưởi” are not skipped', () => {
  assert.deepEqual(misread([['nộp bài thứ bẩy 8h', '2027-01-02T08:00'], ['họp nhóm 8h rưởi tối mai', '2026-12-31T20:30']]), []);
});

test('a weekly class is not quietly added as a single one', () => {
  for (const text of ['học Toán mỗi thứ 2 8h-10h', 'Toán hằng tuần thứ 2 8h-10h', 'học Toán thứ 2 hàng tuần từ 8h đến 10h', 'học Toán các thứ 2 8h-10h',
    'học Toán từ nay đến tháng 3 thứ 2 8h-10h', 'hoc Toan moi thu 2 8h-10h', 'học Toán mỗi thứ 2 4 6 8h-10h', 'Toán thứ 2 8h-10h đến hết học kỳ',
    'Toán thứ 2 8h-10h đến hết kì', 'Toán thứ 2 8h-10h đến cuối học kỳ', 'Toan thu 2 8h-10h den het hoc ky', 'học tiếng Anh mỗi tối 8h-10h',
    'thứ 2 nào cũng học Toán 8h-10h', 'Toán mỗi buổi thứ 2 8h-10h', 'Toan moi sang thu 2 8h-10h', 'Toan moi chieu thu 5 2h-4h', 'Toán các buổi tối thứ 4 7h-9h',
    'học Toán mỗi ngày 8h-10h', 'học Toán hàng ngày 8h-10h', 'học Toán hằng ngày 8h-10h', 'hoc Toan hang tuan thu 2 8h-10h', 'học Toán suốt học kỳ thứ 2 8h-10h',
    'học Toán mỗi tuần thứ 3 8h-10h', 'Toán 8h-10h thứ 2 hàng tuần', 'học Toán hằng đêm 8h-10h',
    'Toán thứ 2 8h-10h cả học kỳ', 'Toan thu 2 8h-10h ca hoc ky', 'Toán thứ 2 8h-10h đến hết HK1', 'Toán thứ 2 8h-10h tuần 1-15', 'Toán thứ 2 8h-10h từ tuần 1 đến tuần 15 học ở B2',
    'học tiếng Anh mọi thứ 2 7h-9h', 'học tiếng Anh mọi tối 7h-9h', 'Toán mổi thứ 2 8h-10h', 'cứ thứ 2 học Toán 8h-10h', 'Toán thứ 2 8h-10h lặp lại',
    'hoc tieng Anh moi toi 7h-9h', 'học tiếng Anh 2-4-6 18h-20h', 'học tiếng Anh 3 5 7 18h-20h']) assert.match(parse(text).problem ?? '', /lặp lại/, text);
});

test('taking a class for a weekly one still keeps the date and time that were read', () => {
  const { startsAt, endsAt, problem } = parse('học Toán mỗi thứ 2 8h-10h');
  assert.match(problem ?? '', /lặp lại/);
  assert.deepEqual([startsAt, endsAt], ['2027-01-04T08:00', '2027-01-04T10:00']);
});

test('words that only look like a repeat leave a single class alone', () => {
  for (const text of ['học bài mới Toán thứ 2 8h-10h', 'giao hàng tuần sau 8h-10h', 'ôn các chương Toán thứ 3 8h-10h', 'nộp báo cáo mỗi thứ 6 17h',
    'thi hết kỳ Toán 5/1 8h-10h', 'kiểm tra hết kỳ Toán thứ 5 8h-10h', 'ôn Toán chuẩn bị đến kỳ thi thứ 6 8h-10h', 'giao hàng ngày mai 8h-10h',
    'nhóm nhận hàng ngày 5/1 8h-10h', 'hoc bai moi ngay mai 8h-10h', 'cửa hàng ngày mai 8h-10h', 'bán hàng ngày chủ nhật 8h-10h', 'hoc bai moi ngay 5/1 8h-10h',
    'giao hàng tối mai 7h-9h', 'thi cuối kỳ Toán thứ 6 8h-10h', 'ôn các tuần đầu Toán thứ 6 8h-10h', 'nhom moi toi hop thu 6 8h-10h',
    'đến khoa nộp đơn thứ 2 8h-10h', 'toi hoc ky thuat lap trinh thu 3 7h-9h', 'thu 3 7h-9h toi khoa hoc may tinh', 'đến kỳ kiểm tra Toán thứ 6 8h-10h',
    'Kế toán ngân hàng tối 6h-8h thứ 3', 'liên hoan nhà hàng tối 6h-9h thứ 7', 'hoc bai moi ngay hom nay 18h-20h']) {
    assert.equal(parse(text).problem, undefined, text);
  }
});
