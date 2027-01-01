# Dáng tay trong SimLab 3D: mô hình đã train (17/12/2026, train lại 18/12/2026)

Trong SimLab 3D, dáng bàn tay (giơ ngón trỏ, chữ V, xòe, nắm, chụm, không dáng nào) do một mạng nơ-ron nhỏ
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

**Ảnh chụp: HaGRIDv2** (Kapitanov và cộng sự, https://github.com/hukenovs/hagrid), tệp
`annotations_with_landmarks/annotations.zip`: 719.041.314 byte, MD5
`46682b480699c04717821a58b0a192df` (khớp với máy chủ), tải ngày 17/12/2026 khi người dùng đồng ý. Tệp chỉ có nhãn và tọa độ
khớp (do chính MediaPipe đọc từ ảnh), không có ảnh. Tệp còn ghi tuổi, giới tính, chủng tộc do máy đoán:
script mở tệp nhưng **không dùng và không giữ lại** các mục đó. Dữ liệu tải về không nằm trong kho mã.

- Train trên 801.158 bàn tay của 52.239 người; chấm trên 162.878 bàn tay của **4.099 người mạng chưa thấy
  bao giờ** (phần `test` của HaGRID; người có ở cả hai phần bị bỏ khỏi phần train).
- 28 dáng của HaGRID được gộp thành 6 dáng của app (`SIGNS` trong script; chữ V là dáng thứ sáu từ 18/12/2026). Dáng làm bằng hai tay bị bỏ,
  trừ `thumb_index2`: mỗi bàn tay của dáng đó là một ngón trỏ và ngón cái giơ lên.
- Dữ liệu không ghi khung hình của từng ảnh rộng hay cao; script đoán cho từng người từ hình dạng lòng bàn
  tay. Hình mẫu của lòng bàn tay chỉ lấy từ những người dùng để train.

**Video webcam: IPN Hand** (thêm ngày 18/12/2026; cùng bộ dữ liệu với phần cú vung bên dưới, nguồn và cách đọc
ghi ở đó). Bản 17/12 chỉ học từ ảnh và đọc tay thật trước webcam kém hơn trên ảnh: người chỉ ngón trỏ chỉ được
đọc là "giơ ngón trỏ" 76,6 % số lần (trên ảnh 97,2 %), ngón trỏ chĩa về camera có khi bị đọc thành nắm tay. Mạng
học thêm tọa độ bàn tay mà chính bộ đọc tay của app thấy trong video, 15 lần mỗi giây. Bản train chỉ dùng những
lần bàn tay nằm trọn trong hình; trò chơi hiện cũng đọc được dáng khi bàn tay chỉ bị cắt ở mép dưới. Học từ 36 người
trong danh sách train của bộ (132 video):

- chỉ bằng một ngón trỏ (`B0A`) → giơ ngón trỏ: 59.676 lần đọc;
- mở tay hai lần (`G07`) → xòe tay, chỉ những lần bốn ngón thẳng (theo luật cũ, trên hình 2D): 2.044 lần đọc;
- không làm cử chỉ nào (`D0X`) → không dáng nào: 17.597 lần đọc. Bỏ ra những lần luật cũ thấy là nắm tay:
  người để tay nghỉ có khi nắm lại, và dạy những lần đó là "không làm gì" làm nắm tay khó bấm E hơn;
- chỉ bằng hai ngón (`B0B`) hướng về camera → không dáng nào: đây không phải chữ V dựng đứng. Các dáng `peace`,
  `peace_inverted`, `two_up`, `two_up_inverted` của HaGRID được học thành pose `two`.

**Dùng pose `two` để lùi (quyết định người dùng 18/12/2026):** ngón trỏ và ngón giữa dựng thành chữ V là lệnh lùi
trong game (`SIGNS.two` → `back`); mạng được train lại với sáu pose (thêm `two`). Bản train giữ `B0B` là
`nothing`: người dùng chọn mức đóng góp này trên người `val` của HaGRID và người train của IPN Hand, không dùng
người test. Gán `B0B` thành `two` làm mạng không chắc hơn với một ngón (webcam đọc là `point` 76.9 %, `nothing`
80.9 %); bỏ hẳn `B0B` làm tay nghỉ đi nhầm 6.8 % thay vì 3.7 %.

12 người trong danh sách test của bộ (41 video) chỉ để chấm. Phần IPN Hand góp vào mỗi dáng bao nhiêu (1, 2
hay 3 phần, `SHARE` trong script) được chọn trên chính 36 người để học (ba lần, mỗi lần học hai phần ba và chấm
phần còn lại) và trên người phần `val` của HaGRID, không trên người để chấm. Góp nhiều hơn thì đọc ảnh kém đi
mà không đọc video tốt hơn; góp ít hơn thì đọc người chỉ ngón trỏ kém hơn. Nhưng trước đó, những bản đầu và các
bản bỏ bớt một phần (không lọc nắm tay khỏi `D0X`, không có `B0B`, chỉ có `B0A`, mạng to hơn) đã được chấm trên
chính 12 người để chấm, nên số trên họ ở dưới có thể đẹp hơn thật một chút.

## Kết quả trên ảnh của người chưa thấy (HaGRID)

Chấm theo việc game làm (chụm tay và không dáng nào đều là "không làm gì"). "Nhận ra": trong số bàn tay làm
dáng đó, bao nhiêu được đọc đúng. "Đọc trúng": trong số lần nói là dáng đó, bao nhiêu lần đúng.

| Dáng             | Luật cũ: nhận ra | Luật cũ: đọc trúng | Bản 17/12: nhận ra | Bản 17/12: đọc trúng | Bản này: nhận ra | Bản này: đọc trúng |
| ---------------- | ---------------- | ------------------ | ------------------ | -------------------- | ---------------- | ------------------ |
| Giơ ngón trỏ     | 86,3 %           | 92,6 %             | 97,2 %             | 99,3 %               | 96,6 %           | 99,3 %             |
| Chữ V            | —                | —                  | —                  | —                    | 98,0 %           | 99,5 %             |
| Xòe tay          | 90,6 %           | 49,2 %             | 99,5 %             | 99,1 %               | 99,2 %           | 99,3 %             |
| Nắm tay          | 99,3 %           | 23,1 %             | 99,3 %             | 97,8 %               | 98,7 %           | 98,5 %             |
| Không làm gì     | 63,4 %           | 95,1 %             | 97,9 %             | 99,8 %               | 96,6 %           | 99,7 %             |
| **Tất cả, đúng** | **72,6 %**       |                    | **98,1 %**         |                      | **97,3 %**       |                    |

Cột "Bản này" là mạng sáu pose, có chữ V (18/12/2026). Ảnh `peace` và `two_up` trước được tính là "không làm
gì", nay là chữ V, nên "không làm gì" còn 96,6 % (mạng năm pose cùng ngày: 97,5 %); ngưỡng test 0,965 cho
giơ ngón trỏ và không làm gì do người dùng chọn ngày 18/12/2026.

Trong khối `test` của `data/hand_sign_model.json`, trên 162.878 bàn tay của 4.099 người HaGRID chưa thấy khi train,
pose `two` có `recall=0.9804` và `precision=0.9953`. Đây là điểm của bộ ảnh HaGRID, không phải tỉ lệ nhận đúng khi
người chơi tạo dáng trước webcam.

Mô hình chỉ trả lời khi chắc từ 80 % trở lên. Với 2,3 % bàn tay nó nói "không chắc" (bản 17/12: 1,5 %; bảng trên
tính là sai), khi đó game giữ lệnh đang làm, tối đa 1 giây (`DOUBT` trong `play.ts`); đọc sai hẳn là 0,5 % (0,5 %).
Học thêm video làm mạng đọc ảnh kém đi một chút, phần lớn thành "không chắc": nắm tay còn 98,7 % (99,3 %), giơ ngón
trỏ 96,6 % (97,2 %). Luật cũ hay đọc nhầm nhất: bàn tay để nghỉ (đúng 6,9 %, phần lớn đọc thành xòe, làm góc nhìn
trôi; mô hình 93,3 %, bản 17/12 95,2 %) và ngón cái giơ lên hay chĩa xuống (đúng dưới 1 %, đọc thành nắm, tức là
bấm E).

## Kết quả trên video webcam của người chưa thấy (IPN Hand)

12 người trong danh sách test của IPN Hand, mỗi lần đọc một bàn tay nằm trọn trong hình. Cột luật cũ và bản này do
script tính và ghi trong tệp mô hình; cột 17/12 được tính bằng một công cụ thử trên máy phát triển (không nằm trong
repo), trên đúng những lần đọc đó.

| Họ làm                                      | Game được bảo        | Luật cũ | Bản 17/12 | Bản này |
| ------------------------------------------- | -------------------- | ------- | --------- | ------- |
| Chỉ một ngón trỏ (20.771 lần đọc)           | đi (giơ ngón trỏ)    | 68,7 %  | 76,6 %    | 80,0 %  |
|                                             | lùi (chữ V)          | —       | —         | 0,2 %   |
|                                             | bấm E (nắm tay)      | 13,5 %  | 3,1 %     | 1,0 %   |
| Không làm cử chỉ nào (13.490 lần đọc)       | đi                   | 7,5 %   | 5,8 %     | 5,1 %   |
|                                             | lùi                  | —       | —         | 0,05 %  |
|                                             | bấm E                | 47,6 %  | 19,2 %    | 8,9 %   |
| Chỉ bằng hai ngón (21.302 lần đọc)          | đi                   | 5,9 %   | 6,0 %     | 4,4 %   |
|                                             | lùi                  | —       | —         | 13,3 %  |
| Mở tay hai lần (1.611 lần đọc, cả lúc khép) | nhìn quanh (xòe tay) | 47,6 %  | 44,8 %    | 48,0 %  |
|                                             | bấm E                | 41,9 %  | 19,9 %    | 8,6 %   |

Trong cùng khối `test`, 21.302 lần đọc `B0B` của 12 người IPN Hand để riêng được gán nhãn không dáng nào. Mô hình đọc
`two=0.1325`, `nothing=0.4055`, `unsure=0.4054`: ngón tay chỉ về camera vẫn có thể bị đọc thành chữ V và làm nhân vật
lùi. Chỉ dùng V dựng đứng để lùi; nếu bàn tay không rõ thì mạng trả lời không chắc.

Phát lại 40 video của 12 người này qua luật của game (18/12/2026, công cụ thử trên máy phát triển): giơ một ngón
làm nhân vật lùi nhầm 0,2 % thời gian (15 và 7,5 lần đọc mỗi giây), tay nghỉ 0,3–0,6 %, chỉ bằng hai ngón 12 %.
Một bàn tay dựng bằng tay (ngón giữa gập 75–80°, cổ tay xoay −20°/−35°/20°) được mạng đọc là chữ V ở 0,84 dù
luật 3D đọc là ngón trỏ: mạng chỉ thấy hình phẳng. Chưa có bộ lọc 3D cho chữ V, vì không có dữ liệu thật có
tọa độ 3D để thử nó không chặn nhầm chữ V thật.

Chơi thử bằng mã của game (`play.ts`, như trên `main` ngày 18/12) trên chính những video đó, cùng công cụ thử, 15 /
7,5 lần đọc mỗi giây:

| Đo                                                                             | Bản 17/12       | Bản này         |
| ------------------------------------------------------------------------------ | --------------- | --------------- |
| Lúc chỉ ngón trỏ: thời gian nhân vật đi                                        | 67,9 % / 63,4 % | 72,3 % / 68,0 % |
| … đang đi thì dừng, số lần mỗi phút                                            | 11,6 / 11,2     | 10,7 / 10,5     |
| … bấm E nhầm, số lần mỗi phút                                                  | 1,4 / 0,6       | 0,5 / 0,3       |
| Lúc không làm cử chỉ nào: thời gian đi nhầm                                    | 6,0 % / 4,9 %   | 5,9 % / 5,6 %   |
| … bấm E nhầm, số lần mỗi phút                                                  | 5,2 / 5,8       | 3,9 / 3,2       |
| Các cử chỉ khác (bấm, ném, mở tay, thu phóng): bấm E nhầm mỗi phút, trung bình | 6,6 / 4,4       | 3,2 / 1,1       |

Phần lớn lúc chỉ ngón trỏ mà không đi là do luật của `play.ts` (tay hạ xuống thì đứng chờ hoặc lùi),
không do mạng đọc dáng; mạng mới chỉ bớt được phần của nó. Luật đi năm hướng (18/12, `docs/GAME.md`) thay luật đó:
tay hạ xuống vẫn đi. Đi nhầm lúc không làm gì gần như không đổi ở 15 lần
đọc mỗi giây, nhưng tăng nhẹ ở 7,5 lần đọc mỗi giây (4,9 % → 5,6 %), tức là trên máy chậm.

## Giới hạn

- Cột "luật cũ" là phép gần đúng: app chạy luật trên khớp 3D, HaGRID và IPN Hand chỉ có khớp 2D. Việc bỏ những
  lần "nắm tay" khỏi `D0X` và chỉ giữ những lần "bốn ngón thẳng" của `G07` cũng dùng luật đó.
- HaGRID là **ảnh chụp** người giơ tay tạo dáng. IPN Hand là video webcam, nhưng người trong đó **không chơi
  SimLab**: họ điều khiển máy tính bằng cử chỉ ngắn, và nhãn cử chỉ phủ cả đoạn, cả lúc tay đang chuyển dáng. Không
  ai trong đó nắm tay để bấm: nắm tay chỉ học từ ảnh. Nhãn khớp do MediaPipe đoán, nên mô hình không sửa được lỗi của
  MediaPipe.
- Khó nhất trên ảnh là ngón trỏ chỉ thẳng vào camera (92,2 %; bản 17/12: 94,3 %).
- Số của tập HaGRID và IPN Hand không phải số của nhóm và không thay cho kế hoạch chấm `plan-v1.md`.
- **Bàn tay bị mép dưới cắt (18/12/2026):** khi lòng bàn tay còn trong hình, mạng vẫn đọc dáng, trên cả những khớp
  ngoài hình mà MediaPipe đoán. Trên 40 video IPN Hand của những người để chấm (phần trên), với những bàn tay như thế mạng
  nói "không chắc" nhiều hơn (người chỉ tay: 30,8 %, so với 15,5 % khi cả bàn tay trong hình), ít đọc thành nắm hơn
  (lúc không làm cử chỉ nào: 1,1 %, so với 8,7 %) và không hay đọc thành ngón trỏ hơn (2,8 %, so với 3,9 %; mạng bản
  17/12 thì có: 8,5 %, so với 5,0 %, trên cả bộ video). Không chắc thì không có lệnh mới; số lần bấm E mỗi phút gần
  như không đổi (1,85 → 1,87). Lúc không làm cử chỉ nào, nhân vật đi hoặc xoay nhầm 6,1 % → 7,3 % thời gian
  (`docs/GAME.md`): đổi luật năm hướng mà không đọc bàn tay bị cắt thì 6,7 %. Đo bằng một script thử trên máy phát
  triển, không nằm trong repo.

## Luật đọc dấu sửa ngày 28/12/2026 (không train lại mạng)

Người dùng thấy chơi bằng tay "còn quá khó" và chậm. Hai mạng giữ nguyên; chỉ luật trong `src/input/hand/play.ts` đổi:

- **Hình đứng yên khi tay khép lại.** Góc nhìn không đi theo tay ở những lần đọc không chắc là tay xòe. Trước đây tay đang nắm
  lại vẫn kéo hình đi, vật nhỏ trượt khỏi tâm và lần bấm E trượt theo. Tay xòe chỉ bị cắt đầu ngón ở mép trên hay hai bên thì
  hình vẫn đi theo.
- **Lần đọc không chắc không còn là phiếu cho dấu cũ** khi tay đang đổi dấu (trừ lúc đang nắm: nắm là một lần bấm).
- **Báo nắm tay đang giữ và đi bao xa** (`HandPlay.hold`), để game kéo núm và bộ phận. Nó hết khi tay mở; khi quá 0,5 giây không
  đọc chắc được là tay nắm (kể cả vì mép trên hay hai bên hình cắt mất một phần bàn tay; chỉ cổ tay ra dưới mép dưới thì không
  sao); khi mất dấu tay quá 0,35 giây; khi lòng bàn tay xuống dưới mép dưới đủ ba lần đọc; hay khi một bàn tay khác vào chỗ đó.
  Máy đọc chậm thì hết ở lần đọc đầu tiên sau mốc đó. Các mốc nằm ở `src/input/hand/times.ts`.

Đo bằng cách phát lại tọa độ tay của 36 người **để học** của IPN Hand (12 người để chấm không được mở) qua `play.ts`
trước và sau, bằng một công cụ thử trên máy phát triển, không nằm trong repo. Mạng dáng tay đã học từ chính 36 người này, nên số trên
người lạ có thể kém hơn. Video được đọc 15 lần mỗi giây; cột 30 là nội suy.

| Đo (trước → sau)                                        | 30 lần đọc/giây | 15            | 7,5           |
| ------------------------------------------------------- | --------------- | ------------- | ------------- |
| Giơ ngón trỏ tới lúc đi, trung bình                     | 480 → 448 ms    | 489 → 456 ms  | 674 → 608 ms  |
| Tay nghỉ: hình giật, lần mỗi phút                       | 0,62 → 0,13     | 0,58 → 0,09   | 0,31 → 0,05   |
| Cử chỉ khác: hình giật, lần mỗi phút                    | 2,92 → 1,15     | 2,94 → 1,07   | 1,83 → 0,41   |
| Đang chỉ ngón trỏ thì bị ngắt, lần mỗi phút (kém đi)    | 6,02 → 6,40     | 5,58 → 5,78   | 5,22 → 5,34   |
| Tay nghỉ: đi nhầm, phần thời gian (kém đi)              | 3,97 → 4,12 %   | 4,03 → 4,18 % | 3,75 → 3,76 % |
| Chỉ bằng hai ngón: đi hoặc lùi, phần thời gian (kém đi) | 19,5 → 21,1 %   | 19,0 → 20,1 % | 14,9 → 15,8 % |
| Bấm E nhầm lúc nghỉ, lần mỗi phút                       | 0,76 → 0,76     | 0,80 → 0,79   | 0,59 → 0,59   |
| Cử chỉ khác: bấm E nhầm, lần mỗi phút                   | 2,53 → 2,50     | 2,44 → 2,39   | 1,89 → 1,85   |

Trung vị từ lúc giơ ngón tới lúc đi gần như không đổi (0,20–0,37 giây): phần được là ở những lần chậm. Đã thử rút thời gian giữ dấu từ
0,12 xuống 0,09 giây: không nhanh hơn trên những người này, mà bấm E nhầm lúc đang chỉ tăng 23 %, nên không dùng.

**Sửa thêm ngày 29/12/2026, sau khi Codex soát và một lượt soát nữa** (cột "sau" ở bảng trên là số đo lại với các sửa này): lúc nào thì
thôi giữ có một luật như trên; tay lỡ hở được tính từ lần đọc đầu tiên thấy hở tới lần đọc đầu tiên thấy nắm lại, nên ở 7,5 lần đọc mỗi giây ba lần
đọc hở (0,4 giây) vẫn là một nắm tay, và một lần đọc không chắc lúc tay đang mở không làm việc đếm bắt đầu lại; máy đứng hình quá một
giây thì nắm tay vẫn đang nắm là nắm tay cũ, kể cả khi vừa mất dấu tay ngay trước đó, hay khi quay lại nó bị mép hình cắt hoặc đọc không chắc một
lúc (hình như vậy không nói gì về nắm tay; khoảng không có hình nào không tính là hở); một bàn tay khác vào chỗ của tay trước không làm nốt
cú nắm đang dở và không mở nắm thay nó. Trên thước đo này không số nào kém đi: bấm E nhầm ít hơn một chút, cú vung nhận được và thời gian từ lúc giơ ngón tới lúc đi giữ nguyên. Đã thử cho bàn tay mới
bắt đầu lại từ đầu hẳn (cả bước đi lẫn cú vung), nhưng phần lớn "bàn tay mới" là chính tay đó vừa đưa nhanh và bị mất một hình: bị ngắt lúc
đang đi tăng 10–16 % và cú vung nhận được giảm 12–15 %, nên bước đi và cú vung vẫn đi tiếp như sau một lần mất dấu. Thước đo này
không có ai kéo bằng nắm tay, nên việc giữ và thả chỉ được kiểm bằng test ở 7, 10 và 25 lần đọc mỗi giây.

Codex soát lần hai tìm thêm bảy chỗ quanh cùng mấy luật này. Nguyên nhân chung: điều biết về một bàn tay nằm rải ở nhiều biến, mỗi biến được xóa
ở một chỗ riêng, nên cùng một hình mà nghĩa khác đi sau một lần đứng hình, sau khi mất dấu hay khi có tay khác vào thay. Nay mỗi bàn tay có một hồ
sơ, làm mới ở một chỗ, và "vẫn là nắm tay đó" chỉ tính từ điều đã thấy. `play.test.ts` thêm 1.000 chuỗi ngẫu nhiên ở mỗi nhịp 7, 10 và 25
lần đọc mỗi giây (xòe, nắm, chỉ, không rõ, bị cắt, mất dấu, đứng hình tới 2 giây, tay khác, người khác, bảng mở hay đóng), kiểm ba điều luôn phải
đúng: chưa thấy hở quá 0,5 giây thì một nắm tay chỉ là một lần bấm; xòe chắc 0,7 giây rồi nắm thì luôn là một lần bấm; 0,7 giây sau lần đọc nắm
cuối cùng thì không giữ gì nữa. Các chuỗi đó, chạy thêm với nhiều hạt giống khác, tìm ra năm trường hợp cùng loại nữa, đã sửa.

Lượt soát sau đó thấy các sửa trên làm mất bớt lần bấm: tay đã xòe, một hình đọc nhầm là nắm rồi ngay sau đó mất một hình, thì nắm tay thật
liền sau bị coi là nắm tay cũ. Nay một hình nắm lẻ loi như vậy đợi hình sau mới tính. Phát 4.000 cú nắm **mô phỏng** nhanh liên tiếp qua `play.ts` ở
30 lần đọc mỗi giây, nhiễu nhẹ: mất 0,35 % trước các sửa, 1,45 % sau chúng, 0,45 % bây giờ; nhiễu nặng như webcam: 18,3 → 23,3 → 19,6 %; không thêm
lần bấm đôi nào đáng kể (dưới 0,03 %). Đo bằng một script thử, không nằm trong repo.

**Còn yếu, đã biết, hiếm và ít hại:**

- Mất dấu nắm tay một thoáng (0,2 giây) ngay trước lúc máy đứng hình 0,5–1 giây, rồi quay lại mà còn đọc không chắc: có thể thành một lần
  bấm E nữa, vì tổng thời gian mất dấu đã quá 0,5 giây.
- Game đứng hình đúng lúc, trong một khung hình, tay vừa nắm vừa kéo vừa mở: game chỉ thấy một cú nắm rồi mở, nên làm việc
  của cú nắm (như mở các nút chọn) thay vì kéo bộ phận.
- Bảng vừa đóng (hay vừa qua cửa) mà bàn tay đó đang không xòe rõ và chưa được thấy xòe từ lúc ấy (đang chỉ, đang bị cắt, đang nắm dở): nắm tay
  đầu tiên không bấm gì, cú sau thì có. Tay đang xòe rõ lúc bảng đóng thì nắm ngay cũng là một cú bấm.
- Một bảng (hay bảng tạm dừng) mở rồi đóng lại giữa hai lần hỏi, khi không có lần đọc và không có khung hình nào xen vào, thì không ai thấy: việc tay
  đang làm đi tiếp như chưa có bảng nào.

**Người mô phỏng** (chương trình điều khiển game thật qua `play.ts`, 40 lần mỗi việc) nhắm và bấm E vào một vật 4 cm, khi luật này và phần
sửa của game cùng chạy: trung vị 10,0 → 3,2 giây khi đọc tay tốt và đã quen, 9,1 → 3,4 giây với kiểu đọc của webcam và người mới; trúng
ngay lần nắm đầu 33 → 90 % và 18 → 95 % (`docs/GAME.md`). Đi tới chỗ cần tới thì không nhanh hơn. Đây là tay giả lập.

**Nối hai nửa (SimLab và game).** `HandPlay` có hai bản khai báo, `src/app/game/gameHand.ts` và `game/src/platform/net/simlabHost.ts`; `gameHand.test.ts` làm
typecheck báo lỗi khi hai bản khác nhau. Game nhận mọi lần đọc trong giây vừa qua theo thứ tự (`readings`) và đi qua từng lần một, nên kết quả không phụ
thuộc tốc độ khung hình (`src/app/game/handFrames.test.ts`). Lần đọc nào còn mới do hai số quyết định: số thứ tự `n` lớn hơn lần cuối game đã đi qua, và
`world` đúng là cảnh đang hiện. `world` là câu trả lời của game (`HandInput.world`) khi SimLab hỏi đúng lúc lần đọc đó tới: mỗi cảnh, và mỗi lần cảnh hiện lại
sau một bảng, là một số khác; đang bị che thì không có số. Qua một cánh cửa số tăng đúng 1: lệnh cũ bị bỏ, cả lệnh vừa bấm đúng khung hình đi qua cửa (`InputState.dropTaps`), nhưng bước đi vẫn tiếp tục (quyết định 18/12/2026: chỉ hạ tay hẳn
hay dấu khác mới dừng); sau một bảng số tăng từ 2 trở lên và phải làm dấu mới. `src/app/game/handPlaysGame.test.ts` đưa khớp của một bàn tay **vẽ** (không phải người) qua đúng mạng và luật của app vào game không
màn hình: kéo quả nặng rồi thả, đặt cổng quang vào một vạch, chọn một trong hai việc, lấy viên bi nằm cạnh tâm ngắm.

**Chưa có người thật nào thử những thay đổi này**, kể cả việc kéo bằng nắm tay.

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

Tải `annotations.zip` theo đường dẫn ở trang của HaGRID, đọc tay trong video của IPN Hand như ở phần cú vung
ngay dưới (`read-videos.mjs`), rồi (máy có card NVIDIA, khoảng 3 phút):

```powershell
node scripts/gestures/py.mjs scripts/gestures/hand_signs.py <đường dẫn tới annotations.zip> <thư mục dữ liệu IPN Hand, có app15 và hai danh sách>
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

Từ 18/12/2026 `data/hand_sign_model.json` cũng học từ IPN Hand (dưới đây), nên ghi nguồn và giấy phép của cả hai
bộ trong chính nó (`source`, `licence`).

README của IPN Hand ghi giấy phép CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) cho "data and annotations":
ghi nguồn và nói rõ đã thay đổi gì. Video có nằm trong đó không thì chưa rõ (`docs/LEGAL_COMPLIANCE.md` mục 36). Ở đây:
MediaPipe đọc bàn tay trong video và chỉ giữ tọa độ khớp của một bàn tay; mô hình cú vung chỉ dùng vị trí và độ lớn
của bàn tay đó, mô hình dáng tay dùng tọa độ khớp; cả hai rồi train thành trọng số. Nguồn ghi trong
`data/hand_swing_model.json` và `data/hand_sign_model.json`.

## So với mô hình có sẵn của Google (19/12/2026)

Người dùng chọn thử MediaPipe Gesture Recognizer của Google (đã train sẵn) thay cho việc ghi dữ liệu người thật. App
đọc lại 52 video IPN của những người để kiểm tra (không ai trong đó có trong dữ liệu train của mạng), giữ cả tọa độ khớp
lẫn nhãn của Google (`read-videos.mjs --gestures`; tùy chọn này chỉ tồn tại trên nhánh thử nghiệm
`feat/hand-google-gestures`), rồi phát lại qua đúng `play.ts` của game, 15 lần đọc mỗi giây
(40 video khớp chú thích):

| Lấy dấu từ                               | Di chuyển khi giơ một ngón (B0A) | E nhầm khi không ra dấu (D0X) | Từ lúc bắt đầu dấu tới lúc đi (trung vị) |
| ---------------------------------------- | -------------------------------- | ----------------------------- | ---------------------------------------- |
| Mạng của SimLab                          | 90,8 %                           | 3,9 lần/phút                  | 0,17 s                                   |
| Google (điểm ≥ 0,5)                      | 31,3 %                           | 7,0 lần/phút                  | 0,77 s                                   |
| Mạng, khi mạng chưa chắc thì Google      | 80,5 %                           | 7,2 lần/phút                  | 0,17 s                                   |
| Google, khi Google không có dấu thì mạng | 90,8 %                           | 7,0 lần/phút                  | 0,17 s                                   |

Ở 7,5 lần đọc mỗi giây thứ tự giống hệt. Người trong IPN chỉ ngón tay về phía màn hình, còn "Pointing_Up" của Google
cần ngón dựng đứng như dấu đi của game: bảng này thiệt cho Google ở cột đầu. Nhưng nhãn "Closed_Fist" của Google còn
gắn cho bàn tay đang nghỉ, nên E nhầm gần gấp đôi ở mọi cách dùng nhãn đó. Vì vậy game giữ mạng của SimLab; nhãn của
Google không được sử dụng. Nhánh `feat/hand-google-gestures` giữ một bản thử nghiệm để người dùng so sánh bằng camera.
