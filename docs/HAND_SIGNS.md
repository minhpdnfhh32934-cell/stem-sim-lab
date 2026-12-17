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
script **không đọc** các mục đó. Dữ liệu tải về không nằm trong kho mã.

- Train trên 801.158 bàn tay của 52.239 người; chấm trên 162.878 bàn tay của **4.099 người mạng chưa thấy
  bao giờ** (phần `test` của HaGRID; người có ở cả hai phần bị bỏ khỏi phần train).
- 28 dáng của HaGRID được gộp thành 5 dáng của app (`SIGNS` trong script). Dáng làm bằng hai tay bị bỏ.
- Dữ liệu không ghi khung hình của từng ảnh rộng hay cao; script đoán cho từng người từ các bàn tay xòe.

## Kết quả trên người chưa thấy

| Dáng          | Luật cũ đọc đúng | Mô hình đọc đúng |
| ------------- | ---------------- | ---------------- |
| Giơ ngón trỏ  | 86,0 %           | 97,2 %           |
| Xòe tay       | 90,6 %           | 99,5 %           |
| Nắm tay       | 88,9 %           | 99,3 %           |
| Chụm          | 96,7 %           | 99,9 %           |
| Không dáng gì | 57,8 %           | 97,7 %           |
| **Tất cả**    | **69,8 %**       | **98,0 %**       |

Mô hình chỉ trả lời khi chắc từ 80 % trở lên. Với 1,5 % bàn tay nó nói "không chắc" (bảng trên tính là
sai), khi đó game giữ nguyên lệnh đang làm; đọc sai hẳn là 0,5 %. Bàn tay để nghỉ: luật cũ đọc đúng 5,6 %
(phần lớn đọc thành xòe, làm góc nhìn trôi), mô hình 95,0 %.

Trong game, cùng các khung hình ghi từ người vẽ 3D qua MediaPipe thật (28 vòng: đi, rẽ, chạy, lùi, nhìn,
nắm, mang đồ, thả): luật cũ bấm nhầm phím E 5 lần, mô hình 0 lần; tốc độ phản ứng như nhau.

## Giới hạn

- Cột "luật cũ" là phép gần đúng: app chạy luật trên khớp 3D, HaGRID chỉ có khớp 2D.
- HaGRID là **ảnh chụp** người giơ tay tạo dáng, không phải phim: tay đang chuyển động nhanh, bị nhòe hay
  khuất có thể đọc kém hơn. Nhãn khớp do MediaPipe đoán, nên mô hình không sửa được lỗi của MediaPipe.
- Khó nhất là ngón trỏ chỉ thẳng vào camera (94,0 %).
- Số của tập HaGRID không phải số của nhóm và không thay cho kế hoạch chấm `plan-v1.md`.

## Train lại

Tải `annotations.zip` theo đường dẫn ở trang của HaGRID, rồi (máy có card NVIDIA, khoảng 3 phút):

```powershell
node scripts/gestures/py.mjs scripts/gestures/hand_signs.py <đường dẫn tới annotations.zip>
```

Lệnh ghi lại `data/hand_sign_model.json` và tệp so khớp `tests/fixtures/gestures/hand-signs-golden.json`
(`signs.test.ts` kiểm tra mã trong app tính ra đúng các số của PyTorch). `drawn-hands.json` là ba bàn tay
vẽ 3D do MediaPipe đọc, không phải của người nào.

## Giấy phép

Bộ dữ liệu dùng giấy phép riêng của HaGRID (viết lại từ CC BY-SA 4.0; bản tiếng Anh:
https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf): được dùng, sửa, chia sẻ, không có điều
khoản cấm dùng thương mại, với điều kiện ghi nguồn, nói rõ đã thay đổi gì, và bản chuyển thể phải dùng cùng giấy phép. Tệp
`data/hand_sign_model.json` ghi nguồn và giấy phép đó trong chính nó. Việc trọng số có phải "bản chuyển
thể" không: chưa có kết luận, xem `docs/LEGAL_COMPLIANCE.md` §2l.
