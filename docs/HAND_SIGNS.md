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

## Cú vung của nắm tay (thử nghiệm, 17/12/2026)

Đẩy tới trước, vung sang trái, sang phải, vung nhanh lên: một mạng nhỏ thứ hai (2.933 con số) đọc đường đi
và độ lớn của lòng bàn tay trong 0,6 giây vừa qua. Nó không xem ngón tay; `play.ts` chỉ nhận cú vung khi
tay đang nắm, theo dõi riêng từng tay. Cú đẩy còn phải làm **lòng bàn tay** to ra ít nhất 10 %: khi mở tay, các
ngón duỗi ra cũng làm cả bàn tay to lên. Trước khi có điều kiện này, 51 trong 56 lần mở tay (các bản ghi dáng
tay của người vẽ, không ai vung tay) bị báo là đẩy; sau đó là 0.

- **Mã:** `src/input/hand/swings.ts`, `data/hand_swing_model.json` (tệp sinh ra), `scripts/gestures/hand_swings.py`.
- **Không có người thật trong dữ liệu train.** Chưa có bộ dữ liệu công khai nào về các cú vung này trước
  webcam trong tay nhóm, nên script tự tạo cánh tay mô phỏng: người cao thấp, camera đặt khác nhau, 8–30 lần
  đọc mỗi giây, khớp rung, có hình bị mất; cùng bảy kiểu cử động khác (mang đi chậm, chéo, hạ tay, kéo về,
  xoay cổ tay, vẽ vòng, đứng yên) để mạng học cách không báo.

| Đo trên                                                       | Luật viết tay | Mạng    |
| ------------------------------------------------------------- | ------------- | ------- |
| 36.000 người mô phỏng chưa thấy: cú vung được nhận            | 62,5 %        | 81,7 %  |
| … báo nhầm mỗi phút cử động khác                              | 1,86          | 0,54    |
| MediaPipe thật đọc một người vẽ 3D, qua mã của app: nhận được | (không đo)    | 29 / 56 |
| … báo nhầm ở 56 cử động khác                                  | (không đo)    | 0 / 56  |

Hai dòng đầu do script tính và ghi trong tệp mô hình. Hai dòng sau được đo riêng trên máy phát triển bằng một
công cụ không nằm trong repo: 112 cử động của một nắm tay vẽ 3D, MediaPipe đọc, rồi phát lại qua `play.ts`.

- **Từng hướng trên người vẽ:** sang trái 8/14, sang phải 9/14, vung lên 8/14, **đẩy tới 4/14**.
- **Máy chậm:** trên người mô phỏng, ở 8–13 lần đọc mỗi giây chỉ còn nhận 69 % (đẩy tới 54 %); ở 18–30 lần là
  88 % (đẩy tới 76 %). Cú đẩy nhanh dưới khoảng 13 lần đọc mỗi giây hay bị bỏ lỡ.

**Chưa đo với tay người thật**;
đó là việc tiếp theo, và có số đó rồi mới bỏ chữ "thử nghiệm".

## Train lại

Tải `annotations.zip` theo đường dẫn ở trang của HaGRID, rồi (máy có card NVIDIA, khoảng 3 phút):

```powershell
node scripts/gestures/py.mjs scripts/gestures/hand_signs.py <đường dẫn tới annotations.zip>
```

Lệnh ghi lại `data/hand_sign_model.json` và tệp so khớp `tests/fixtures/gestures/hand-signs-golden.json`
(`signs.test.ts` kiểm tra mã trong app tính ra đúng các số của PyTorch). Cú vung: `node scripts/gestures/py.mjs scripts/gestures/hand_swings.py` (khoảng 5 phút, không cần tải gì). `drawn-hands.json` là ba bàn tay
vẽ 3D do MediaPipe đọc, không phải của người nào.

## Giấy phép

Bộ dữ liệu dùng giấy phép riêng của HaGRID (viết lại từ CC BY-SA 4.0; bản tiếng Anh:
https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf): được dùng, sửa, chia sẻ, không có điều
khoản cấm dùng thương mại, với điều kiện ghi nguồn, nói rõ đã thay đổi gì, và bản chuyển thể phải dùng cùng giấy phép. Tệp
`data/hand_sign_model.json` ghi nguồn và giấy phép đó trong chính nó. Việc trọng số có phải "bản chuyển
thể" không: chưa có kết luận, xem `docs/LEGAL_COMPLIANCE.md` §2l.
