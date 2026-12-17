# Dáng tay trong SimLab 3D: mô hình đã train (17/12/2026)

Trong SimLab 3D, dáng bàn tay (giơ ngón trỏ, xòe, nắm, chụm, không dáng nào) do một mạng nơ-ron nhỏ
đọc, không còn do luật viết tay. Mạng chỉ nhận tọa độ 21 khớp mà MediaPipe đã tìm được trên máy; nó
không nhận hình, không nhận ra người, không lưu và không gửi gì.

- **Mã:** `src/input/hand/signs.ts` (chạy trong app), `data/hand_sign_model.json` (3.701 con số, tệp
  sinh ra, không sửa tay), `scripts/gestures/hand_signs.py` (train và chấm), dùng ở
  `src/app/game/gameHand.ts`. Con trỏ trong các bài học vẫn dùng `grasp.ts`; `classifyHand` giữ nguyên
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

## Cú vung của nắm tay (thử nghiệm, 18/12/2026)

Đẩy tới trước, vung sang trái, sang phải, vung nhanh lên: một mạng nhỏ thứ hai (3.317 con số) đọc đường đi
và độ lớn của bàn tay và lòng bàn tay trong 0,6 giây vừa qua. Nó không xem ngón tay; `play.ts` chỉ nhận cú vung
khi tay đang nắm, theo dõi riêng từng tay.

- **Mã:** `src/input/hand/swings.ts`, `data/hand_swing_model.json` (tệp sinh ra), `scripts/gestures/hand_swings.py`,
  `scripts/gestures/ipn_hands.py` (đọc dữ liệu người thật).
- **Một nửa dữ liệu train là cánh tay mô phỏng:** người cao thấp, camera đặt khác nhau, 8–30 lần đọc mỗi giây, khớp
  rung, có hình bị mất; cùng bảy kiểu cử động khác (mang đi chậm, chéo, hạ tay, kéo về, xoay cổ tay, vẽ vòng, đứng
  yên) để mạng học cách không báo. Khoảng hai phần ba số cánh tay đó ở trọn trong hình.
- **Nửa kia là người thật:** tọa độ khớp tay của IPN HandS (dưới đây), 37 người ném sang trái, sang phải, ném lên trước
  webcam, phần lớn bằng tay mở, và làm các cử chỉ khác. **Không ai trong đó đẩy nắm tay tới trước**, nên cú đẩy chỉ
  học từ cánh tay mô phỏng. Nhiều người đưa ngón tay tới trước để "bấm", trông như một cú đẩy; vì vậy dữ liệu người
  thật chỉ dạy "đây không phải đẩy" ở những lúc họ đang ném.

Khi nào một cú vung được tính (`createSwings`):

- Mạng chắc từ 70 % trong hai lần đọc liên tiếp. Cú đẩy còn phải làm **lòng bàn tay** to ra ít nhất 10 %: khi mở tay,
  các ngón duỗi ra cũng làm cả bàn tay to lên.
- Đường đi của tay **trước khi nắm lại** không tính. Với tay tới rồi nắm để cầm đồ không phải là ném.
- Vung sang một bên rồi đưa tay về, dù giữ lâu bao nhiêu, không phải là vung ngược lại. Muốn vung ngược thì tay phải đi
  qua chỗ cũ ít nhất một bàn tay, hoặc mở tay ra rồi nắm lại.
- Cùng một cú vung thì phải cách nhau 0,6 giây; hai cú khác nhau (giơ lên lấy đà rồi ném) thì không phải đợi.

| Đo trên                                                                                             | Luật viết tay            | Bản 17/12 (chỉ mô phỏng) | Mạng này                     |
| --------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------ | ---------------------------- |
| 13 người thật mạng chưa thấy, 156 cú ném ngang và ném lên, 30 / 15 / 10 lần đọc mỗi giây: nhận được | 5,8 % / 4,5 % / 3,2 %    | 7,1 % / 4,5 % / 2,6 %    | **73,1 % / 64,1 % / 53,2 %** |
| … báo thành một cú khác                                                                             | 42,3 % / 36,5 % / 30,8 % | 34,6 % / 27,6 % / 16,7 % | 8,3 % / 3,8 % / 1,3 %        |
| … báo nhầm mỗi phút cử chỉ khác (bấm, chỉ, thu phóng; tay không nắm)                                | 10,81 / 8,49 / 6,98      | 3,09 / 1,70 / 0,99       | 2,80 / 1,53 / 0,72           |
| 36.000 người mô phỏng chưa thấy, tay ở trong hình: nhận được                                        | 62,6 %                   | 81,7 %                   | 80,4 % (đẩy tới 63,8 %)      |
| … báo nhầm mỗi phút cử động khác                                                                    | 2,27                     | 0,54                     | 0,65                         |
| MediaPipe đọc một người vẽ 3D, qua mã của app, 17 / 8 lần đọc mỗi giây: nhận được                   | (không đo)               | 29 / 13 trên 56          | 28 / 12 trên 56              |
| … báo nhầm ở 56 cử động khác                                                                        | (không đo)               | 0 / 0                    | 0 / 0                        |

Các dòng về người thật và người mô phỏng của cột cuối do script tính và ghi trong tệp mô hình. Hai dòng về người vẽ được
đo riêng trên máy phát triển bằng một công cụ không nằm trong repo. Cách train được chọn trên 7 trong 37 người; 13 người
để chấm đã được chấm một lần với một cách train trước đó, rồi mới tới bản này.

**Cần biết khi đọc các số này:**

- **Người thật ở đây không nắm tay và không chơi SimLab.** Họ vung tay mở trước webcam của họ. Chưa ai thử cú vung bằng
  **nắm tay thật trong game**: có số đó rồi mới bỏ chữ "thử nghiệm".
- **Cú đẩy tới để ném còn yếu nhất** và chưa có số nào trên người thật: trên người vẽ nhận 3 trên 14. Ở 6 trong 14 cú
  đó MediaPipe mất dấu tay lúc tay lao tới gần camera, nên không mạng nào đọc được.
- **Máy chậm:** ở 8–13 lần đọc mỗi giây, trên người mô phỏng chỉ còn nhận 66,6 % (đẩy tới 51,2 %); ở 18–30 lần
  là 86,6 % (đẩy tới 69,7 %).

**Dữ liệu người thật:** IPN HandS (Benitez-Garcia, Olivares-Mercado, Sanchez-Perez và Takahashi, _Applied Sciences_
2025, 15(11), 6321, https://doi.org/10.3390/app15116321), làm từ các video của IPN Hand; mô tả và đường dẫn tải:
https://github.com/GibranBenitez/IPN-hand/blob/master/README_HandS.md. Dùng tệp `IPN_HandS_landmarks_MPHolistic.zip`
(1.135.371.772 byte, SHA-256 `4746db8afa7376ae647c4c61c58cba963aa22fbc3458edbc06fc88775ab972b8`, khớp với số trên trang),
tải ngày 17/12/2026 khi người dùng đồng ý, cùng danh sách cử chỉ và danh sách người để chấm của IPN Hand. Tệp chỉ có tọa
độ khớp do MediaPipe đọc, **không có hình**; script chỉ lấy tọa độ của bàn tay làm cử chỉ. Không nằm trong kho mã.

## Train lại

Tải `annotations.zip` theo đường dẫn ở trang của HaGRID, rồi (máy có card NVIDIA, khoảng 3 phút):

```powershell
node scripts/gestures/py.mjs scripts/gestures/hand_signs.py <đường dẫn tới annotations.zip>
```

Lệnh ghi lại `data/hand_sign_model.json` và tệp so khớp `tests/fixtures/gestures/hand-signs-golden.json`
(`signs.test.ts` kiểm tra mã trong app tính ra đúng các số của PyTorch). Cú vung: tải các tệp của IPN
HandS ở trên rồi `node scripts/gestures/py.mjs scripts/gestures/hand_swings.py <thư mục chứa các tệp đó>` (khoảng 10 phút). `drawn-hands.json` là ba bàn tay
vẽ 3D do MediaPipe đọc, không phải của người nào.

## Giấy phép

Bộ dữ liệu dùng giấy phép riêng của HaGRID (viết lại từ CC BY-SA 4.0; bản tiếng Anh:
https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf): được dùng, sửa, chia sẻ, không có điều
khoản cấm dùng thương mại, với điều kiện ghi nguồn, nói rõ đã thay đổi gì, và bản chuyển thể phải dùng cùng giấy phép. Tệp
`data/hand_sign_model.json` ghi nguồn và giấy phép đó trong chính nó. Việc trọng số có phải "bản chuyển
thể" không: chưa có kết luận, xem `docs/LEGAL_COMPLIANCE.md` §2l.

IPN HandS dùng giấy phép CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/): ghi nguồn và nói rõ đã thay đổi gì. Ở đây:
chỉ lấy vị trí và độ lớn của một bàn tay, rồi train thành trọng số. Nguồn ghi trong `data/hand_swing_model.json`.
