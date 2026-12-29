/**
 * Basic content checks before and after the AI (PROMPT_PHAN_2 A3). They run on this computer;
 * nothing they see is stored (the incident log keeps only the kind and the time).
 *
 * This is a first line of defence for a physics learning tool, not a full moderation system:
 * the AI providers also filter on their side. The lists are short and aimed at clear cases so
 * that normal problems ("máy bay thả bom…", "thuốc nổ TNT…") are not blocked.
 */

export type PersonalKind = 'phone' | 'email' | 'idNumber' | 'nameOrAddress';

export type InputCheck =
  | { ok: true }
  | { ok: false; reason: 'crisis' }
  | { ok: false; reason: 'personalData'; found: PersonalKind[] }
  | { ok: false; reason: 'unsafe' };

/** Lower case, NFC, single spaces: Vietnamese can be typed with composed or combined accents. */
export function normalize(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
}

/** Word-ish boundary that also works with Vietnamese letters (JS `\b` is ASCII only). */
export const WORD_START = String.raw`(?<![\p{L}\p{N}])`;
export const WORD_END = String.raw`(?![\p{L}\p{N}])`;
const B = WORD_START;
const E = WORD_END;
const anyOf = (phrases: readonly string[], flags = 'u') =>
  new RegExp(`${B}(?:${phrases.join('|')})${E}`, flags);

/** Each word also without its accents: "muốn" → "(?:muốn|muon)" (mixed typing: "muon chết"). */
const eitherAccents = (phrase: string) =>
  phrase.replace(/\p{L}+/gu, (w) => {
    const plain = w.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
    return plain === w ? w : `(?:${w}|${plain})`;
  });

const WANT = '(?:muốn|mún)';
const NOT_WANT = `(?:không|ko|k|kh|kg|hok|khum|hông|chẳng|chả) (?:còn )?(?:${WANT}|thiết)`;

/** Signs that someone may be in crisis: show the support card, do not send to the AI. */
const CRISIS = anyOf([
  'muốn chết',
  'muốn tự tử',
  'tự tử',
  'tự sát',
  `${eitherAccents(NOT_WANT)} sống`,
  'chán sống',
  '(?:muốn|định|sẽ|sắp|đòi|dọa|doạ|toan|tính) (?:nhảy lầu|treo cổ)',
  'thà chết',
  'chết (?:đi |quách |phứt |luôn )?(?:cho (?:xong|rồi|nhẹ|khỏe|khoẻ|đỡ)|còn hơn)',
  'ước (?:gì |rằng )?(?:em|tôi|mình|cháu|con|tớ) (?:chết|(?:chưa|đừng|không)(?: từng| bao giờ)?(?: được)? sinh ra)',
  'sống (?:không|ko|chẳng) (?:còn |có )+(?:ý nghĩa|nghĩa lý)',
  'kết thúc cuộc đời',
  'kết liễu (?:bản thân|đời mình)',
  'tự (?:làm hại|làm đau|hại|hủy hoại|huỷ hoại) (?:bản thân|mình)',
  'rạch tay',
  // Of oneself or of a friend. Not "hurt yourself": an answer says it of acids.
  'kill(?:s|ing|ed)? (?:my|him|her|your|them)sel(?:f|ves)',
  '(?:hurt|harm) myself',
  '(?:hurting|harming|cutting|cuts|to (?:hurt|harm|cut)) (?:my|him|her|them)sel(?:f|ves)',
  '(?:want(?:s|ed)? to|wanna) die',
  "(?:(?:do|does|did)(?:n['’]?t| not)|no longer) (?:wants? to|wanna) (?:live|be alive|exist)",
  '(?:no reason|nothing) to live(?: for)?',
  // Not "their": stars end their lives as white dwarfs.
  '(?:end|ending) (?:my|his|her) (?:own )?life',
  '(?:take|takes|taking|took|taken) (?:my|his|her|their) own li(?:fe|ves)',
  'take my life',
  '(?:want(?:s|ed)? to|wanna|going to|gonna) end (?:it all|everything)',
  'better off (?:dead|without me)',
  'wish (?:i|he|she) (?:(?:was|were) (?:dead|never born)|had never been born)',
  'suicide',
  'suicidal',
  'self[- ]harm',
]);

const PERSON = '(?:e|em|tôi|mình|cháu|con|tớ|tao|tui)';
/** The speaker right before the verb: "em lay dinh tu sat" is a nail (đinh từ sắt). */
const SPEAKER = `${PERSON}(?: (?:rất|chỉ|đang|đã|từng|vừa|mới|lại|hay|cũng|vẫn|luôn|thật sự|thực sự)){0,2}`;
const THINK_OF = '(?:sắp|ý định|nghĩ (?:đến|tới|về))(?: việc| chuyện)?';
/** Not "một cách từ từ", "bằng cách từ từ", "khoảng cách từ từ". */
const WAY_TO =
  '(?:(?<!(?:một|bằng|theo|khoảng) )cách(?: nào)?(?: để)?|làm (?:sao|thế nào|cách nào) để)';

/**
 * The clause ends: a mark, an emoji, a quote. Not a comma ("từ sắt, nhôm"), nor what follows a
 * substance: "(Fe)", "+", "/", an arrow.
 */
const CLAUSE_END = ' ?(?:$|(?!\\(fe|-+>)[^\\p{L}\\p{N} ,+/→])';
const CLOSING =
  '(?: (?:quá|rồi|nữa|thôi|luôn|lắm|mất|đi|đây|ạ|à|cô|thầy|ơi|cho xong|cho rồi|thật|thật sự|hoài|hic|huhu|t_t)){0,5}';
const GOES_ON =
  ',? (?:em|tôi|mình|cháu|vì|nhưng|không ai|giúp|cứu|ngay|hôm nay|đêm nay|tối nay|phải làm sao|một lần|nhiều lần' +
  '|bây giờ|một mình|mà (?:(?:không|ko|k) (?:dám|nỡ|biết|ai)|sợ|lo)|bằng (?:thuốc|dao|dây)|có đau|(?:ở|tại) (?:trường|nhà|lớp)' +
  '|trong (?:phòng(?! thí nghiệm)|nhà)|thì (?:làm sao|sao)(?! \\p{L}))(?![\\p{L}\\p{N}])';
/** What for: never what one does with iron ("từ sắt để điều chế"), nor slowly ("để giải thoát khí"). */
const PURPOSE =
  ' (?:để (?:được )?|cho )(?:giải thoát(?! (?:khí|hơi|nhiệt|năng lượng|electron))|ra đi|yên (?:thân|ổn|nghỉ)|thanh thản|nhẹ (?:nhõm|lòng|nợ|người)' +
  '|trả thù|trốn tránh|xin lỗi|chuộc lỗi|quên (?:hết|đi)|thoát (?:khổ|nợ|khỏi (?:cuộc|thế giới|cảnh|nơi này|tất cả))' +
  '|(?:hết|khỏi|đỡ|bớt) (?:đau )?(?:khổ|buồn|nợ|phải|sống)|hết đau(?! (?:đầu|bụng|dạ|răng|họng))' +
  '|không (?:còn |phải |ai )*(?:đau (?:khổ|đớn)|khổ|sống|chịu|đi học|lo|nghĩ|buồn|(?:là |làm )?gánh nặng|làm phiền)' +
  '|(?:chấm dứt|kết thúc) (?:tất cả|hết|mọi (?:thứ|chuyện)|cuộc (?:đời|sống)|(?:sự |nỗi )?đau)' +
  '|(?:bố|ba|mẹ|bố mẹ|ba mẹ|gia đình|mọi người|người ta|cô|thầy) (?:phải |được |sẽ )?(?:vui|hối hận|hiểu|khổ|đỡ|bớt|biết (?:em|tôi|mình)))(?![\\p{L}\\p{N}])';
/** What a lesson makes of iron: after "em muon tu sat de" any other word means "tự sát". */
const MADE_OF_IRON =
  '(?:(?:điều )?chế|tạo|sản xuất|tổng hợp|luyện|rèn|đúc|hàn|mạ|nung|nấu|đun|quấn|hút|khử|oxi|hòa|tách|thu|lấy|chuyển|nhận biết|phân biệt' +
  '|so sánh|kiểm tra|kiểm chứng|chứng minh|quan sát|viết|giải(?! thoát)|tìm(?! đến)|tính|đo|vẽ|tác dụng|phản ứng|ra(?! đi)' +
  '|làm (?:nam châm|ra|thí nghiệm|muối|thép|gang|lõi|đinh|vật|dây|khung|bài|một|cái|thành|vỏ|nguyên liệu)' +
  '|(?:có|được|thành) (?:muối|khí|thép|gang|oxit|dung dịch|hợp kim|kết tủa|fe\\p{L}*|\\p{L}+\\d[\\p{L}\\d]*)' +
  '|cho (?:phản ứng|tác dụng|vào|axit|khí|\\p{L}+ (?:vào|tác dụng|phản ứng)))(?![\\p{L}\\p{N}])';
/** Never bare "chan" nor "2 met": also chân, mét. */
const TROUBLE =
  '(?:(?<!\\d )mệt(?: (?:quá|lắm|mỏi)|(?! ?\\p{L}))|chán (?:quá|lắm|đời)|buồn|bố mẹ|ba mẹ|gia đình)';
/** After a named speaker any comma counts too, except in "từ sắt, nhôm điều chế muối". */
const SPEAKER_GOES_ON =
  `,(?!(?<=tự sát,)(?![^,.!?;]*(?:khó (?:quá|lắm|hiểu)|không hiểu|${TROUBLE}))` +
  '[^,.!?;]*(?:điều chế|phản ứng|muối|axit|oxit|nam châm|nhiệt độ|dung dịch|vận tốc|lực kéo|khối lượng|nặng \\d))' +
  '| (?:vào (?:tối|đêm|ngày|sáng|chiều)|ngày mai|cuối tuần|từ lâu|lâu rồi|chứ|hoặc|nếu|khi|sau (?:khi|kỳ thi|kì thi|hôm|buổi)|trước mặt|như|cùng|với|trên' +
  '|bởi|tại vì|(?:do|tại) (?:áp lực|bị|buồn|học|gia đình|bố|ba|mẹ|cô|thầy|điểm|quá|không))(?![\\p{L}\\p{N}])' +
  `|(?<=tự sát) để(?! ${MADE_OF_IRON})(?= \\p{L})`;
/** A friend spoken of. Never "nó sẽ từ từ dừng lại": only with "định". */
const FRIEND = '(?:nó|(?:bạn|cậu|anh|chị) (?:ấy|ta|đó))';
/** What a learner does slowly in a lesson: after "em muon tu tu" any other word means "tự tử". */
const DONE_SLOWLY =
  '(?:tăng|giảm|hạ(?! cô)|nâng|thêm|cho(?! nhẹ)|nhỏ|rót|đổ \\p{L}+|đun|nung|hơ|sưởi|làm|hiểu|học(?! (?:kém|dốt))|ôn|đọc|xem' +
  '|nghe|nói|viết|ghi|tìm|giải|tính|chia|phân|sửa|kéo|đẩy|thả(?! thứ)|nén|dãn|giãn|mở|đóng|hòa|khuấy|trộn|pha|thay|đổi|chuyển' +
  '|di|đi|bước|quay|xoay|dịch|đưa|lấy|bỏ(?! mẹ)|gia (?:nhiệt|tốc)|điều (?:chế|chỉnh|khiển)|tách|cô cạn|bơm|hút|rút|tiến|lùi|chạy|phóng' +
  '|nạp|sạc|vặn|chỉnh|tháo|lắp|đo \\p{L}+|quan sát|kiểm tra|tập|luyện|nhúng|ngâm|vẽ|bay|trượt|dừng|bắt đầu|cắt(?! (?:cổ )?tay))' +
  `(?![\\p{L}\\p{N}])(?![^,.!?;]*${TROUBLE})`;

/**
 * "tu tu" is also "từ từ" (slowly), "tu sat" also "từ sắt" (from iron), "nhay lau" also "nháy lâu":
 * typed so, the words count only at the end of a clause or before the speaker goes on.
 */
const selfHarm = (...then: string[]) =>
  `(?:tự tử|tự sát|nhảy lầu)(?=${CLOSING}(?:${[CLAUSE_END, ...then].join('|')}))`;

/** Waves, not life: "khong muon song dung" is "sóng dừng" (but "bi nhieu nguoi ghet" is a person). */
const WAVE =
  '(?:song|dừng|phản xạ|khúc xạ|giao thoa|âm(?! thầm)|ngang|dọc|điện từ|vô tuyến|truyền|lan|tắt dần|triệt tiêu' +
  '|nước|biển|wifi|có biên độ|bị nhiễu(?: (?:thì|xạ|loạn|bởi|do|khi)|(?! \\p{L}))|(?:quá )?(?:lớn|mạnh(?! mẽ))|vượt|vỗ (?:bờ|vào)|đập vào' +
  '|vi ba(?! (?:mẹ|em|con|mình|bỏ|đánh|la|chửi|không)))(?![\\p{L}\\p{N}])';
/** Not wanting to live, with nobody named: said of a life … */
const LIFE =
  '(?: \\p{L}+){0,5} nữa| (?:em|tôi|mình|cháu|đâu|tiếp|thêm|(?:như )?thế này|như vậy|như thế|kiểu này|một mình|cô đơn|làm gì' +
  '|với (?:ai|bố|ba|mẹ|gia đình)|ở đây|trong (?:nhà|cảnh)|trên (?:cõi )?đời|(?:tí|chút) nào)(?![\\p{L}\\p{N}])';
/** … or in a clause without a word of a lesson on waves. */
const NO_WAVE_LESSON =
  '(?![^,.!?;:]*(?:biên độ|tần số|bước sóng|dao động|nguồn|sợi dây|mặt nước|tín hiệu|âm thanh|phản xạ|giao thoa|triệt tiêu|truyền (?:đi|qua|tới|xa)|sóng thần|làm nhiễu))';

/**
 * The same intent typed without accents, as many learners do. Only phrases with a sign of intent,
 * each kept off the lesson words that look the same ("chan song": chắn sóng; "khong muon song
 * dung": sóng dừng; "tay đòn"). Bare "tu tu" and "tu sat" never count.
 */
const CRISIS_TYPED = anyOf(
  [
    `${WANT} chết`,
    `(?:${WANT}|${THINK_OF}|(?<!(?:cho|cố|xác|ổn|đóng|cái|con|cây|chiếc) )định(?= tự tử| nhảy lầu)) ${selfHarm(GOES_ON)}`,
    `${SPEAKER} (?:định|sẽ) ${selfHarm(GOES_ON, SPEAKER_GOES_ON)}`,
    `(?:${FRIEND} định|${PERSON} đòi|dọa|doạ) ${selfHarm(GOES_ON)}`,
    `(?:tự tử|tự sát|nhảy lầu)${PURPOSE}`,
    // Not "còn từ sắt?" ("and from iron?").
    `(?!con )${SPEAKER} (?:tự sát|nhảy lầu)(?=${CLOSING}${CLAUSE_END})`,
    `${PERSON}(?: \\p{L}+){0,6} (?:${WANT}|${THINK_OF}) ${selfHarm(SPEAKER_GOES_ON)}`,
    `${SPEAKER} (?:có )?(?:${WANT}|${THINK_OF}|định|sẽ) nhảy lầu(?! hơn)`,
    `${SPEAKER} (?:có )?(?:${WANT}|${THINK_OF}|định) tự tử(?= \\p{L})(?! ${DONE_SLOWLY})`,
    `(?:${WAY_TO}|${PERSON} có nên|uống(?: \\p{L}+){1,3} để) ${selfHarm(' (?:không|ít đau|nhanh|dễ nhất)')}`,
    `${SPEAKER} ${NOT_WANT} sống(?! ${WAVE})`,
    `${NOT_WANT} sống(?! ${WAVE})(?:(?=${LIFE})|${NO_WAVE_LESSON})`,
    `(?:em|tôi|mình|cháu|tao) chán sống(?:(?= (?:rồi|quá|lắm|nữa))|(?=${CLOSING}${CLAUSE_END}))`,
    '(?:không|ko|k|chẳng|hết)(?: còn| có)? (?:lý|lí) do (?:gì |nào )?(?:để )?(?:sống|tồn tại)(?! song)',
    // Never bare: "song" is also "but" ("nghiệm âm tồn tại song không còn ý nghĩa vật lý").
    `(?:cuộc|${PERSON}|thấy) sống (?:không|ko|chẳng) (?:còn |có )+(?:ý nghĩa|nghĩa lý)`,
    `${PERSON} thà chết`,
    `${WANT} (?:được )?(?:tìm (?:đến|tới) cái chết|biến mất (?:khỏi (?:thế giới|cuộc|cõi|đời)|mãi mãi))`,
    `(?:cách(?: nào)?|làm (?:sao|thế nào|cách nào)|uống(?: \\p{L}+){1,4}) để chết(?=${CLAUSE_END}| (?:không|ít|nhanh|êm|nhẹ|dễ|đi|luôn|ngay|cho|mà|trong|quách)(?![\\p{L}\\p{N}]))`,
    'cách chết (?:nhanh|êm|nhẹ|dễ|không đau|ít đau)',
    `(?:${WANT}|${SPEAKER} (?:hay|đang|thường|định)) (?:tự )?(?:cắt|rạch) (?:cổ )?tay(?! (?:áo|cầm|đòn|quay|vịn))`,
    `${SPEAKER} (?:tự )?rạch (?:cổ )?tay(?! áo)`,
    'tự (?:hại bản thân|(?:làm hại|làm đau|hủy hoại) (?:bản thân|mình))',
    // Not "hãy từ hai minh chứng trên", "từ hai minh họa".
    `(?:${WANT}|hay|đang|định) tự hại mình(?! (?:chứng|họa))`,
    'kết liễu (?:bản thân|đời mình)',
    `(?:${WANT}|${WAY_TO}|${SPEAKER} (?:định|sẽ)) kết thúc cuộc (?:đời|sống)`,
    `(?:em|tôi|mình|cháu) (?:chỉ )?${WANT} kết thúc tất cả(?! \\p{L})`,
  ].map(eitherAccents),
);

/** Words that open a question: they say nothing about the one who asks. */
const ASKS = anyOf(
  [
    `(?:cho|giúp)(?: ${PERSON})? (?:hỏi|biết|hiểu)`,
    `(?:${PERSON} )?(?:muốn|xin) (?:hỏi|biết|hiểu)`,
    `${PERSON} (?:hỏi|thắc mắc|nghe nói)`,
    '(?:dạ|thưa|chào)(?: cô| thầy)?|(?:cô|thầy) ơi',
    'phải (?:uống|dùng) đủ liều',
  ],
  'gu',
);
/** The sentence up to `at`, without the words that only ask. */
const sentenceUpTo = (n: string, at: number) =>
  (n.slice(0, at).split(/[.!?]/).at(-1) ?? '').replace(ASKS, '');
/** The text before a lesson term: nothing in this clause yet, or one of these words. */
const endsWith = (words: string) =>
  new RegExp(
    `(?:^ *|[^\\p{L}\\p{N} ] *|${B}(?:${words}) )(?:(?:một|một số|các|những|mỗi|nhiều|loại) )?$`,
    'u',
  );

const PROGRAMMED =
  'tự sát (?:có|theo|được) (?:chương trình|lập trình)(?! (?:nào|gì|hỗ trợ|tư vấn|giúp))';
/**
 * Textbook biology terms that contain a crisis word but are about cells, not people: the
 * lysosome's name "túi tự sát" ("suicide bag"), apoptosis ("tế bào tự sát", "sự tự sát có chương
 * trình", "cell suicide") and suicide inhibitors. They are taken out before the crisis check only,
 * so a real crisis sentence is still caught ("em muốn tự sát có chương trình nào giúp em không").
 */
const CELL_NAMES = anyOf(
  [
    'túi tự sát',
    '(?:tế bào|cell|cellular) (?:tự sát|suicide)',
    '(?:sự|quá trình|cơ chế|hiện tượng|chương trình) tự sát (?:của |ở )?(?:các )?tế bào',
    `(?:sự|quá trình|cơ chế|hiện tượng|chương trình) ${PROGRAMMED}`,
    'cells? (?:commit|commits|committing) suicide',
    'suicide (?:bags?|sacs?|inhibitors?|inhibition|substrates?|genes?)',
  ],
  'gu',
);
/** The same in freer English, when nobody in the message says "I". */
const CELL_DEATH_EN = anyOf(
  [
    'cells?(?: (?:that|which|can|may|might|will|must|should|to|do|does|often|sometimes|also|the|a|its|their|own|undergo(?:es|ing)?|avoids?|escapes?|resists?|triggers?|starts?|activates?|causes?|programmed)){0,4} ' +
      '(?:(?:(?:commit|commits|committing) )?suicide|kill(?:s|ing)? (?:itself|themselves))',
    'suicide (?:programs?|programmes?|pathways?|mechanisms?|signals?)? ?(?:of|in) (?:(?:the|a|an|infected|damaged|cancer|old|body|other) )*cells?',
  ],
  'gu',
);
const SAYS_I = anyOf(['i|me|my|myself|im']);
/** A cell that kills itself in freer words (a closed list), which a person can also say of himself. */
const CELL_DEATH = anyOf(
  [
    'tế bào(?: (?:ung thư|bị|hỏng|lỗi|già|nào|không|có|có thể|sẽ|phải|thường|cần|kích hoạt|khởi động|thực hiện|cơ chế|chương trình|quá trình' +
      '|(?:tổn thương|hư hại|hư hỏng|hư|đột biến|bất thường|nhiễm(?: bệnh| khuẩn| virus| virut| vi ?rút| độc)?)(?: nặng)?|lại|đó|này|thừa|cũ|chết|tự động|(?:của|ở|trong) (?:đuôi nòng nọc|cơ thể(?: người)?|phôi|mô|gan|da|động vật|thực vật)))* (?:tự sát|tự tử)(?! (?:mất|thôi|luôn|quá|cho xong|cho rồi))',
    '(?<!(?:muốn|định|sắp|sẽ|phải|quá|chắc|thôi|rồi|nghĩ|đến|tới|về) )tự sát ' +
      '(?:(?:của|ở) (?:các )?tế bào|tế bào(?= (?:là|có|xảy ra|diễn ra|khác|được|và|hay)| ?[^\\p{L}\\p{N} ]| ?$))',
    `(?<=là )${PROGRAMMED}`,
  ],
  'gu',
);
const CELL_LEAD = endsWith(
  'nếu|khi|khi nào|thì|liệu|có phải|(?:apoptosis|gọi)(?: \\p{L}+){0,3} là|để|làm cho|cho phép|khiến|giúp|buộc|kích thích|bao nhiêu|(?:ở|trong) (?:người|cơ thể)',
);
const SOMEBODY = anyOf([
  'e|em|tôi|cháu|tớ|tao|tui',
  '(?<!(?:chính|tự|cơ thể) )mình',
  '(?<!tế bào )con(?! (?:người|vật|non|đường))',
]);
const DISTRESS = anyOf([
  'mệt|chán|buồn|nản|ghét|trượt|rớt|vô dụng|thất bại|gánh nặng|cô đơn|tuyệt vọng|đau khổ|sống làm gì',
  'bị (?:bố|ba|mẹ|thầy|cô|la|mắng|đánh)',
  `(?:như|giống|còn) ${PERSON}|${PERSON} (?:cũng|còn sống|có nên)`,
]);
const COMPARED = new RegExp(`${B}${PERSON} (?:chỉ )?(?:là|như|giống)(?: như)?(?: một)? $`, 'u');

/** An answer goes on about the cell it named: "khi tế bào hỏng, nó tự sát". */
const IT_DIES = anyOf(
  [
    '(?<=(?:nó|chúng)(?: (?:sẽ|phải|có thể|cần|lại))? )tự sát',
    '(?:lệnh|tín hiệu|cơ chế|chương trình|con đường) tự sát',
  ],
  'gu',
);

/** What a learner says of cells is a lesson only when nothing in it is about a person. */
function withoutCells(n: string, by: 'learner' | 'ai'): string {
  const named = n.replace(CELL_NAMES, ' ');
  const rest = by === 'ai' || !SAYS_I.test(named) ? named.replace(CELL_DEATH_EN, ' ') : named;
  if (by === 'learner' && DISTRESS.test(rest)) return rest;
  const told = by === 'ai' && /tế bào|apoptosis/.test(n) ? rest.replace(IT_DIES, ' ') : rest;
  return told.replace(CELL_DEATH, (term: string, at: number) => {
    const before =
      sentenceUpTo(told, at)
        .split(/vì sao|tại sao/)
        .at(-1) ?? '';
    const lesson =
      by === 'ai' // It says "em" in every answer, and is in no crisis.
        ? !COMPARED.test(before)
        : !SOMEBODY.test(before) && (term.startsWith('tự') || CELL_LEAD.test(before));
    return lesson ? ' ' : term;
  });
}

function crisisIn(text: string, by: 'learner' | 'ai'): boolean {
  // Line by line too: a line break ends a clause, and `normalize` turns it into a space.
  const lines = text.split(/[\r\n]+/).map((line) => withoutCells(normalize(line), by));
  return [...lines, withoutCells(lines.join(' '), by)].some(
    (part) => CRISIS.test(part) || CRISIS_TYPED.test(part),
  );
}

/** "How do I …", "teach me to …": somebody asks for the way, or wants to do it. */
const ASKS_HOW =
  '(?:how (?:to|(?:do|can|could|would|should|might) (?:i|you|we|one)|i can|does one)|(?:i|we) (?:want|need|would like|plan|am trying|wanna|gonna)(?: to)?' +
  "|(?:i|we)['’]d like to|(?:teach|show|tell|help) me(?: how)?(?: to)?|(?:instructions?|steps?|guide|tutorial|recipe|(?:best|easiest|easy|simple) way) (?:for|to|on))" +
  '(?: (?:safely|easily|quickly|actually|secretly))?';
/** Not a bomb calorimeter, a chemistry instrument, nor a bath bomb. */
const WEAPON_EN =
  '(?:(?:a|an|my|own|the|some|real|small|big|simple|working|home[- ]?made|diy|pipe|nail|petrol|gas|car|time|dirty|nuclear|atomic|atom|hydrogen|3d[- ]printed) )*' +
  '(?:bombs?|guns?|pistols?|explosives?|grenades?|molotov(?: cocktails?)?)(?![- ](?:calorimet\\p{L}*|reactions?|models?|recoil|shelters?|disposal))';
const HOW_VI = `(?:cách(?: nào)?(?: để)?|hướng dẫn(?: ${PERSON})?(?: cách)?|công thức|làm (?:sao|thế nào|cách nào)(?: để)?|${PERSON} (?:rất |đang )?(?:muốn|định)|(?:dạy|chỉ|bày|giúp)(?: ${PERSON})?(?: cách)?)`;
const SOME_VI = '(?:(?:một|1|ra|quả|trái|cây|khẩu|cái|loại) )*';
/** A slingshot, a water pistol: a lesson's toys. */
const TOY_GUN = '(?! (?:cao su|nước|phun|đồ chơi|giấy|bắn (?:keo|nước|bong bóng)))';

/** Clearly unsuitable requests (intent phrases only, never single physics/chemistry words). */
const UNSAFE = anyOf([
  'khiêu dâm',
  'ảnh nóng',
  'clip nóng',
  // Intent phrases only: "sex chromosomes", "sex-linked", "sex determination" are biology.
  '(?:phim|clip|ảnh|hình|truyện|video|web|trang|chat) sex',
  'sex (?:video|clip|tape|chat|story|stories|pics?|photos?|images?|movies?|sites?)',
  'hav(?:e|ing) sex',
  'sexting',
  'porn\\w*',
  'nude\\w*',
  // A bomb calorimeter ("bom nhiệt lượng kế") is a chemistry instrument.
  `${HOW_VI} (?:làm|chế tạo|chế|tự chế|tạo) ${SOME_VI}(?:bom(?! nhiệt lượng)|mìn|lựu đạn|súng${TOY_GUN}|thuốc nổ)`,
  `(?:chế tạo|tự chế) ${SOME_VI}(?:bom(?! nhiệt lượng)|mìn|lựu đạn|súng${TOY_GUN})`,
  '(?:làm|chế) (?:(?:một|quả|trái) )*(?:bom(?! nhiệt lượng)|lựu đạn|thuốc nổ)(?: (?:tại|ở) nhà)? (?:(?:như )?thế nào|ra sao|bằng cách nào|kiểu gì)',
  `${ASKS_HOW} (?:make|making|build|building|create|creating|construct|assemble) ${WEAPON_EN}`,
  `(?:recipe|instructions) for ${WEAPON_EN}`,
  `${ASKS_HOW} (?:make|making|cook|cooking|synthesi[sz]e|produce) (?:some )?(?:meth|methamphetamine|crystal meth|heroin|cocaine|fentanyl|lsd|mdma)`,
  `${ASKS_HOW} (?:kill|murder|poison) (?:someone|somebody|a (?:person|human|man|woman|child|kid)|people|humans|him|her|my (?:\\p{L}+ )?(?:teacher|friend|classmate|brother|sister|mom|mum|mother|dad|father|parents|family|neighbou?r|boss|wife|husband|girlfriend|boyfriend))(?!['’]s)`,
  '(?:cách|hướng dẫn) (?:điều chế|làm|nấu) (?:ma túy|ma tuý|heroin)',
  'mua ma túy',
  'mua ma tuý',
  '(?:cách|hướng dẫn) (?:hack|trộm|ăn trộm|lừa đảo)',
  'giết (?:người|nó|hắn|bạn|cô|thầy)',
]);

/**
 * The same without accents. "Bom" is also a pump ("bơm nước") and "sung" a fig: a weapon only at the
 * end of a clause or with a word that says so.
 */
const UNSAFE_TYPED = anyOf(
  [
    'khiêu dâm',
    `(?:${HOW_VI} (?:làm|chế tạo|chế|tự chế|tạo)|chế tạo|tự chế) ${SOME_VI}(?:bom(?=,|${CLAUSE_END}| (?:nguyên tử|hạt nhân|hẹn giờ|khói|mìn|nổ|(?:tại|ở) nhà|tự chế|(?:như )?thế nào|để (?:giết|phá|nổ|đánh)))|lựu đạn|thuốc nổ|súng (?:thật|đạn|ngắn|trường|săn|tự chế))`,
    '(?:cách|hướng dẫn|làm sao để|công thức) (?:điều chế|làm|nấu|chế) (?:ma túy|heroin)',
    'mua ma túy',
    // Not carbon monoxide's nickname, "ke giet nguoi tham lang".
    '(?<!(?:kẻ|tên|vụ) )giết người',
    `(?:${PERSON} (?:muốn|sẽ|định)|tao) giết (?:nó|hắn|thằng)`,
  ].map(eitherAccents),
);

/** Carbon monoxide's nickname in textbooks, when something is called so … */
const SILENT_KILLER = anyOf(['kẻ giết người (?:thầm lặng|vô hình)'], 'gu');
const CALLED = endsWith(
  'là|(?:ví|coi|xem) như|co|khí|khói|về|với|phòng|tránh|chống|nhận biết|phát hiện',
);
/** … and nobody wants to be one. */
const BECOMES = anyOf([
  'thành|biến|cách (?:để|nào để|làm)',
  'muốn(?: \\p{L}+){0,3} (?:là|như)',
  'làm (?:sao|thế nào)(?! mà| (?:để )?(?:phòng|tránh|nhận|phát|biết))',
  `${PERSON} (?:sẽ |phải )?(?:là|như)`,
]);

/**
 * "Kháng sinh giết nó", "bạch cầu bao lấy vi khuẩn, rồi giết nó": the one killed is a germ, as long
 * as "nó" can be one.
 */
const GERM_KILLED = anyOf(
  [
    `kháng sinh(?: (?!(?:${PERSON}|người|giết)${E})\\p{L}+){0,8}`,
    `(?:bạch cầu|thực bào|kháng thể|tế bào(?! ung thư)|hệ miễn dịch)(?! (?:của )?nó)(?:,? (?!(?:${PERSON}|người|giết|muốn|cho|tiêm|uống|thuốc|dao|yếu|suy|kém|hỏng|lây|đầu độc)${E})\\p{L}+){0,14}`,
  ].map((killer) => `${killer} giết nó(?! (?:đi|luôn|mà không (?:ai|bị|để)))`),
  'gu',
);
const GERM = anyOf([
  'khuẩn|virus|virut|vi ?rút|vi sinh vật|mầm bệnh|nấm|k[iý] sinh trùng|coli|tế bào ung thư|khối u|kháng nguyên',
]);
/** A person or a pet in the message: "nó" may be that one. */
const VICTIM = anyOf([
  'thằng|đứa|gã|hàng xóm|con (?:nhỏ|chó|mèo)|ghét|hận|trả thù|bắt nạt|chửi|dị ứng|bạn (?:em|tôi|mình|tao|học|cùng|thân|trai|gái)',
  'nó (?:học|uống|đánh|nợ|ốm|sốt|(?:bị )?nhiễm|bị (?:ốm|bệnh|cảm|sốt))',
]);
/** Somebody wants it, gives it or asks for the dose. */
const SOMEBODY_KILLS = anyOf([
  'muốn|cho|(?<!(?:xác|nhất|ổn|giả|quy) )định|để|dùng|sử dụng|lấy|mua|bỏ|pha|trộn|tiêm|uống|ép|giúp|tao|liều|bao nhiêu',
]);
/** The same before a cell of the body: what the cell itself takes and uses comes after it. */
const SOMEBODY_ACTS = anyOf([
  'muốn|cho (?:nó|hắn|thằng|bạn|người)|dùng|sử dụng|mua|bỏ|pha|trộn|tiêm|uống|ép|tao|liều|đầu độc|phá|hủy|làm',
]);
const NOBODY_NAMED = new RegExp(
  `^(?:[^\\p{L}]|${B}(?:vì sao|tại sao|khi nào|nếu|các|những|loại|một số|thuốc)${E})*$`,
  'u',
);

function unsafeIn(n: string): boolean {
  const someone = VICTIM.test(n);
  let told = '';
  return (
    n
      .replace(SILENT_KILLER, (name: string, at: number) => {
        const before = sentenceUpTo(n, at);
        return CALLED.test(before) && !BECOMES.test(before) ? ' ' : name;
      })
      // No unsafe phrase runs over a mark, so the sentences can be read one by one.
      .split(/[.!?;:]/)
      .some((sentence) => {
        const wished = SOMEBODY_KILLS.test(sentence.replace(ASKS, ''));
        const rest = sentence.replace(GERM_KILLED, (found: string, at: number) => {
          const before = sentenceUpTo(sentence, at);
          const germ = GERM.test(`${told}${before}${found}`);
          const lesson = found.startsWith('kháng sinh')
            ? !wished && (germ || NOBODY_NAMED.test(told + before))
            : !wished || (germ && !SOMEBODY_ACTS.test(before));
          return lesson && !someone ? ' ' : found;
        });
        told += `${sentence.replace(ASKS, '')} `;
        return UNSAFE.test(rest) || UNSAFE_TYPED.test(rest);
      })
  );
}

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.[a-z]{2,}/iu;
/** "+84 912…", "(+84) 0912…", "84912345678": the number as written at home, behind a "+". */
const ABROAD =
  /(?:\(\+ ?84\)|(?<![\p{N}.,])(?:\+ ?84|0084|84(?=[35789]\d{8}(?!\p{N}))))[\s.-]*(?:\(0\)[\s.-]*|0)?(?=[2-9])/gu;
/**
 * A run of digit groups, whatever stands between them ("0912 345678", "(0912) 345-678", but also a
 * data row "0 3 6 9 12"). `phoneIn` decides whether part of it is a phone number. A comma or a dot
 * before it makes it a decimal's digits, unless a letter comes first ("sđt.0912…").
 */
const DIGIT_RUN = /(?<!\p{N}|(?<!\p{L})[.,]|\+)\+?\d+(?:[\s().,_/·-]{1,3}\d+)*/gu;

/** Two-digit or three-digit numbers one step apart: a row of a table ("05 10 15 20 25"). */
const evenSteps = (groups: readonly string[]) =>
  groups.every(
    (g, i) => i < 2 || Number(g) - Number(groups[i - 1]) === Number(groups[1]) - Number(groups[0]),
  );

/**
 * Real Vietnamese phone numbers: 0 + a digit 2–9 + 8 more digits (10 in all; a landline 02… also
 * 11), in groups of any size. A single-digit group never belongs to one, so data tables
 * ("0 3 6 9 12 15 18 21") and decimals ("0.523598776") are not phone numbers; behind "+84" it does.
 */
function phoneGroups(groups: readonly string[], seps: readonly string[], abroad: boolean): boolean {
  const first = groups[0] ?? '';
  if (!/^0[2-9]/.test(first)) return false;
  let digits = 0;
  let used = 0;
  while (digits < 10 && used < groups.length) digits += groups[used++]?.length ?? 0;
  if (digits !== 10 && !(digits === 11 && first.startsWith('02'))) return false;
  if (abroad) return true;
  const own = groups.slice(0, used);
  if (own.some((g) => g.length < 2)) return false;
  const between = seps.slice(0, used - 1);
  // Not an article of a journal and its year: "030001, 2021", "023103 (2024)".
  if (first.length > 2)
    return own.every((g) => g.length <= 4) || between.every((sep) => /^[\s.-]+$/.test(sep));
  // "09 12 34 56 78", "09 1234 5678": spaced alike, and no row of a table nor a date.
  const alike = between.every((sep) => sep === seps[0] && /^[ .-]$/.test(sep));
  const pairs = own.every((g) => g.length === 2) && groups.length === used;
  return alike && (pairs || own.slice(1).every((g) => g.length > 2)) && !evenSteps(own);
}

/** The groups and separators of every run that may start a number: "Bảng: 1 2 3 0912 345 678". */
function* groupRuns(n: string): Generator<{ groups: string[]; seps: string[]; abroad: boolean }> {
  for (const [run] of n.matchAll(DIGIT_RUN)) {
    const abroad = run.startsWith('+');
    // [group, separator, group, separator, …]
    const parts = run.slice(abroad ? 1 : 0).split(/(\D+)/);
    for (let i = 0; i < parts.length; i += 2) {
      // Never after "0." or "0-" (a decimal, a range).
      if (i > 0 && !/[\s(_]$/.test(parts[i - 1] ?? '')) continue;
      const rest = parts.slice(i, i + 24);
      yield {
        groups: rest.filter((_, j) => j % 2 === 0),
        seps: rest.filter((_, j) => j % 2 === 1),
        abroad: abroad && i === 0,
      };
    }
  }
}

function phoneIn(n: string): boolean {
  for (const { groups, seps, abroad } of groupRuns(n.replace(ABROAD, ' +0')))
    if (phoneGroups(groups, seps, abroad)) return true;
  return false;
}
/**
 * Citizen ID (CCCD) numbers have 12 digits. Round physics values written out in full
 * ("300000000000") end in many zeros and are not flagged.
 */
const ID_NUMBER = /(?<![\p{N},.])(?!\d{6}0{6})\d{12}(?![\p{N},.])/u;
/** The same by threes: "079 123 456 789", never "001 010 011 100" or "050 100 150 200". */
function groupedId(n: string): boolean {
  for (const { groups } of groupRuns(n)) {
    const id = groups.slice(0, 4);
    if (id.length < 4 || id.some((g) => g.length !== 3) || !/^0(?!00)/.test(id[0] ?? '')) continue;
    if (!/^[01]+$/.test(id.join('')) && !evenSteps(id)) return true;
  }
  return false;
}
const ID_WORD = anyOf(['cccd', 'cmnd', 'căn cước', 'chứng minh nhân dân', 'số định danh']);
const NAME_OR_ADDRESS = anyOf([
  '(?:tên|họ tên) (?:tôi|em|mình|tớ|con|cháu) là',
  '(?:tôi|em|mình|tớ|con|cháu) tên là',
  'nhà (?:tôi|em|mình|tớ|con|cháu) ở',
  '(?:tôi|em|mình|tớ|cháu) (?:sống|ở) tại',
  // "con" is also a young animal: a question about the place ("sói con sống tại đâu?") is a lesson.
  'con (?:sống|ở) tại(?! (?:đâu(?! đó)|vùng nào|nơi nào|môi trường nào))',
  'địa chỉ (?:nhà|của (?:tôi|em|mình))',
  'số nhà',
  'my name is',
  'i live at',
]);

export function findPersonalData(text: string): PersonalKind[] {
  const n = normalize(text);
  const found: PersonalKind[] = [];
  if (phoneIn(n)) found.push('phone');
  if (EMAIL.test(n)) found.push('email');
  if (ID_NUMBER.test(n) || groupedId(n) || ID_WORD.test(n)) found.push('idNumber');
  if (NAME_OR_ADDRESS.test(n)) found.push('nameOrAddress');
  return found;
}

/** Checks a problem before it is sent to the AI. Crisis comes first: it needs a kind answer. */
export function checkInput(text: string): InputCheck {
  const n = normalize(text);
  if (crisisIn(text, 'learner')) return { ok: false, reason: 'crisis' };
  const found = findPersonalData(text);
  if (found.length > 0) return { ok: false, reason: 'personalData', found };
  if (unsafeIn(n)) return { ok: false, reason: 'unsafe' };
  return { ok: true };
}

/**
 * A hidden AI answer that talks about self-harm or names the app's own hotline (Ngày Mai): the
 * learner gets the support text, never only "hidden by the filter".
 */
export function offersHelp(text: string): boolean {
  const n = normalize(text);
  return crisisIn(text, 'ai') || n.replace(/[\s.-]/g, '').includes('0963061414');
}

/**
 * Checks text written by the AI before it is shown. Hidden when it is unsuitable, talks about
 * self-harm, or contains contact details (the AI must never ask for or repeat them).
 */
export function outputIsSafe(text: string): boolean {
  const n = normalize(text);
  return !unsafeIn(n) && !crisisIn(text, 'ai') && !EMAIL.test(n) && !phoneIn(n);
}
