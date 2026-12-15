# Phiếu đồng ý ghi dữ liệu cử chỉ tay (SimLab)

> **Ghi chú cho nhóm (không in cho người ký):** đây là **bản nháp mẫu**, không phải ý kiến pháp lý.
> Người dùng và nhà trường đọc lại, sửa và quyết định trước khi dùng (`docs/LEGAL_COMPLIANCE.md`
> mục 2l, các điểm 27–29 và 32–35). Các chỗ `……` do nhà trường điền. Không ghi dữ liệu thật nào
> trước khi phiếu đã được duyệt và đã ký. Phiếu đã ký và danh sách "mã ↔ tên" giữ trên giấy, ở nhà
> trường hoặc người dùng; **không bao giờ** đưa vào kho mã, ảnh chụp, tin nhắn hay nhật ký làm việc.

Có hai bản: **Bản A** cho học sinh dưới 18 tuổi (học sinh và cha mẹ hoặc người giám hộ cùng ký),
**Bản B** cho người lớn tình nguyện.

---

## Bản A: học sinh dưới 18 tuổi và cha mẹ / người giám hộ

### 1. Việc này là gì

Nhóm làm phần mềm học tập **SimLab** đang làm tính năng điều khiển phần mềm bằng tay trước camera
máy tính (ví dụ chụm hai ngón tay để cầm và kéo một vật trong bài vật lý). Để phần mềm nhận đúng các
cử chỉ, nhóm cần ghi lại **cách bàn tay và cánh tay chuyển động** của một vài người, rồi dùng dữ
liệu đó để "dạy" (train) một bộ nhận cử chỉ nhỏ.

### 2. Ghi những gì, không ghi những gì

- **Có ghi:** tọa độ của các điểm khớp trên bàn tay (21 điểm) và trên cánh tay (vai, khuỷu tay, cổ
  tay), do phần mềm MediaPipe tính ngay trên máy từ hình camera; tỉ lệ khung hình camera; nhãn của
  cử chỉ đang làm (ví dụ "chụm", "vuốt sang phải"); điều kiện ánh sáng; tay thuận; mã người ghi và
  số thứ tự buổi, lượt; thời điểm của mỗi lần đọc tính từ đầu lượt, số lần đọc mỗi giây và độ trễ
  của máy; mức nhìn rõ cánh tay và việc máy nhận là tay trái hay tay phải.
- **Không ghi:** ảnh, video, khuôn mặt, giọng nói, họ tên, tuổi, ngày giờ ghi, tên hay mã của
  camera. Hình camera chỉ nằm trong bộ nhớ máy trong lúc ghi rồi bị bỏ đi. (Riêng hệ điều hành tự
  ghi ngày giờ tạo và sửa của mỗi tệp, như với mọi tệp trên máy.)
- Mỗi người được gọi bằng một **mã** (P1, P2, …) bốc thăm ngẫu nhiên trên giấy ở buổi đầu tiên. Tên
  thật chỉ có trên danh sách giấy do nhà trường / người phụ trách giữ.

### 3. Ghi thế nào

- Ghi trên máy tính của nhóm, bằng một trang riêng chỉ có ở bản đang phát triển (không có trong
  bản phát hành).
- **2 buổi, vào 2 ngày khác nhau**, mỗi buổi khoảng **20 phút**: làm các tư thế tay (chụm, nắm,
  chỉ, xòe, thả lỏng), các chuyển động cánh tay (đẩy tới, kéo về, vuốt trái, vuốt phải, giơ tay) và
  vài đoạn ngồi tự nhiên (nói chuyện, gõ phím) để phần mềm học cả lúc "không làm cử chỉ".
- Có thể dừng, bỏ qua hoặc nghỉ bất cứ lúc nào. Camera có nút tắt luôn hiện trên màn hình khi đang
  bật; nút "Tạm dừng" chỉ ngừng ghi, camera vẫn bật cho đến khi bấm tắt.
- Lượt bị ngắt giữa chừng không được lưu. Lượt đã lưu rồi "ghi lại" thì lượt cũ được đánh dấu bỏ,
  không dùng để train, nhưng vẫn nằm trong tệp cho đến khi dữ liệu được xóa.

### 4. Lưu ở đâu, ai xem được

- Dữ liệu tọa độ chỉ lưu trên máy tính của nhóm, trong một thư mục **không đưa lên mạng** (không
  lên GitHub, không gửi qua tin nhắn, email hay dịch vụ lưu trữ trực tuyến).
- Chỉ người phụ trách: …… được mở thư mục này, và chỉ qua các lệnh train / chấm điểm của phần mềm.
  Các trợ lý AI lập trình (Claude, Antigravity, Codex) có quy định không được mở thư mục này.
- Thời gian giữ dữ liệu tọa độ: đến ngày …… (hoặc đến khi dự án kết thúc), sau đó xóa.

### 5. Dữ liệu được dùng để làm gì

- Train và chấm điểm một bộ nhận cử chỉ nhỏ (vài nghìn con số), chạy hoàn toàn trên máy tính
  của nhóm. Không gửi dữ liệu cho công ty AI hay dịch vụ trực tuyến nào.
- Bộ nhận cử chỉ chỉ được đưa vào phần mềm nếu nó tốt hơn rõ rệt so với cách nhận hiện tại, theo
  một ngưỡng đã ghi sẵn trước khi xem kết quả.

### 6. Điều cần biết trước khi ký: mô hình có thể được công khai

- Nếu bộ nhận cử chỉ đạt ngưỡng, **bản thân mô hình** (các con số đã học được, không phải dữ liệu
  tọa độ gốc) **có thể được đưa lên kho mã công khai trên GitHub và vào bản phát hành của SimLab**.
- Một bảng kết quả theo từng người (điểm số nhận đúng, nhận nhầm, tỉ lệ lúc máy không
  thấy bàn tay) cũng có thể được công khai, nhưng
  **không ghi danh tính**: mỗi người được đổi thành một chữ cái A, B, C, D, E theo thứ tự ngẫu nhiên
  bí mật; bảng không ghi ai là học sinh, ai là người lớn, không ghi tên hay mã P. Vì chỉ có 5 người,
  **người quen biết nhóm vẫn có thể đoán được** một chữ cái là ai.
- **Rút lại:**
  - **Trước khi mô hình được đưa lên GitHub:** có thể rút lại bất cứ lúc nào; dữ liệu của người đó
    bị xóa, mô hình và bảng kết quả chưa công khai cũng bị xóa. Nhóm chỉ train lại khi còn đủ 5
    người đồng ý; nếu không đủ, phần mềm giữ cách nhận cử chỉ hiện tại, không dùng mô hình.
  - **Sau khi mô hình đã được đưa lên GitHub hoặc vào bản phát hành:** dữ liệu của người đó
    bị xóa; các bản sau dùng mô hình train lại không có người đó (nếu còn đủ 5 người) hoặc bỏ mô
    hình; nhưng **bản mô hình và bảng kết quả đã công khai vẫn còn trong lịch sử của
    GitHub và trong các bản cài đặt người khác đã tải về, không thể thu hồi**.

### 7. Tự nguyện

Tham gia là tự nguyện. Không tham gia hay rút lại không ảnh hưởng gì đến việc học hay đánh giá
của học sinh. Im lặng hoặc không trả lời **không** được coi là đồng ý.

### 8. Liên hệ

Người phụ trách dữ liệu: …… (điện thoại / email: ……). Nhà trường: ……

### 9. Đồng ý

Đánh dấu từng ô:

- [ ] Tôi đã đọc và hiểu mục 1–8.
- [ ] Đồng ý ghi tọa độ tay và cánh tay như mục 2–3.
- [ ] Đồng ý dùng dữ liệu để train và chấm điểm bộ nhận cử chỉ như mục 5.
- [ ] Đồng ý rằng mô hình học từ dữ liệu này và bảng kết quả theo chữ cái A–E **có thể được công khai** như
      mục 6, và hiểu rằng sau khi công khai thì không thu hồi được.

|                            | Học sinh | Cha mẹ / người giám hộ |
| -------------------------- | -------- | ---------------------- |
| Họ tên                     |          |                        |
| Lớp / quan hệ với học sinh |          |                        |
| Chữ ký                     |          |                        |
| Ngày                       |          |                        |

Mã người ghi (điền sau khi bốc thăm, chỉ trên phiếu này): ……

---

## Bản B: người lớn tình nguyện (từ đủ 18 tuổi)

Nội dung mục 1–8 như Bản A, với các khác biệt sau:

- Người lớn tự ký, không cần thêm người giám hộ.
- Người lớn có thể được đề nghị ghi **một buổi thử** trước (để kiểm tra thời gian và cách ghi);
  dữ liệu buổi thử **bị xóa** ngay sau khi kiểm tra, không dùng để train.

Đánh dấu từng ô:

- [ ] Tôi đã đọc và hiểu mục 1–8 (Bản A) và các khác biệt ở trên.
- [ ] Đồng ý ghi tọa độ tay và cánh tay, kể cả một buổi thử (sẽ bị xóa).
- [ ] Đồng ý dùng dữ liệu để train và chấm điểm bộ nhận cử chỉ.
- [ ] Đồng ý rằng mô hình học từ dữ liệu này và bảng kết quả theo chữ cái A–E **có thể được công khai**, và
      hiểu rằng sau khi công khai thì không thu hồi được.

|        | Người tình nguyện |
| ------ | ----------------- |
| Họ tên |                   |
| Chữ ký |                   |
| Ngày   |                   |

Mã người ghi (điền sau khi bốc thăm, chỉ trên phiếu này): ……
