# Dáng tay trong SimLab 3D: mô hình đã train (17/12/2026)

Trong SimLab 3D, dáng bàn tay (giơ ngón trỏ, xòe, nắm, chụm, không dáng nào) do một mạng nơ-ron nhỏ
đọc, không còn do luật viết tay. Mạng chỉ nhận tọa độ 21 khớp mà MediaPipe đã tìm được trên máy; nó
không nhận hình, không nhận ra người, không lưu và không gửi gì.

- **Mã:** `src/input/hand/signs.ts` (chạy trong app), `data/hand_sign_model.json` (3.701 con số, tệp
  sinh ra, không sửa tay), `scripts/gestures/hand_signs.py` (train và chấm), dùng ở
  `src/app/game/gameHand.ts`. Con trỏ trong các bài học, và con trỏ trên các bảng của game
  (`game/src/platform/handCursor.ts`), vẫn dùng `grasp.ts`; `classifyHand` giữ nguyên
  vì là mốc so sánh đã đăng ký trong `docs/gesture-eval/plan-v1.md`.
- **Không phải dữ liệu tay của nhóm.** Không có bản ghi nào trong `scripts/data/gesture_training/` được
  dùng ở đây.

## Dữ liệu

HaGRIDv2 (Kapitanov và cộng sự, https://github.com/hukenovs/hagrid), tệp
`annotations_with_landmarks/annotations.zip`: 719.041.314 byte, MD5
`46682b480699c04717821a58b0a192df` (khớp với máy chủ), tải ngày 17/12/2026 khi người dùng đồng ý. Tệp chỉ có nhãn và tọa độ
khớp (do chính MediaPipe đọc từ ảnh), không có ảnh. Tệp còn ghi tuổi, giới tính, chủng tộc do máy đoán:
script mở tệp nhưng **không dùng và không giữ lại** các mục đó. Dữ liệu tải về không nằm trong kho mã.

- Train trên 801.158 bàn tay của 52.239 người; chấm trên 162.878 bàn tay của **4.099 người mạng chưa thấy
  bao giờ** (phần `test` của HaGRID; người có ở cả hai phần bị bỏ khỏi phần train).
- 28 dáng của HaGRID được gộp thành 5 dáng của app (`SIGNS` trong script). Dáng làm bằng hai tay bị bỏ,
  trừ `thumb_index2`: mỗi bàn tay của dáng đó là một ngón trỏ và ngón cái giơ lên.
- Dữ liệu không ghi khung hình của từng ảnh rộng hay cao; script đoán cho từng người từ hình dạng lòng bàn
  tay. Hình mẫu của lòng bàn tay chỉ lấy từ những người dùng để train.

## Kết quả trên người chưa thấy

Chấm theo việc game làm (chụm tay và không dáng nào đều là "không làm gì"). "Nhận ra": trong số bàn tay làm
dáng đó, bao nhiêu được đọc đúng. "Đọc trúng": trong số lần nói là dáng đó, bao nhiêu lần đúng.

| Dáng             | Luật cũ: nhận ra | Luật cũ: đọc trúng | Mô hình: nhận ra | Mô hình: đọc trúng |
| ---------------- | ---------------- | ------------------ | ---------------- | ------------------ |
| Giơ ngón trỏ     | 86,3 %           | 92,6 %             | 97,2 %           | 99,3 %             |
| Xòe tay          | 90,6 %           | 49,2 %             | 99,5 %           | 99,1 %             |
| Nắm tay          | 99,3 %           | 23,1 %             | 99,3 %           | 97,8 %             |
| Không làm gì     | 63,4 %           | 95,1 %             | 97,9 %           | 99,8 %             |
| **Tất cả, đúng** | **72,6 %**       |                    | **98,1 %**       |                    |

Mô hình chỉ trả lời khi chắc từ 80 % trở lên. Với 1,5 % bàn tay nó nói "không chắc" (bảng trên tính là
sai), khi đó game giữ lệnh đang làm, tối đa 1 giây (`DOUBT` trong `play.ts`); đọc sai hẳn là 0,5 %. Luật cũ
hay đọc nhầm nhất: bàn tay để nghỉ (đúng 6,9 %, phần lớn đọc thành xòe, làm góc nhìn trôi; mô hình 95,2 %) và
ngón cái giơ lên hay chĩa xuống (đúng dưới 1 %, đọc thành nắm, tức là bấm E).

## Giới hạn

- Cột "luật cũ" là phép gần đúng: app chạy luật trên khớp 3D, HaGRID chỉ có khớp 2D.
- HaGRID là **ảnh chụp** người giơ tay tạo dáng, không phải phim: tay đang chuyển động nhanh, bị nhòe hay
  khuất có thể đọc kém hơn. Nhãn khớp do MediaPipe đoán, nên mô hình không sửa được lỗi của MediaPipe.
- Khó nhất là ngón trỏ chỉ thẳng vào camera (94,3 %).
- Số của tập HaGRID không phải số của nhóm và không thay cho kế hoạch chấm `plan-v1.md`.
- **Bàn tay bị mép dưới cắt (18/12/2026):** khi lòng bàn tay còn trong hình, mạng vẫn đọc dáng, trên cả những khớp
  ngoài hình mà MediaPipe đoán. Trên video IPN Hand do app tự đọc (dưới đây), với những bàn tay như thế mạng nói
  "không chắc" nhiều hơn (người chỉ tay: 34,5 %, so với 16,6 % khi cả bàn tay trong hình) và ít đọc thành nắm hơn
  (lúc không làm cử chỉ nào: 4,7 %, so với 11,4 %). Không chắc thì không có lệnh mới; số lần bấm E mỗi phút trên cả
  bộ video gần như không đổi (2,46 → 2,49). Nhưng lúc không làm cử chỉ nào, những bàn tay bị cắt như thế hay bị đọc
  thành ngón trỏ hơn (8,5 %, so với 5,0 %): đó là phần lớn chỗ nhân vật đi hoặc xoay nhầm tăng thêm trong game (4,0 % →
  5,3 % thời gian, `docs/GAME.md`; chỉ đổi luật năm hướng mà không đọc bàn tay bị cắt thì 4,5 %). Đo bằng một script
  thử trên máy phát triển, không nằm trong repo.

## Cú vung của nắm tay (thử nghiệm, 18/12/2026)

Đẩy tới trước, vung sang trái, sang phải, vung nhanh lên: một mạng nhỏ thứ hai (3.317 con số) đọc đường đi
và độ lớn của bàn tay và lòng bàn tay trong 0,6 giây vừa qua. Nó không xem ngón tay; `play.ts` chỉ nhận cú vung
khi tay đang nắm, theo dõi riêng từng tay.

- **Mã:** `src/input/hand/swings.ts`, `data/hand_swing_model.json` (tệp sinh ra), `scripts/gestures/hand_swings.py`,
  `scripts/gestures/ipn_hands.py` (dữ liệu người thật), `scripts/gestures/read-videos.mjs` (đọc tay trong video).
- **Một nửa dữ liệu train là cánh tay mô phỏng:** người cao thấp, camera đặt khác nhau, 8–30 lần đọc mỗi giây, khớp
  rung, có hình bị mất; cùng bảy kiểu cử động khác (mang đi chậm, chéo, hạ tay, kéo về, xoay cổ tay, vẽ vòng, đứng
  yên) để mạng học cách không báo. Khoảng hai phần ba số cánh tay đó ở trọn trong hình. Một phần năm số cú vung
  đến ngay sau một cú cùng phía, khi tay vừa đưa về: thiếu chúng, năm cú vung cách nhau 0,6 giây chỉ được tính
  là một.
- **Nửa kia là người thật:** 36 người trong video công khai của IPN Hand (dưới đây) ném sang trái, sang phải, ném lên
  trước webcam, phần lớn bằng tay mở, và làm các cử chỉ khác; tay của họ do chính bộ đọc tay của app đọc, 15 lần mỗi
  giây (đọc trước ngày 18/12/2026, khi bộ đọc chưa bỏ tay của người khác trong hình: đọc lại nay có thể hơi
  khác). **Không ai trong đó đẩy nắm tay tới trước**, nên cú đẩy chỉ học từ cánh tay mô phỏng. Nhiều người đưa ngón tay tới trước để "bấm", trông như một cú đẩy; vì vậy dữ liệu người
  thật chỉ dạy "đây không phải đẩy" ở những lúc họ đang ném.

Khi nào một cú vung được tính (`createSwings`):

- Mạng chắc từ 70 % trong hai lần đọc liên tiếp. Cú đẩy còn phải làm **lòng bàn tay** to ra ít nhất 10 %: khi mở tay,
  các ngón duỗi ra cũng làm cả bàn tay to lên.
- Đường đi của tay **trước khi nắm lại** không tính. Với tay tới rồi nắm để cầm đồ không phải là ném.
- Vung sang một bên rồi đưa tay về, dù giữ lâu bao nhiêu, về làm hai chặng (dừng giữa đường) hay về quá chỗ cũ một
  chút, không phải là vung ngược lại. Muốn vung ngược thì để tay nghỉ gần chỗ cũ (cách chưa tới một phần tư quãng tay
  vừa đi) khoảng 0,3 giây, hoặc mở tay ra rồi nắm lại, hoặc vung qua khỏi chỗ cũ hẳn (gần một nửa quãng tay vừa đi).
- Cùng một cú vung thì phải cách nhau 0,6 giây. Hai cú khác nhau (giơ lên lấy đà rồi ném) chỉ cần cách 0,3 giây; gần hơn
  thì đó là một cú đi chéo, chỉ tính cú đầu. Năm cú vung cùng phía liên tiếp (tay mô phỏng, cả 15 lẫn 30 lần đọc mỗi
  giây): cách nhau 0,65 giây trở lên thì tính đủ năm, cách 0,6 giây thì bốn.

| Đo trên                                                                                             | Luật viết tay   | Bản 17/12 (chỉ mô phỏng) | Mạng này                |
| --------------------------------------------------------------------------------------------------- | --------------- | ------------------------ | ----------------------- |
| 12 người thật mạng chưa thấy, 123 cú ném ngang và ném lên, 15 / 7,5 lần đọc mỗi giây: nhận được     | 3,3 % / 2,4 %   | 3,3 % / 2,4 %            | **69,1 % / 52,8 %**     |
| … báo thành một cú khác                                                                             | 38,2 % / 27,6 % | 25,2 % / 10,6 %          | 1,6 % / 0,8 %           |
| … báo nhầm mỗi phút làm cử chỉ khác (bấm, chỉ, thu phóng; tay không nắm)                            | 7,90 / 5,03     | 1,83 / 0,58              | 1,75 / 0,69             |
| … báo nhầm mỗi phút không làm cử chỉ nào                                                            | 3,02 / 1,55     | 1,55 / 0,71              | 1,59 / 0,71             |
| 36.000 người mô phỏng chưa thấy, từng cú vung một, tay ở trong hình: nhận được                      | 62,7 %          | 77,9 % (đẩy tới 68,1 %)  | 77,3 % (đẩy tới 62,4 %) |
| … báo nhầm mỗi phút cử động khác                                                                    | 2,15            | 0,53                     | 0,64                    |
| MediaPipe đọc một người vẽ 3D, qua mã của app, từng cử động một, 17 / 8 lần đọc mỗi giây: nhận được | (không đo)      | (không đo lại)           | 26 / 16 trên 56         |
| … báo nhầm ở 56 cử động khác                                                                        | (không đo)      | (không đo lại)           | 0 / 0                   |

Cột luật và cột cuối, ở các dòng về người thật và người mô phỏng, do script tính và ghi trong tệp mô hình. Cột
17/12 được tính bằng mã của chính bản đó, trên cùng những người và cùng những cánh tay mô phỏng. Hai dòng về người
vẽ được đo riêng trên máy phát triển bằng một công cụ không nằm trong repo.

**Cách train được chọn trên chính 36 người để học**, không trên 12 người để chấm: chia 36 người thành ba nhóm, mỗi
lần train trên hai nhóm và chấm 396 cú ném của nhóm còn lại. Với cách gán nhãn cũ, mạng nhận 65,9 % / 46,5 % (15 /
7,5 lần đọc mỗi giây). Cho nhãn cú ném kéo dài tới khoảng một phần tư giây sau cú vung, mạng nhận 70,4 % / 58,8 %.
Thêm các cú vung liền nhau cùng phía, mạng nhận 70,7 % / 59,1 % (chấm bằng luật báo trước khi sửa chỗ tay về hai chặng). Mạng không báo chậm hơn: trung vị 0,27 giây sau
khi tay bắt đầu ném, ở 15 lần đọc mỗi giây. Mạng to gấp ba (96 và 64 nút) không làm tốt hơn. 12 người để chấm đã
được chấm vài lần trong đêm, với các bản trước, nên số trên họ có thể đẹp hơn thật một chút. Các lần chia ba nhóm
chạy bằng script thử trên máy phát triển, không nằm trong repo: `hand_swings.py` chỉ train một lần rồi chấm 12 người.

**Cần biết khi đọc các số này:**

- **Người thật ở đây không nắm tay và không chơi SimLab.** Họ ném bằng tay mở trước webcam của họ, cú ném rất ngắn
  (cả cú đi chừng một cỡ bàn tay; luật viết tay vì thế gần như không nhận được). Chưa ai thử cú vung bằng **nắm tay
  thật trong game**: có số đó rồi mới bỏ chữ "thử nghiệm".
- **Cú đẩy tới để ném còn yếu nhất** và chưa có số nào trên người thật. Trên người vẽ, mạng chỉ nhận 1 trong 14 cú;
  ở 6 cú trong số đó, MediaPipe mất dấu tay lúc tay lao tới gần camera. Học thêm người thật (không ai đẩy tới) làm
  cú đẩy của người mô phỏng giảm từ 68,1 % xuống 62,4 %.
- **Máy chậm:** ở 8–13 lần đọc mỗi giây, trên người mô phỏng mạng chỉ còn nhận 65,3 % (đẩy tới 50,1 %); ở 18–30
  lần là 82,9 % (đẩy tới 68,0 %). Trên người thật: 69,1 % ở 15 lần, 52,8 % ở 7,5 lần.

**Dữ liệu người thật:** IPN Hand (Benitez-Garcia, Olivares-Mercado, Sanchez-Perez và Yanai, "IPN Hand: A Video Dataset
and Benchmark for Real-Time Continuous Hand Gesture Recognition", ICPR 2020); mô tả và đường dẫn tải:
https://github.com/GibranBenitez/IPN-hand. Dùng 200 video (năm tệp nén, 4.943.719.526 byte), danh sách cử chỉ
(`Annot_List.txt`) và danh sách người để chấm (`Video_TestList.txt`), tải ngày 17 và 18/12/2026 khi người dùng đồng ý.
Video có khuôn mặt người quay: chỉ nằm trên máy phát triển, không trong kho mã; `read-videos.mjs` đọc chúng ngay trên máy
và chỉ ghi lại tọa độ khớp bàn tay. Bỏ ra 27 video có số hình lệch với danh sách cử chỉ, vì không biết cử chỉ nằm ở đâu.

Một bản trước của mạng này (18/12, chưa gộp; không phải bản 17/12 trong bảng) dùng tệp tọa độ có sẵn của IPN HandS,
một bộ khác làm từ cùng các video. Các hình của nó được đánh số khác danh
sách cử chỉ ở 88 trong 200 video, nên nhiều cú ném bị đánh dấu sai chỗ, và số nhận được ghi ở đây khi đó (73,1 % / 64,1 % /
53,2 %) **không đúng**. Tác giả bộ dữ liệu cũng dặn không dùng lẫn hai bộ.

## Train lại

Tải `annotations.zip` theo đường dẫn ở trang của HaGRID, rồi (máy có card NVIDIA, khoảng 3 phút):

```powershell
node scripts/gestures/py.mjs scripts/gestures/hand_signs.py <đường dẫn tới annotations.zip>
```

Lệnh ghi lại `data/hand_sign_model.json` và tệp so khớp `tests/fixtures/gestures/hand-signs-golden.json`
(`signs.test.ts` kiểm tra mã trong app tính ra đúng các số của PyTorch). `drawn-hands.json` là ba bàn tay
vẽ 3D do MediaPipe đọc, không phải của người nào.

Cú vung: tải các tệp của IPN Hand ở trên, giải nén video vào một thư mục, mở `npm run dev`, rồi (cần ffmpeg; đọc video
khoảng hai giờ, train khoảng 10 phút):

```powershell
node scripts/gestures/read-videos.mjs <thư mục video> <thư mục dữ liệu>/app15
node scripts/gestures/py.mjs scripts/gestures/hand_swings.py <thư mục dữ liệu, có cả hai danh sách>
```

## Giấy phép

Bộ dữ liệu dùng giấy phép riêng của HaGRID (viết lại từ CC BY-SA 4.0; bản tiếng Anh:
https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf): được dùng, sửa, chia sẻ, không có điều
khoản cấm dùng thương mại, với điều kiện ghi nguồn, nói rõ đã thay đổi gì, và bản chuyển thể phải dùng cùng giấy phép. Tệp
`data/hand_sign_model.json` ghi nguồn và giấy phép đó trong chính nó. Việc trọng số có phải "bản chuyển
thể" không: chưa có kết luận, xem `docs/LEGAL_COMPLIANCE.md` §2l.

README của IPN Hand ghi giấy phép CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) cho "data and annotations":
ghi nguồn và nói rõ đã thay đổi gì. Video có nằm trong đó không thì chưa rõ (`docs/LEGAL_COMPLIANCE.md` mục 36). Ở đây:
MediaPipe đọc bàn tay trong video, chỉ lấy vị trí và độ lớn của một bàn tay, rồi train thành trọng số. Nguồn ghi trong `data/hand_swing_model.json`.
