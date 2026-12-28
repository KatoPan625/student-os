import { toLocalInput, toUtc } from './study.ts';
import { foldVietnamese } from './text.ts';
import type { Subject } from './types.ts';

type Course = Pick<Subject, 'id' | 'name' | 'code'>;
export type QuickDraft = {
  kind: 'task' | 'class_session';
  title: string;
  subjectId: string | null;
  dueAt?: string;
  startsAt?: string;
  endsAt?: string;
  problem?: string;
};

// The patterns below read a copy of the text with the same length, where a letter means exactly one thing:
// lower case = as typed, X = not a time word, D = the date found, T = the time found.
// An accented word is a time word only in one of these spellings, so mại, chiếu, tự, chữ never are.
const foldable = new Set('ngày thứ năm bảy bẩy chủ nhật tuần tháng này hôm giờ phút tiếng rưỡi rưởi kém nữa nửa buổi đến từ lúc vào trước đầu giữa cuối và bốn vài vòng mùng mồng tiếp kế hết tám chín mười'.split(' '));
// Folding these would make them another time word: tối/tới, sáu/sau, tư/từ, mốt/một.
const accented = new Set('sáng trưa chiều tối đêm tới sáu tư mốt một'.split(' '));
const phrases = /(?<!\p{L})(?:tối (?:ưu|giản|thiểu|đa|nghĩa)|toi (?:uu|gian|thieu)|sáng (?:tạo|kiến|tác|chế)|sang (?:tao|kien|tac)|(?:ánh|chiếu) sáng|chiều (?:dài|rộng|cao|sâu|hướng)|đêm (?:nhạc|hội|văn|thơ|gala)|thuong mai|khuyen mai|hinh chu nhat|doanh thu|(?:nhac|cho|bao|goi|giup|voi) toi|m[aạ]ng [2-6]g|trong \d{1,3} ?(?:h|giờ|gio|phút|phut|tiếng|tieng)(?! (?:nữa|nua|t[oớ]i)))(?!\p{L})/gu;

const partHours: Record<string, [number, number]> = { sang: [0, 11], trua: [10, 15], chieu: [12, 19], toi: [17, 23], dem: [18, 23], khuya: [21, 23] };
const part = 's[aá]ng|tr[uư]a|chi[eề]u|t[oố]i|[dđ][eê]m|khuya';
const next = 't[oớ]i';
const count = String.raw`(?:\d+|m[oộ]t|hai|ba|bon|tư|nam|sáu|bay|vai)`;
const pattern = (source: string) => new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:${source})(?![\p{L}\p{N}_])`, 'u');

const notAfterWeek = '(?<!(?:tuan|thang|ngay) )'; // “lab 3 tuan toi 8h” is next week, not “tối 8h”
const lead = `(?:${notAfterWeek}(?:vao|truoc) )?(?:${notAfterWeek}(?:buoi )?(?<part>${part}) )?`;
const numericDate = pattern(String.raw`${lead}(?:ngay )?(?<![/.])(?<numeric>\d{1,2}\/\d{1,2}(?:\/\d{4}|\/\d{2})?(?!\/)|\d{1,2}([-.])\d{1,2}\3\d{4})`);
const namedDate = pattern(String.raw`${lead}(?:(?<weekday>thu ?[2-7]|t[2-7](?!\/)|thu (?:hai|ba|t[uư]|nam|s[aá]u|bay)|chu nhat|cn)(?: (?<week>tuan (?:nay|sau|${next})|nay|${next}))?`
  + String.raw`|(?<day>hom nay|(?<=(?:${part}) )nay|(?:ngay )?(?:mai|mốt)|ngay (?:mot|kia)|mot(?= *$| (?:(?:vao|luc|tu) )?\d{1,2}(?: ?h| gio|g|:))|(?<!(?:dau|giua|cuoi|${count}) )tuan (?:sau|${next})))`);
// After a space, two digits are minutes only when nothing else can follow them: “8h 30 mai”, but not “8h 20 câu”.
const time = String.raw`(\d{1,2})(?: ?(?:h|gio):?|g|:(?=\d\d))(?: (?=\d{1,2} ?(?:phut|ph|p)(?!\p{L})|\d\d *(?:$|[-–,D]|(?:den|${next}|buoi|${part})(?!\p{L}))))?(?:(\d{1,2})(?: ?(?:phut|ph|p|m)|')?)?(?: (?:buoi )?(${part}))?`;
const timeRange = pattern(String.raw`${lead}(?:(?:vao )?(?:(?<!(?<![\p{L}\p{N}])\d\d+ )tu|luc) )?(?<!\d[.,])${time}(?:(?: *[-–] *| (?:den|${next}) )${time})?`);

// Time words left over beside the date and time found: better to ask than to guess.
const unclear = [
  String.raw`(?:T+|\d+(?:[hg:]\d*)?) ?(?:ruoi|[ap]m)|T+[.,]\d\d|kem \d+|\d+[hg:]\d+|(?:${count}|tam|chin|muoi) ?gio`, // 8h rưỡi, 8h30pm, 8h.30, 8h kém 15, hai giờ
  `(?:[TD]+|buoi|nua|giua) (?:${part}|${next})|[TD]+ truoc`, // 8h mai tối, nửa đêm, 2 giờ tới, thứ 6 trước
  String.raw`(?:[TD]+|ngay|tuan|thang|hom|buoi|tieng|gio|phut) nua|(?:ngay|tuan|thang|nam|hom|buoi) (?:sau|truoc|${next})|(?:tuan|thang) nay|hom (?:qua|kia)`, // 3 ngày nữa, tháng sau
  `trong (?:vong|T+|${count} (?:ngay|tuan|thang))|sau (?:T+|${count} (?:ngay|tuan|thang|tieng|gio|phut|hom|buoi))`, // trong 3 ngày, sau 2 tuần
  String.raw`ngay \d+|\d+ thang \d+|\d+(?:[-–]| den )D+`, // ngày 15, 15 tháng 3, 5-10/1
  String.raw`\d+(?: ?[-–] ?| (?:den|${next}) )T+|T+(?: ?[-–] ?| (?:den|${next}) )\d+|D+[-–/]\d+`, // 8-10h, từ 8 đến 10h, thứ 2-4
  String.raw`D+(?: ?[,&+] ?| va | [-–] | )(?:[2-7]|ba|tư|nam|sáu|bay)(?= ?(?:[-–,&+TD2-7]|va |tư|nam|sáu|bay|X+ tuan|$))`, // thứ 2, 4, 6; thứ 2 4 6
  `thu ?[2-7]{2,}|(?:t|${part}) ?[2-7]{3,}`, // thứ 246, tối 357
].map(pattern);
// Too vague unless a written date comes with it: cuối tuần, tuần tiếp theo.
const vague = pattern('(?:dau|giua|cuoi) (?:tuan|thang|nam)|tuan (?:tiep|ke)|(?:het|trong) (?:tuan|thang)');
// Suspicious only while no date was found: tháng 3, mùng 5, 31-12, 05-01, 2026-12-31, 3/2027, an unaccented “mot”.
const undated = pattern(String.raw`mot|thang ${count}|m[uo]ng \d+|t?\d{1,2}[-/]\d{4}|(?:0[1-9]|1[3-9]|2\d|3[01])[-.](?:0?[1-9]|1[0-2])|\d{1,2}[-.]0[1-9]|\d{4}[-./]\d{1,2}[-./]\d{1,2}`);

// A weekly class: this field adds a single one, the assistant adds the whole series. Read from the text as typed, where
// “mỗi” is not “mới” and “hằng” is not “hàng”; without accents only the wordings that rarely mean something else count.
const anyDay = '(?:th[uứ] ?(?:[2-7]|hai|ba|t[uư]|n[aă]m|s[aá]u|b[aảẩ]y)|t[2-7]|ch[uủ] nh[aậ]t|cn)';
const anyPart = '(?:sáng|sang|trưa|trua|chiều|chieu|tối|toi|đêm|dem)';
const oneDate = String.raw`(?:mai|kia|(?:h[oô]m )?nay|qua|m[oố]t|${anyDay}|\d{1,2}[/.-]\d{1,2}(?!\d| ?[hg:]))`;
const oneWeek = '(?:n[aà]y|sau|t[oớ]i|tr[uư][oớ]c)';
const repeats = [
  `(?:m[oỗổọ]i|c[aá]c|những|cứ) (?:(?:bu[oổ]i|ng[aà]y) )?(?:${anyPart} )?${anyDay}`, // mỗi thứ 2, các buổi tối thứ 4
  `(?:m[ỗổọ]i|các buổi|những buổi) (?:buổi )?(?:sáng|trưa|chiều|tối|đêm)|m[ỗổọ]i (?:ngày|tuần)|c[aá]c ng[aà]y trong tu[aầ]n|moi (?:ngay(?! ${oneDate})|tuan(?! ${oneWeek})|(?:buoi )?(?:sang|trua|chieu|toi|dem)(?= (?:tu )?[0-9]))`,
  `hằng (?:ngày|tuần|sáng|trưa|chiều|tối|đêm)|(?<!(?:giao|nh[aậ]n|b[aá]n|c[uử]a|mua|[dđ][aặ]t|[dđ][oơ]n|kh[aá]ch|x[eế]p|d[oọ]n|ki[eể]m|l[aấ]y|g[uử]i|tr[aả]|ch[oở]|ng[aâ]n|nh[aà]|gian|m[aặ]t) )h[aà]ng (?:(?:ng[aà]y|sáng|trưa|chiều|tối|đêm)(?! ${oneDate})|tu[aầ]n(?! ${oneWeek}))`,
  `(?:${anyDay}|${anyPart}|tu[aầ]n|ng[aà]y) n[aà]o c[uũ]ng`, // thứ 2 nào cũng
  String.raw`(?:đến|den|tới|toi) (?:th[aá]ng \d+|(?:h[eế]t|cu[oố]i) (?:th[aá]ng|n[aă]m|hk\d?|(?:(?:h[oọ]c )?k[yỳiì]|kh[oó]a)(?! (?:h[oọ]c )?thi)))`, // đến hết học kỳ
  `su[oố]t (?:(?:h[oọ]c )?k[yỳiì]|n[aă]m|kh[oó]a|th[aá]ng)|c[aả] (?:h[oọ]c )?k[yỳiì]|l[aặ]p l[aạ]i`,
  String.raw`tu[aầ]n \d+ ?(?:[-–]|đến|den|tới|toi) ?(?:tu[aầ]n )?\d+(?!\d| ?(?:[hg](?!\p{L})|gi[oờ]|:))`, // tuần 1-15
  `2 ?[-,/ ] ?4 ?[-,/ ] ?6|3 ?[-,/ ] ?5 ?[-,/ ] ?7`, // 2-4-6
].map(pattern);

const pad = (n: number) => String(n).padStart(2, '0');
/** Lower case without changing the length, which “İ” would. */
const lower = (text: string) => text.replace(/\p{L}/gu, letter => letter.toLowerCase().length === letter.length ? letter.toLowerCase() : letter);
const isUnaccented = (text: string) => text.toLowerCase() === foldVietnamese(text);

/** Reads the hour as typed or 12 later, whichever the part of day allows; toUtc rejects the result when neither fits. */
function clock(hour: string, minutes = '0', period = '') {
  const [from, to] = partHours[foldVietnamese(period)] ?? [0, 23];
  const h = [Number(hour), Number(hour) + 12].find(value => value >= from && value <= to);
  return `${pad(h ?? NaN)}:${pad(Number(minutes))}`;
}

type Groups = Record<string, string | undefined>;
/** The ISO day meant by a written date, a day name or both; null when they contradict each other. */
function resolveDay({ numeric }: Groups, { weekday, week = '', day = '' }: Groups, at: string, now: Date) {
  const today = toLocalInput(now.toISOString()).slice(0, 10);
  const midnight = Date.parse(today + 'T00:00:00Z');
  const weekdayOf = (ms: number) => (new Date(ms).getUTCDay() + 6) % 7;
  const digit = weekday?.match(/\d/)?.[0];
  const target = digit ? Number(digit) - 2 : ['hai', 'ba', 'tu', 'nam', 'sau', 'bay', 'nhat'].indexOf(foldVietnamese(weekday?.split(' ')[1] ?? 'nhat'));

  let offset = /mai$/.test(day) ? 1 : /(?:m[oố]t|kia)$/.test(day) ? 2 : day.startsWith('tuan') ? 7 : 0;
  if (weekday) {
    offset = target - weekdayOf(midnight);
    const passed = offset < 0 || (offset === 0 && Date.parse(toUtc(today + 'T' + at)) < now.getTime());
    if (/^tuan (?!nay)/.test(week) || (week !== 'tuan nay' && (passed || (offset === 0 && /^t[oớ]i$/.test(week))))) offset += 7;
  }
  const named = new Date(midnight + offset * 86400000).toISOString().slice(0, 10);
  if (!numeric) return named;

  const [date, month, year] = numeric.split(/[-./]/).map(Number);
  const suffix = `-${pad(month)}-${pad(date)}`;
  const written = (year < 100 ? 2000 + year : year ?? Number(today.slice(0, 4)) + Number(suffix < today.slice(4))) + suffix;
  const agree = weekday && !week ? weekdayOf(Date.parse(written)) === target : !(weekday || day) || named === written;
  return agree ? written : null;
}

/** The longest subject name or code in the text. A letter may be typed without its accent, but not with another one. */
function matchSubject(text: string, subjects: readonly Course[]) {
  const typed = lower(text);
  const folded = foldVietnamese(text);
  let best = { id: null as string | null, index: 0, length: 0, isName: false };
  for (const subject of subjects) {
    for (const value of [subject.name, subject.code]) {
      const name = value?.normalize('NFC').trim().toLowerCase() ?? '';
      if (name.length <= best.length) continue;
      const plain = foldVietnamese(name);
      const escaped = plain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const { index } of folded.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'gu'))) {
        if ([...plain].some((_, i) => typed[index + i] !== name[i] && typed[index + i] !== plain[i])) continue;
        best = { id: subject.id, index, length: name.length, isName: value === subject.name };
        break;
      }
    }
  }
  return best;
}

/** The copy of the text that the patterns read. */
function readable(title: string, subject: ReturnType<typeof matchSubject>) {
  const hide = (match: string) => 'X'.repeat(match.length);
  const end = subject.index + subject.length;
  // “5G” is the network, “5g” is five o’clock; all capitals cannot tell.
  let text = lower(title === title.toUpperCase() ? title : title.replace(/(?<![\p{L}\p{N}])[2-6]G(?![\p{L}\p{N}])/gu, hide));
  if (subject.isName) text = text.slice(0, subject.index) + hide(text.slice(subject.index, end)) + text.slice(end);
  return text.replace(phrases, hide).replace(/[\p{Ll}\p{Lo}\p{M}]+/gu, (word, index: number) => {
    // In accented text, “sang” before a time is the verb: “dời sang 8h tối”.
    if (word === 'sang' && !isUnaccented(title) && !/\dh?\d* (?:gi[oờ] )?$/.test(text.slice(0, index))) return hide(word);
    if (accented.has(word)) return word;
    return foldable.has(word) || isUnaccented(word) ? foldVietnamese(word) : hide(word);
  });
}

export function parseQuickAdd(text: string, subjects: readonly Course[], now: Date): QuickDraft {
  const draft: QuickDraft = { kind: 'task', title: 'Bài tập', subjectId: null };
  const ask = () => ({ ...draft, problem: draft.problem ?? 'Chưa rõ ngày hoặc giờ. Hãy ghi cụ thể, ví dụ “8h tối thứ 6”.' });
  try {
    let title = text.normalize('NFC').trim().replace(/\s+/g, ' ');
    const subject = matchSubject(title, subjects);
    draft.subjectId = subject.id;
    let rest = readable(title, subject);
    const take = (wanted: RegExp, mark: string) => {
      const match = wanted.exec(rest);
      if (match) rest = rest.slice(0, match.index) + mark.repeat(match[0].length) + rest.slice(match.index + match[0].length);
      return match;
    };
    const numeric = take(numericDate, 'D');
    const named = take(namedDate, 'D');
    const hours = take(timeRange, 'T');
    // Remove from right to left so the offsets still point into the title.
    for (const match of [numeric, named, hours].filter(found => found !== null).sort((a, b) => b.index - a.index)) {
      title = title.slice(0, match.index) + ' ' + title.slice(match.index + match[0].length);
    }
    const [, before, fromHour, fromMinutes, after, toHour, toMinutes, last] = hours ?? [];
    if (toHour) draft.kind = 'class_session';
    draft.title = title.replace(/\(\s*\)/g, '').replace(/^[\s,;:.–-]+|[\s,;:.–-]+$/g, '').replace(/\s+/g, ' ') || (toHour ? 'Buổi học' : 'Bài tập');

    const typed = lower(text.normalize('NFC').replace(/\s+/g, ' '));
    // Only a question: the date and time are still read, because the wording can also belong to a single class.
    if (toHour && repeats.some(wording => wording.test(typed))) draft.problem = 'Có vẻ là lịch lặp lại. Ô này chỉ thêm một buổi, trợ lý thêm được cả loạt.';

    const dayPart = numeric?.groups?.part ?? named?.groups?.part;
    const own = before ?? after ?? (last && dayPart);
    const parts = new Set([before, after, toHour ? undefined : dayPart].flatMap(word => word ? [foldVietnamese(word)] : []));
    if ([...unclear, numericDate, namedDate, timeRange].some(leftover => leftover.test(rest)) || (!numeric && vague.test(rest))
      // Without a date, a mistyped day such as “thư 6” must not become today.
      || (!numeric && !named && (undated.test(rest) || /(?<!hinh )chu nhat|\bthu [2-7]\b/.test(foldVietnamese(title))))
      || (dayPart && !hours) || parts.size > 1
      // Unaccented “sang 2h-4h chieu” is either “sáng” or “(dời) sang”; “thu 6 toi 8h” is either next Friday or Friday evening.
      || (before === 'sang' && toHour && foldVietnamese(last ?? dayPart ?? before) !== 'sang') || (hours && !own && !last && named?.groups?.week === 'toi')
      // “8h 20 …” could be 8:20 or 20 of something.
      || (hours && !(toHour ? toMinutes : fromMinutes) && /^ \d\d(?![\p{L}\p{N}])/u.test(rest.slice(hours.index + hours[0].length)))
      // “họp tối, 8h”: a part of day further away still changes the hour.
      || (hours && !own && !last && !dayPart && [...rest.matchAll(/sáng|tr[uư]a|chi[eề]u|tối|đêm|khuya/g)].some(([word]) => clock(fromHour, '0', word) !== clock(fromHour)))) {
      return ask();
    }

    let start = hours ? clock(fromHour, fromMinutes, own ?? (toHour ? '' : dayPart)) : '23:59';
    let end = '';
    if (toHour) {
      const shared = last ?? dayPart ?? own ?? '';
      end = clock(toHour, toMinutes, toHour === '12' && foldVietnamese(shared) === 'sang' ? '' : shared);
      // “2h-4h chiều” starts at 14:00 but “10h-1h chiều” at 10:00: take the latest start before the end.
      const later = clock(String(Number(fromHour) + 12), fromMinutes);
      if (shared && !own && later < end) start = later;
    }
    const isoDay = resolveDay(numeric?.groups ?? {}, named?.groups ?? {}, start, now);
    if (!isoDay) return ask();
    const startsAt = isoDay + 'T' + start;
    toUtc(startsAt);
    if (!toHour) return { ...draft, dueAt: startsAt };
    const endsAt = isoDay + 'T' + end;
    toUtc(endsAt);
    if (endsAt <= startsAt) return { ...draft, problem: 'Giờ kết thúc phải sau giờ bắt đầu.' };
    return { ...draft, startsAt, endsAt };
  } catch {
    return { ...draft, problem: 'Ngày hoặc giờ không hợp lệ. Hãy kiểm tra lại.' };
  }
}
