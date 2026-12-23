import { describe, expect, it } from 'vitest';
import { translate, type MessageKey } from '@/app/i18n';
import { normalizeForSearch, subSims } from '@/app/catalog';
import type { ChatMessageRecord } from './chatStore';
import { latestTopic, questionBefore, topicForText } from './topicLink';

const user = (content: string, prompt?: string) => ({
  role: 'user',
  content,
  ...(prompt ? { prompt } : {}),
});
const teacher = (content: string) => ({ role: 'assistant', content });

describe('answer → simulation link (audit EDU-03)', () => {
  it('finds the topic the question names, without accents too', () => {
    expect(
      topicForText('Vì sao nhiễm sắc thể phải nhân đôi trước khi tế bào nguyên phân?', 'vi')?.id,
    ).toBe('mitosis');
    expect(topicForText('Thả một vật rơi tự do từ 20 m', 'vi')?.id).toBe('freeFall');
    expect(topicForText('can bang phuong trinh H2 + O2', 'vi')?.id).toBe('equationBalancing');
  });

  it('finds a simulation of a lesson’s row by its names (#454)', () => {
    for (const q of ['Làm sao để đo g?', 'Cổng quang hoạt động thế nào?', 'cong quang la gi'])
      expect(topicForText(q, 'vi'), q).toEqual({
        id: 'gravityTiming',
        title: 'Đo gia tốc rơi tự do',
      });
    for (const q of ['Trò thước rơi', 'Thời gian phản xạ của em là bao nhiêu?'])
      expect(topicForText(q, 'vi')?.id, q).toBe('reactionRuler');
    expect(topicForText('How do I measure g?', 'en')?.id).toBe('gravityTiming');
    expect(topicForText('What is the human reaction time?', 'en')?.id).toBe('reactionRuler');
  });

  it('a textbook called “Cánh Diều” is not the kite', () => {
    expect(topicForText('Giảm phân trong sách Cánh Diều', 'vi')?.id).toBe('meiosis');
    expect(topicForText('Vì sao thả diều phải giữ dây?', 'vi')?.id).toBe('kiteBalance');
    expect(topicForText('How do I hold a kite string?', 'en')?.id).toBe('kiteBalance');
    for (const q of ['Bai nay day dieu gi?', 'Trong gio hoc nay co dieu gi moi?'])
      expect(topicForText(q, 'vi')?.id, q).not.toBe('kiteBalance');
  });

  it('the two meters are named by their practical, not by every question on adding forces', () => {
    expect(topicForText('Dùng hai lực kế kéo vòng dây thế nào?', 'vi')?.id).toBe('ringMeters');
    expect(topicForText('How do two force meters hold a ring?', 'en')?.id).toBe('ringMeters');
    for (const q of [
      'Tổng hợp lực là gì?',
      'Lực kế dùng để đo gì?',
      'Vì sao dây cao su bị giãn?',
      'Mắc hai lò xo nối tiếp thì sao?',
    ])
      expect(topicForText(q, 'vi')?.id, q).not.toBe('ringMeters');
  });

  it('bubbles and a ball held under water are not the rising ball', () => {
    expect(topicForText('Vì sao quả bóng nổi lên khi thả trong nước?', 'vi')?.id).toBe('ballRise');
    for (const q of [
      'Vì sao nước sôi có bong bóng nổi lên?',
      'Cho Zn vào HCl thấy bong bóng nổi lên, viết phương trình',
      'Vì sao bóng dưới nước của cái cây bị lộn ngược?',
    ])
      expect(topicForText(q, 'vi')?.id, q).not.toBe('ballRise');
    expect(
      topicForText('a rubber ball under water at 5 m depth: what is the pressure?', 'en')?.id,
    ).not.toBe('ballRise');
  });

  it('an air cushion alone is not the air track', () => {
    expect(topicForText('Đường đệm khí dùng để làm gì?', 'vi')?.id).toBe('airTrack');
    for (const q of ['Giày có đệm khí để làm gì?', 'Tàu đệm khí chạy thế nào?'])
      expect(topicForText(q, 'vi')?.id, q).not.toBe('airTrack');
  });

  it('names of the friction simulations are not everyday words', () => {
    expect(topicForText('Vì sao thùng hàng trượt trên xe ben?', 'vi')?.id).toBe('dumpBed');
    expect(topicForText('Túi đậu dừng ở đâu khi đẩy túi đậu?', 'vi')?.id).toBe('bagSlide');
    for (const q of [
      'Hai xe bên nhau chuyển động thế nào?',
      'Tui dau hieu bai nay',
      'Một bao đậu nặng 50 kg có trọng lượng bao nhiêu?',
    ])
      expect(['dumpBed', 'bagSlide'], q).not.toContain(topicForText(q, 'vi')?.id);
    expect(topicForText('A dump truck accelerates from rest', 'en')?.id).not.toBe('dumpBed');
    // The bag of the lesson never leaves the floor: a throw is not about it.
    expect(
      topicForText('Ném túi đậu với v0 = 5 m/s, góc 30° thì tầm xa bao nhiêu?', 'vi'),
    ).toBeNull();
    expect(topicForText('A bean bag is thrown horizontally from a table', 'en')).toBeNull();
  });

  it('the library finds the friction simulations by "ma sát" and "friction"', () => {
    for (const [locale, query] of [
      ['vi', 'ma sát'],
      ['vi', 'lực ma sát'],
      ['en', 'friction'],
    ] as const) {
      const t = (key: MessageKey) => translate(locale, key);
      const found = subSims('newtonLaws').filter((s) =>
        normalizeForSearch(t(s.wordsKey)).includes(normalizeForSearch(query)),
      );
      expect(
        found.map((s) => s.id),
        query,
      ).toEqual(expect.arrayContaining(['dumpBed', 'bagSlide']));
    }
  });

  it('the reaction time of a chemistry question is not the falling ruler', () => {
    for (const q of [
      'How does temperature affect the reaction time?',
      'Why does a catalyst shorten the reaction time?',
      'What is the reaction time of sodium with water?',
    ])
      expect(topicForText(q, 'en'), q).toBeNull();
  });

  it('a very short name needs its accents: "tăng do g" is not "đo g"', () => {
    expect(topicForText('Vận tốc tăng do g không đổi', 'vi')).toBeNull();
  });

  it('prefers the most specific title and needs whole words', () => {
    // "Giảm phân" is a topic of its own, not "phân".
    expect(topicForText('Giảm phân khác nguyên phân thế nào?', 'vi')?.id).toMatch(
      /meiosis|mitosis/,
    );
    expect(topicForText('Lực ma sát nghỉ là gì?', 'vi')).toBeNull();
    expect(topicForText('phân tích đề bài', 'vi')).toBeNull();
  });

  it('keeps the accents the learner typed ("giảm phần" is not "giảm phân")', () => {
    expect(topicForText('Sau va chạm, cơ năng bị giảm phần lớn do ma sát?', 'vi')).toBeNull();
    expect(topicForText('Giảm phân tạo ra mấy tế bào con?', 'vi')?.id).toBe('meiosis');
    // Typed without any accent: folded, so the topic is still found.
    expect(topicForText('giam phan tao ra may te bao con?', 'vi')?.id).toBe('meiosis');
    // Composed or decomposed accents are the same text.
    expect(topicForText('Giảm phân là gì?'.normalize('NFD'), 'vi')?.id).toBe('meiosis');
  });

  it('accepts the old tone position and words typed without accents in an accented question', () => {
    // "hoá" (old style) is the title's "hóa".
    expect(topicForText('Giải thích cân bằng hoá học & Le Chatelier', 'vi')?.id).toBe(
      topicForText('Giải thích cân bằng hóa học & Le Chatelier', 'vi')?.id,
    );
    expect(topicForText('Giải thích cân bằng hoá học & Le Chatelier', 'vi')).not.toBeNull();
    expect(topicForText('Em chưa hiểu giam phan', 'vi')?.id).toBe('meiosis');
    // One accented word that differs still blocks the match.
    expect(topicForText('Em chưa hiểu giảm phần này', 'vi')).toBeNull();
  });
});

describe('which question the link follows', () => {
  it('a new question without a topic drops the old link', () => {
    const messages = [
      user('Vì sao NST nhân đôi trước nguyên phân?'),
      teacher('Để mỗi tế bào con nhận đủ bộ NST.'),
      user('Lực ma sát nghỉ là gì?'),
      teacher('Là lực giữ vật đứng yên trên mặt tiếp xúc.'),
    ];
    expect(latestTopic(messages, 'vi')).toBeNull();
  });

  it('a short new question of its own also drops the old link', () => {
    const messages = [
      user('Vì sao NST nhân đôi trước nguyên phân?'),
      teacher('Để mỗi tế bào con nhận đủ bộ NST.'),
      user('Ma sát là gì?'),
      teacher('Là lực cản chuyển động giữa hai mặt tiếp xúc.'),
    ];
    expect(latestTopic(messages, 'vi')).toBeNull();
  });

  it('a short reply to the teacher keeps the topic of the question before it', () => {
    const messages = [
      user('Vì sao NST nhân đôi trước nguyên phân?'),
      teacher('Để mỗi tế bào con nhận đủ bộ NST. Em thử nói xem NST xếp hàng ở kì nào?'),
      user('Ở kì giữa ạ.'),
      teacher('Đúng rồi!'),
    ];
    expect(latestTopic(messages, 'vi')?.id).toBe('mitosis');
    // A hesitant answer with "?" still answers the teacher's question.
    const hesitant = [...messages.slice(0, 2), user('Kì giữa ạ?'), teacher('Đúng rồi!')];
    expect(latestTopic(hesitant, 'vi')?.id).toBe('mitosis');
  });

  it('quick buttons ("Chậm hơn") rework the same question, even several in a row', () => {
    const messages = [
      user('Thả một vật rơi tự do từ 20 m'),
      teacher('Vật chạm đất sau khoảng 2 s.'),
      user('Chậm hơn', 'Giải thích lại chậm hơn, chia thành nhiều bước nhỏ.'),
      teacher('Bước 1…'),
      user('Cho ví dụ', 'Cho một ví dụ đời thường.'),
      teacher('Ví dụ…'),
    ];
    expect(latestTopic(messages, 'vi')?.id).toBe('freeFall');
  });

  it('a question about part of the board is the learner’s own words, never a quick button', () => {
    // ChatPanel keeps what was circled in `boardRef`, never in `prompt`: the question is judged by
    // what the learner wrote, like any other.
    const lesson: ChatMessageRecord[] = [
      { id: 'q', role: 'user', content: 'Rơi tự do là gì?' },
      { id: 'a', role: 'assistant', content: 'Là chuyển động chỉ chịu trọng lực.' },
    ];
    const aboutBoard: ChatMessageRecord = {
      id: 'b',
      role: 'user',
      content: 'Vì sao ở đây lại có một phần hai vậy thầy?',
      boardRef: { face: 0, ids: ['f1'], excerpt: '$s = \\frac{1}{2} g t^2$' },
    };
    expect(aboutBoard.prompt).toBeUndefined();
    expect(latestTopic([...lesson, aboutBoard], 'vi')).toBeNull();
    expect(questionBefore(aboutBoard.content, lesson)).toBeNull();
    // The same words sent by a quick button would rework the lesson's question.
    expect(latestTopic([...lesson, { ...aboutBoard, prompt: 'Giải thích lại' }], 'vi')?.id).toBe(
      'freeFall',
    );
  });

  it('the newest question that names a topic wins', () => {
    const messages = [
      user('Thả một vật rơi tự do từ 20 m'),
      teacher('…'),
      user('Vì sao NST nhân đôi trước nguyên phân?'),
      teacher('…'),
    ];
    expect(latestTopic(messages, 'vi')?.id).toBe('mitosis');
  });
});
