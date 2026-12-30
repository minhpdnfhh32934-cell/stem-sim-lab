# Changelog

Mọi thay đổi đáng chú ý của SimLab (tên cũ: STEM Sim Lab), bản mới nhất ở trên. Định dạng theo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), số phiên bản dạng `x.y.z`. Tệp này được tạo từ `release-notes/versions.json` bằng `npm run release-notes`. Đừng sửa tay. Lịch sử đầy đủ kèm bằng chứng: [VERSION\_HISTORY.md](VERSION_HISTORY.md).

## [Unreleased] - 0.15.0 (Đang xét duyệt)

_Bản cho máy tính, làm theo yêu cầu của người dùng chiều 30/12/2026 ("tiếp tục hoàn thiện các công việc còn lại cho tới khi xong toàn bộ thì up lên bản 0.15"). Chưa có GitHub Release khi viết dòng này. Phần lõi (src-tauri) có đổi cách lưu tệp, nên người đang dùng bản cũ cần cài bộ cài mới._

Bản 0.15.0 cho máy tính: thêm 40 bài Hóa học và Sinh học tự chuyển động trên thanh thời gian chung, chơi SimLab 3D bằng tay trước camera dễ hơn, và lưu tệp an toàn hơn. Bản này cần cài bộ cài mới.

### Added

- Thêm 40 bài Hóa học và Sinh học tự chạy khi mở, trên cùng một thanh thời gian: bấm chạy, dừng, kéo tới lui hoặc đi từng bước. Trên máy đã chọn giảm chuyển động, bài mở ra ở trạng thái dừng.
- SimLab 3D bằng tay trước camera: nắm tay lại để kéo các bộ phận mà chuột kéo được; khi một vật có nhiều việc để làm, trò chơi hiện bảng cho bạn chọn. Đây vẫn là tính năng thử nghiệm.
- AI Teacher: khi câu hỏi có thể là lời kêu cứu, một thẻ ghi số điện thoại hỗ trợ hiện cạnh câu hỏi; câu hỏi của bạn vẫn được gửi.

### Improved

- Điều khiển SimLab 3D bằng tay: nắm tay chọn vật gần hướng nhìn nhất, gợi ý trên màn hình ghi tên cử chỉ, phần luyện tập có thêm bước kéo rồi thả, và cú nắm tay trước một cánh cửa không còn làm việc ở phòng bên kia.
- Hình 3D ở cửa sổ nhỏ: các bài enzyme, khuếch tán và thẩm thấu giữ hình đủ lớn; tên bộ phận của tế bào không mất khi phóng to.
- Giao diện tiếng Anh ghi nguồn tham khảo bằng tiếng Anh.
- Báo cáo của Science Studio hiện thành tiêu đề, danh sách và bảng dễ đọc.

### Fixed

- Lưu tệp: bản đang có trên máy chỉ được thay khi bản mới đã ghi xong; mất điện giữa chừng không còn làm hỏng cả hai.
- Khi bộ nhớ của ứng dụng đầy, bài học vẫn mở được và SimLab nói rõ điều gì chưa lưu được.
- SimLab 3D: vật lấy ra khỏi túi về đúng tay bạn dù đang ở phòng nào; thẻ nhiệm vụ theo đúng bước đang làm; đồ thị chỉ ghi "Trực tiếp" khi thí nghiệm đang chạy; số trên thước và đồng hồ viết theo ngôn ngữ đang dùng (0,5).
- AI Teacher: biểu tượng chỉ báo "đã trả lời" khi thật sự có câu trả lời.
- Bài khuếch tán: màng không có lỗ thì thẻ ghi rõ không có gì đi qua, không còn ghi là gần cân bằng.

### Known Issues

- SimLab 3D: lần đầu đổi sang chất lượng hình Cao khi đang chơi, hình có thể đứng hơn mười giây.
- 18 bài Hóa học chưa chuyển sang thanh thời gian chung; các bài đó vẫn dùng như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

## 0.14.0 - Đã gộp, chưa phát hành

_Bản cho máy tính, chuẩn bị chiều 30/12/2026 theo yêu cầu của người dùng ("hoàn thiện các công việc còn lại để xuất bản 0.14 cho buổi chiều nay"). Chưa có GitHub Release khi viết dòng này. Phần lõi (src-tauri) chỉ đổi bốn gói dùng trên Linux, nên người đang dùng 0.13.0 trở lên cập nhật được ngay trong ứng dụng._

Bản 0.14.0 cho máy tính: SimLab 3D có diện mạo mới ở sảnh và khu Vật lí, rửa tay và mặc đồ bảo hộ chỉ cần một lần bấm, và mười bài Sinh học, Hóa học có hình 3D dựng lại.

### Added

- SimLab 3D: bấm một lần ở bồn rửa, nhân vật tự làm đủ các bước rửa tay; bấm một lần ở tủ đồ, nhân vật tự mặc áo, đeo kính và găng tay. Bạn đi chỗ khác lúc nào cũng được, lần bấm sau làm tiếp phần còn lại.

### Improved

- SimLab 3D có diện mạo mới ở sảnh và khu Vật lí: nắng qua cửa sổ, cây xanh, bàn và kệ mới, sàn phản chiếu ánh đèn, và các định luật chuyển động ngay trên tường (ném vật, bình thông nhau, la bàn quanh nam châm…). Các hình trên tường là hình minh họa.
- Hình 3D dựng lại cho chín bài Sinh học (tế bào nhân sơ và nhân thực, từ tế bào đến DNA, virus, operon lac, đột biến nhiễm sắc thể, liên kết gene, di truyền liên kết giới tính, động học enzyme, khuếch tán và thẩm thấu) và bài Thành phần của nguyên tử.
- Cột thư viện: tên bài ngắn, số bài, nhãn 3D và dấu đã mở nằm trên một dòng khi cột đủ rộng; ghi chú về sách giáo khoa gọn trong một dòng khi cột rộng như mặc định.

### Fixed

- SimLab 3D: nhân vật không đi lọt vào mép cánh cửa đang mở và không rung khi đi dọc tường.
- Cột thư viện: tên bài không còn bị gãy dòng sớm, và không còn bị nhãn 3D đè lên ở cỡ chữ lớn hoặc khi mở khung trò chuyện.
- Thư viện phản ứng: tên phản ứng giữ đúng cách viết công thức (AgCl, không còn thành AGCL).

### Known Issues

- SimLab 3D: lần đổi chất lượng hình đầu tiên khi đang chơi có thể làm hình đứng vài giây.
- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

## 0.13.3 - Đã gộp, chưa phát hành

_Bản sửa nhỏ của phần web, chuẩn bị sáng 30/12/2026 sau khi người dùng cài 0.13.2 và gửi ảnh cột thư viện ("các dòng chữ đang bị kéo xuống và làm dư nhiều chỗ trống"). Chưa có GitHub Release khi viết dòng này. Phần lõi trên Windows không đổi, nên người đang dùng 0.13.0 trở lên cập nhật được ngay trong ứng dụng._

Bản 0.13.3 xếp lại cột thư viện: tên bài dùng hết bề ngang của cột, không còn gãy dòng khi bên phải vẫn trống, nên một màn hình thấy được nhiều bài hơn.

### Improved

- Cột thư viện: tên bài ngắn, số bài, nhãn 3D và dấu đã mở nằm trên một dòng khi cột đủ rộng; ghi chú về sách giáo khoa gọn trong một dòng khi cột rộng như mặc định.

### Fixed

- Cột thư viện: tên bài không còn bị gãy dòng sớm, và không còn bị nhãn 3D đè lên ở cỡ chữ lớn hoặc khi mở khung trò chuyện.
- Thư viện phản ứng: tên phản ứng giữ đúng cách viết công thức (AgCl, không còn thành AGCL).

### Known Issues

- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

## [0.13.2] - 2026-12-30

_Phát hành sáng 30/12/2026 từ main @ 11b5415a (lượt Release 52657163264, người dùng tự chạy; lượt chạy xong lúc 09:08 giờ Việt Nam, 02:08 UTC). Bản sửa lỗi của phần web, chuẩn bị sau khi người dùng cài 0.13.1 ("Đã cài bản cập nhật mới. Em kiểm và sửa lỗi"). Phần lõi (src-tauri) không đổi, nên người đang dùng 0.13.0 hoặc 0.13.1 cập nhật được ngay trong ứng dụng. Người dùng đã cài bản này sáng 30/12/2026._

Bản 0.13.2 sửa các lỗi tìm thấy khi thử lại bản 0.13.1: đi qua cửa trong SimLab 3D không còn bị kẹt, thư viện đọc được khi mở khung trò chuyện, công thức và lời giải thích trong nhiều bài đúng hơn.

### Improved

- Trong SimLab 3D, thẻ hướng dẫn bài Chuyển động ném xiên nhắc lấy thước dây trước khi bắn và nói rõ góc nào bắn xa nhất ở trạm.

### Fixed

- SimLab 3D: bấm mở cửa rồi đi tới ngay không còn bị kẹt ở cửa; bước lùi khỏi tủ đồ được ngay; trò chơi không còn khựng lúc mặt trời lặn hoặc mọc.
- SimLab 3D: phân số có số thập phân viết đúng trên bảng, đề kiểm tra và phần giải thích bằng tiếng Việt; bảng công thức ở hành lang ghi đúng F = m·a.
- SimLab 3D: màn hình hướng dẫn trên tường, dòng nhắc phím và bảng kết quả dễ đọc hơn; bài Định luật Ôm và Suất điện động chỉnh kim đồng hồ về 0 trước khi cắm.
- SimLab 3D: kết quả, bảng so sánh và đồ thị bằng tiếng Việt dùng dấu phẩy thập phân; đổi quả nặng sau khi đo xong thì lò xo về đúng vị trí ngay; nhân vật chọn lần trước được nhớ.
- Tên bài trong thư viện không còn bị số bài đè lên khi mở khung trò chuyện hoặc dùng cỡ chữ lớn.
- Lời giải viết đúng bình phương của số rất nhỏ và số âm, và hiện đúng chỉ số dưới như trong sách.
- Bài Chuyển động tròn đều và Định luật Kepler vẽ đúng vệt chuyển động ở mọi tốc độ.
- Bài Đột biến điểm giải thích đúng thay đổi của chuỗi protein, kể cả khi thêm hoặc mất trọn bộ ba.
- Lập công thức phân tử: các phần trăm không khớp với công thức nào thì bài báo lại, thay vì đưa ra một công thức sai.
- Ròng rọc và Điện trường không còn đứng yên vì một thông số đang ẩn; xe ben, diều và vài bài khác báo khi góc hoặc lực nhập vào không có nghĩa.
- Thẻ Khoa học của Con lắc, Lò xo và vài bài khác chỉ ghi đã đối chiếu khi thật sự có phép đối chiếu.
- Mở lại một bài trong Lịch sử ngay sau khi đổi thông số thì giữ đúng giá trị vừa đổi.
- AI Teacher hiện và đọc đúng các công thức có số mũ.
- Khung trò chuyện giữ câu đang gõ dở khi đóng hoặc phóng to, và nút đóng luôn bấm được ở cỡ chữ lớn; trang chủ của Virtual Lab cho biết AI đang đọc đề và có nút hủy.
- Phân tử 3D: liên kết đôi và ba của CO₂, C₂H₂, HCN hiện rõ từ góc nhìn đầu tiên, mũi tên phân cực không còn chìm trong nguyên tử; BF₃ và HF ghi đúng là liên kết cộng hóa trị.
- DNA → mRNA → Protein: chuỗi polypeptide được giải phóng không còn chìm sau thanh thời gian.

### Security

- Bộ lọc an toàn của AI Teacher và khung trò chuyện nhận ra thêm nhiều cách viết của câu cầu cứu, yêu cầu nguy hiểm và số điện thoại.

### Known Issues

- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

## [0.13.1] - 2026-12-29

_Phát hành 29/12/2026 lúc 07:24 giờ Việt Nam (00:24 UTC) từ main @ 7ee97cf5 (lượt Release 52411414217, người dùng tự chạy). Bản sửa của phần web kèm hình 3D dựng lại của 18 bài Vật lí, chuẩn bị sau khi thử bản 0.13.0 đã cài. Phần lõi (src-tauri) không đổi, nên chỉ phần web lên 0.13.1 và người đang dùng 0.13.0 cập nhật được ngay trong ứng dụng. Người dùng đã cài bản này sáng 29/12/2026._

Bản 0.13.1 có hình 3D dựng lại của 18 bài Vật lí và sửa những chỗ dễ gặp trong vài phút đầu: hình 3D hầu như không còn biến mất khi kéo thanh trượt, cột thông số không nhảy, SimLab 3D không báo nhầm bộ nhớ đầy; ứng dụng cũng nhẹ hơn.

### Improved

- 18 bài Vật lí có hình 3D dựng lại, giống dụng cụ thật hơn: con lắc, sóng, tụ điện, dòng điện, nam châm, chất khí, hạt nhân… Bấm 3D ở góc hình để xem; số liệu vẫn do bộ máy tính của bài đưa ra.
- Bài Lò xo (định luật Hooke) nay hỏi về độ dãn của lò xo, đúng nội dung của bài, thay vì hỏi chu kì dao động.
- Trong SimLab 3D trên máy tính, bảng điều khiển để các phím lên trước, kí hiệu tay ở sau (khi chơi bằng tay thì ngược lại); phần kí hiệu tay có chỗ rộng hơn nên dễ đọc hơn.

### Fixed

- Hình 2D của bài Điện thế vẽ đúng dấu của bản cực và chiều điện trường khi U âm.
- Kéo thanh trượt trong bài 3D thì hình cũ ở lại tới khi có hình mới, nên sân khấu hầu như không còn trống.
- Lần đầu đổi một thông số, các thanh trượt đứng yên, không còn chạy khỏi con trỏ.
- Mở SimLab 3D không còn hiện nhầm thông báo "Bộ nhớ đang cao".
- Lần đầu vào SimLab 3D, trò chơi không còn đứng vài giây khi nhìn về phía gương.
- Danh mục của SimLab 3D đếm đúng 37 thí nghiệm, nên có thể hoàn thành đủ.
- Giọng đọc của AI Teacher đọc đúng số mũ có dấu phẩy.

### Performance

- Bài Phiêu bạt di truyền, thử thách Cộng hưởng, đồ thị, khung trò chuyện và phòng Động học của SimLab 3D chạy nhẹ hơn; kết quả tính không đổi.

### Changed

- Mọi Thẻ Khoa học chưa có giáo viên duyệt, kể cả các bài Vật lí, nay đều ghi "Đang chờ giáo viên duyệt".

### Known Issues

- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

## [0.13.0] - 2026-12-28

_Phát hành 28/12/2026 lúc 09:52 giờ Việt Nam (02:52 UTC) từ main @ b3b92ad5 (lượt Release 52209146112, người dùng tự chạy). Bản máy tính, chuẩn bị theo yêu cầu của người dùng ngày 24/12/2026 ("Hoàn thiện toàn bộ và đóng góp bản chính thức"): PR #498 và đợt sửa lỗi trước ngày nộp (PR #499). Phần lõi đổi (src-tauri/src), nên phần web và phần lõi cùng lên 0.13.0; web-update.json ghi minNative 0.13.0, nên người dùng cần tải bộ cài mới. Bản Android và Microsoft Store không thuộc bản này (người dùng 24/12/2026: hoàn thiện bản máy tính trước). Các bài Hóa học và Sinh học tự chuyển động (chặng 4–6 của #495) và phần còn lại của #477 chưa có trong bản này._

Bản 0.13.0 cho máy tính: 21 mô phỏng Vật lí mới lấy từ đời thật, thêm các bài tự chuyển động trên thanh thời gian, điều khiển bằng tay trước camera, SimLab 3D tập trung vào khu Vật lí làm lại, ứng dụng nhẹ hơn, và hàng trăm chỗ sai hoặc khó đọc trong các bài đã được sửa.

### Added

- Vật lí 10 có thêm 21 mô phỏng, xếp thành hàng ngay trên hình của bài: robot đi rồi quay lại, robot xuất phát sau, hai lực kế, xe đẩy sau khi buông tay, tời kéo xe chở hàng, thùng hàng trên xe ben, đẩy túi đậu vào vạch, bệ phóng xe đồ chơi, đo g bằng cổng quang, thước rơi đo phản xạ, vật rơi qua vạch, hai vật rơi, drone thả hàng, bi lăn khỏi mép bàn, ném tạ, ném bóng rổ có và không có sức cản, bóng nổi lên trong nước, diều, kéo hàng lên dốc bằng tời và hai xe trên đệm khí.
- Nhiều bài tự chuyển động trên cùng một thanh thời gian có nút chạy, dừng, tua và chọn tốc độ: phóng xạ, phản ứng hạt nhân, cảm ứng điện từ, lực từ, sóng điện từ, chuỗi Fourier, khí lí tưởng, nhiệt và sự chuyển thể, vi sinh vật. Phần lớn các bài này tự chạy khi mở ra; nếu bạn chọn giảm chuyển động thì bài mở ra đứng yên.
- Điều khiển bằng tay trước camera (Windows): nắm tay lại để cầm và kéo vật trong các bài Vật lí có vật kéo được, dùng được cả hai tay; SimLab 3D cũng đi lại được bằng cử chỉ. Camera chỉ bật khi bạn bấm nút; hình ảnh được đọc ngay trên máy, không gửi đi và không lưu lại.
- Khi mô phỏng chạy xong, SimLab hiện kết quả trong một dòng, kèm nút "Vì sao?" để xem lời giải thích.
- Bài tập tự làm trong phần Thử thách của 29 bài Vật lí: gõ đáp số, SimLab tự chấm bằng chính phép tính của bài, không cần AI.

### Improved

- Hình 3D của các bài chuyển động đặt trong nơi chốn thật (sân cỏ, sân bóng rổ, xưởng) bằng ảnh chụp 360°, với vật dụng giống thật và bóng đổ mềm.
- SimLab 3D: khu Vật lí chia thành mười phòng theo mảng kiến thức, mỗi thí nghiệm một bàn để bạn tự lắp dụng cụ; phòng Động học có hình ảnh mới và biển tên kệ đọc được từ cửa.
- Khi một phần của bài gặp lỗi, chỉ phần đó báo lỗi và có nút "Thử lại"; phần còn lại của SimLab vẫn dùng bình thường.

### Fixed

- Đã kiểm lại cả 163 chủ đề của ba môn và sửa hàng trăm chỗ: nhãn đè nhau hoặc bị cắt, hình tràn khung, đồ thị thiếu đơn vị, câu chữ và số liệu hiển thị chưa đúng, nút bấm không phản hồi.
- Dừng, tua lại rồi chạy tiếp một bài Vật lí không còn làm hình và số lệch nhau.
- Các bản 0.12 không tự cài được bản web mới vì gói cập nhật lớn hơn giới hạn của ứng dụng. Từ bản này, cập nhật trong ứng dụng dùng lại được; riêng lần này bạn cần tải bộ cài mới.
- Mở SimLab lần thứ hai giờ đưa cửa sổ đang mở lên trước, thay vì mở thêm một bản rồi hai bản ghi đè tiến độ học của nhau.
- Đáp số và lời giải đúng hơn: con lắc có lực cản không còn hiện chu kì và tốc độ cực đại của con lắc không có lực cản, bài liên kết gene kiểm định số liệu trước khi kết luận, đột biến gene chỉ tô những bộ ba thật sự đổi, công thức phân tử tính được từ phần trăm đã làm tròn.
- Trong ô nhập số đếm, 1.200 được hiểu là một nghìn hai trăm; lưu tệp không còn làm hỏng tệp cũ khi đĩa đầy hoặc mất quyền ghi.
- SimLab 3D: phòng chơi chung hiện đúng số dụng cụ còn trên kệ khi bạn khác lấy đi; đặt lại một bàn thí nghiệm không còn làm một dụng cụ nằm ở hai chỗ.
- Bảng và khung trò chuyện của AI Teacher giữ đủ dấu nhân, vẽ đúng công thức, bảng và đoạn mã.

### Security

- Tăng cường quyền riêng tư: giọng đọc "Tự động" ưu tiên giọng đọc ngay trên máy; camera chụp đề tự tắt khi cửa sổ bị ẩn hoặc thu nhỏ; khi chưa có AI nào sẵn sàng trả lời thì câu hỏi không được gửi đi tra cứu. Cập nhật một thư viện có cảnh báo bảo mật.
- Nhận ra nhiều cách nói hơn khi bạn gặp khủng hoảng, cả khi gõ không dấu, và hiện ngay số điện thoại hỗ trợ; lời nhắn đó không gửi tới AI. Phần nói về dữ liệu gửi đi trong Cài đặt đã viết lại cho đúng với những gì ứng dụng thật sự gửi.

### Performance

- Nhẹ hơn: phần lớn bài 3D mở ra đứng hình ngắn hơn nhiều, SimLab ngừng vẽ khi cửa sổ thu nhỏ, Cài đặt và khung trò chuyện chỉ tải khi bạn mở, hình vẽ không quá 60 khung mỗi giây.
- Gemma tự rời bộ nhớ card đồ họa sau 5 phút không dùng (đổi được trong Cài đặt).

### Changed

- SimLab 3D hiện chỉ mở khu Vật lí. Phòng Hóa học và Sinh học tạm đóng; những gì bạn đã làm ở đó vẫn được giữ trong tệp lưu.
- Dừng hoặc xóa Qwen không còn cần bước xác nhận 18 tuổi; trả lời "chưa đủ 18" thì Qwen tự dừng.

### Known Issues

- Phần lớn bài Hóa học và Sinh học chưa chuyển sang thanh thời gian chung; các bài đó vẫn chạy như trước.
- Nội dung khoa học ghi "Đang chờ giáo viên duyệt" vẫn đang chờ giáo viên xem lại.

## [0.12.5] - 2026-12-11

_Phát hành 11/12/2026 lúc 21:30 giờ Việt Nam (14:30 UTC) từ main @ f97e5f14 (lượt Release 48799181451). Phần lõi đổi (tauri-plugin-fs chỉ cho Android, serde 1.0.230), nên phần web và phần lõi cùng lên 0.12.5; web-update.json ghi minNative 0.12.5, nên ứng dụng cũ hơn cài từ GitHub được báo cần tải bộ cài mới. Bản Android: APK arm64 0.12.5 (versionCode 12005) dựng từ nhánh release/0.12.5, ký bằng khóa của người dùng, để tải lên APKPure theo yêu cầu của người dùng ngày 10/12/2026 ("cố gắng đóng gói nhanh nhất có thể rồi up lên apkpure"). Đợt 2 của #402 (SimLab 3D trên điện thoại, thao tác chạm) không có trong bản này._

Bản 0.12.5: trên điện thoại Android, menu Tệp lưu và mở được tệp, các nút AI nói rõ là chưa có trên điện thoại, bài học đang dừng đỡ tốn pin và APK nhẹ hơn; hộp "Tôi hiểu đề như sau" cho thấy từng bước SimLab xử lý một đề bài.

### Added

- Hộp "Tôi hiểu đề như sau" có thêm phần "Cách SimLab xử lý đề này": các bước từ đọc đề đến chạy mô phỏng, mỗi bước ghi ai làm (AI, SimLab hay bạn) và đang ở trạng thái nào. AI chỉ đọc đề; mọi con số do SimLab tính. Ở chế độ Cơ bản phần này gập lại.

### Improved

- Tệp → Thông tin máy (chế độ Nâng cao) cho biết thêm về màn hình và trình duyệt của máy, để đo SimLab trên điện thoại; các bài 3D cũng báo số khung hình mỗi giây khi hình đang chuyển động.

### Fixed

- Trên điện thoại Android, menu Tệp chạy được: lưu và mở tệp .stemsim, xuất ảnh PNG và CSV, lưu báo cáo của Science Studio, xuất và nhập bài soạn, thêm tệp vào thư viện kiến thức. Thông báo ghi tên tệp.

### Performance

- Bài học đang dừng không vẽ lại liên tục nữa: hình chỉ vẽ lại khi có gì thay đổi (đổi thông số, bấm Bước, đổi giao diện…), nên máy đỡ tốn pin. Mở SimLab 3D thì bài đang chạy tự dừng.
- APK cho điện thoại nhẹ hơn: không còn video giới thiệu SimLab 3D (nút xem video ẩn trên điện thoại) và không còn phần chạy AI trên máy. Bộ cài máy tính bỏ một tệp trùng.

### Changed

- Trên điện thoại Android, AI Teacher, Kết nối AI, Gemma và giọng đọc trên máy hiện rõ "chưa có trên điện thoại" thay vì báo lỗi; "Tự dựng cảnh" là nút chính của ô đề bài. Các mô phỏng vẫn dùng đầy đủ.
- Trên điện thoại Android, "Cập nhật" và "Lịch sử phiên bản" mở trang SimLab trên APKPure.

## [0.12.4] - 2026-12-08

_Phát hành 08/12/2026 lúc 19:51 giờ Việt Nam (12:51 UTC) từ main @ b245036d (lượt Release 48059996339, chạy với publish = true theo yêu cầu của người dùng ngày 08/12/2026: "Tiếp tục cho đến khi hoàn thành toàn bộ không có lỗi và phát hành chính thức"). PR nâng số #400 gộp nhánh release/0.12.4 (nâng số, ghi chú, và phần cuối của #394, #395, #397), nên cả ba PR được GitHub ghi đã gộp. Phần lõi đổi (serde\_json 1.0.154 → 1.0.157 trong Cargo.lock, #396), nên phần web và phần lõi cùng lên 0.12.4; web-update.json ghi minNative 0.12.4, nên ứng dụng 0.12.3 cài từ GitHub được báo cần tải bộ cài mới. Bản Android: APK arm64 0.12.4 (versionCode 12004) đã dựng từ b245036d và ký bằng khóa của người dùng, chờ người dùng tải lên APKPure; chưa phát hành ở đâu khi viết dòng này. Microsoft Store không thuộc bản này._

Bản 0.12.4: SimLab và trò chơi SimLab 3D gọn hơn trên màn hình thấp (như điện thoại xoay ngang) và trong cửa sổ hẹp, SimLab 3D mặc định giới hạn 60 khung hình mỗi giây, chữ tiếng Việt trong trò chơi đặt dấu giống ứng dụng, kèm một bản vá bảo mật.

### Improved

- Màn hình thấp (cao không quá 520 px, rộng dưới 1100 px, như điện thoại xoay ngang): ngăn Thư viện rộng hơn, phần đầu xếp gọn để danh sách bài hiện ra ngay; thanh thời gian gọn lại; nút chuyển 3D / 2D chuyển xuống góc dưới sân khấu nên không bị chữ che; ở các bài Sinh học 3D, các nút giai đoạn không còn tràn lên thanh phát; ở bài chuẩn độ, phần số đo (pH, thanh trượt thể tích) nằm cạnh bình thay vì bị đẩy xuống khuất.
- Cửa sổ hẹp (dưới 800 px, hoặc dưới 960 px trên máy có màn hình cảm ứng): Tìm nhanh, Hoàn tác, Làm lại, Đổi giao diện sáng / tối và Chế độ trình chiếu chuyển từ thanh trên cùng vào menu "Tệp", nên nút "Tệp" và "Cài đặt" không còn bị đẩy ra ngoài màn hình khi đang mở một bài học.
- Màn hình thấp như điện thoại xoay ngang (rộng dưới 1100 px): khung trò chuyện mở cạnh bài học hẹp lại để mô phỏng vẫn có chỗ, ô nhập câu hỏi và các nút nằm trên một hàng khi đủ chỗ; trang AI Teacher đặt quả cầu bên cạnh khung trò chuyện (và bảng, khi mở bảng), cả trang cuộn được và các nút yêu cầu nhanh ("Giải thích lại", "Chậm hơn"…) nằm trên một hàng cuộn ngang.
- Khi điều khiển bằng ngón tay (điện thoại, máy tính bảng), lời hướng dẫn của bảy mô hình 3D (sáu bài Sinh học và bài Alkane, alkene, alkyne, arene) nói "chụm hai ngón để phóng to" thay cho "cuộn để phóng to". Trên màn hình cảm ứng, các ô nhập số cao ít nhất 40 px để dễ chạm.
- SimLab 3D trên màn hình thấp (cao không quá 520 px, như điện thoại xoay ngang): menu chính đặt tên trò chơi ở góc trên bên trái và xếp các nút thành hai cột, nút "Về SimLab" không còn bị đẩy ra ngoài màn hình; các trang của menu gọn hơn; khi chơi, bảng nhiệm vụ hẹp hơn, trên điện thoại và máy tính bảng thì nằm gọn phía trên thanh vật phẩm; trên điện thoại, chữ trên các nút chạm hiện đủ, không còn bị cắt.

### Fixed

- SimLab 3D trên màn hình thấp (như điện thoại xoay ngang): các hộp hỏi trước khi bật đồ họa Cao hoặc Ultra cuộn được bên trong và luôn giữ các nút chọn ở đáy hộp, nên người chơi bằng cảm ứng (không có phím Esc) không còn bị kẹt ở hộp này.

### Security

- Cập nhật một thư viện của phần lõi để vá hai lỗi bảo mật mới được công bố.

### Changed

- SimLab 3D mặc định giới hạn 60 khung hình mỗi giây (trước đây mặc định không giới hạn, chạy theo tần số quét của màn hình), để máy đỡ nóng trên màn hình 90–120 Hz. Mức đã tự chọn trước đó được giữ nguyên; đổi trong Cài đặt → Đồ họa → Giới hạn FPS của trò chơi. Thí nghiệm và kết quả không phụ thuộc vào mức này.
- Chữ tiếng Việt trong SimLab 3D đặt dấu như phần còn lại của ứng dụng: "đồ họa", "xóa", "hủy", "oxi hóa"… Chỉ đổi vị trí dấu, nội dung giữ nguyên.

## [0.12.3] - 2026-12-03

_Phát hành 03/12/2026 lúc 15:41 giờ Việt Nam (08:41 UTC) từ main @ 37e62396 (lượt Release 47066080695, người dùng chạy với publish = true). Người dùng yêu cầu ngày 03/12/2026: "kiểm tra lại toàn bộ rồi up bản mới lên ms store". Gói Microsoft Store 0.12.3.0 dựng từ lượt Release 47045189988 trên main @ ea4574a0 (bản nộp 9, docs/STORE.md), đang chờ Store duyệt khi viết dòng này. Phần lõi đổi (rusqlite 0.41.1 → 0.43.0 trong #374; pin-project-lite 0.2.17 → 0.2.19 trong #378 vì bản cũ bị rút khỏi crates.io; kênh android trong channel.rs và ai/mod.rs của #367), nên phần web và phần lõi cùng lên 0.12.3; web-update.json sẽ ghi minNative 0.12.3. Phần Android (#367) mới chỉ được dựng thử trong CI, chưa phát hành._

Bản 0.12.3: giao diện gọn cho cửa sổ nhỏ, nhãn 2D và 3D trong Thư viện, ma sát trong hai bài cơ học, mô hình 3D rõ hơn ở cả ba môn và nút "Về SimLab" trong SimLab 3D.

### Added

- Cửa sổ hẹp dưới 1100 px: sân khấu rộng hết màn hình; "Thư viện chủ đề" và "Thuộc tính và Thẻ Khoa học" mở thành ngăn kéo từ hai nút trên thanh trên cùng (Esc hoặc bấm ra ngoài để đóng).
- Thư viện ghi nhãn 2D hoặc 3D cho từng bài ở cả ba môn.
- Định luật III Newton: sau khi lò xo đẩy, hai xe chậm dần rồi dừng trên hai đoạn ray nhám (thông số mới "Hệ số ma sát lăn ở đoạn nhám"; đặt 0 thì ray nhẵn như trước). Lời giải có thêm quãng đường và thời gian mỗi xe đi tới khi dừng.
- Va chạm: hai vật trượt trên mặt bàn có ma sát, chậm dần rồi dừng (thông số mới "Hệ số ma sát trượt với mặt bàn"; đặt 0 thì mặt bàn nhẵn như trước). v₁, v₂ nay là vận tốc ngay trước va chạm.
- SimLab 3D: nút "Về SimLab" nằm trong menu chính của trò chơi; thanh phía trên trò chơi được bỏ để trò chơi có thêm chỗ.

### Improved

- Mô hình 3D rõ hơn ở cả ba môn: nhiều hình được căn khung chặt hơn, nhãn ít đè lên nhau hơn, dây, lò xo và đường sức dày và rõ hơn, ô tinh thể vừa khung, bào quan tô màu rõ hơn.
- Bài Cảm ứng điện từ 3D: cực N tô đỏ, cực S tô xanh, và chú thích dưới hình nói rõ đây là quy ước thường gặp ở nam châm thí nghiệm, không phải màu của điện tích.
- AI Teacher có biểu tượng mới: quả cầu chấm giống trang AI Teacher, thay cho mặt cười.

## [0.12.2] - 2026-11-30

_Phát hành 30/11/2026 lúc 14:13 giờ Việt Nam (07:13 UTC) từ main @ 65d16a80 (lượt Release 46368833525). AI Teacher hiểu trò chơi SimLab 3D và chính ứng dụng (#360, có phần do Antigravity viết, Máy A rà và sửa), bản vá bảo mật cho ba thư viện của phần lõi (#361 và curve25519-dalek trong PR nâng số #365) và việc kiểm tra trên máy (#362). Phần lõi đổi Cargo.lock (cookie 0.18.3, url 2.5.9), nên phần web và phần lõi cùng lên 0.12.2; web-update.json ghi minNative 0.12.2, nên ứng dụng 0.12.1 cài từ GitHub được báo cần tải bộ cài mới. Không bắt buộc cập nhật: minRequired giữ 0.12.0. Gói Microsoft Store SimLab\_0.12.2.0\_x64.msix: bản nộp 8 trong docs/STORE.md, gửi duyệt 01/12/2026, đã lên Store. Số 0.12.2 thuộc kế hoạch #364 (người dùng chọn "Phát hành bản mới", 30/11/2026)._

Bản 0.12.2: AI Teacher hiểu trò chơi SimLab 3D và chính ứng dụng SimLab, kèm một bản vá bảo mật.

### Added

- AI Teacher trả lời câu hỏi về trò chơi SimLab 3D (các phòng, thí nghiệm, phím điều khiển, nhiệm vụ hướng dẫn, thầy Quang, chơi qua LAN) theo hướng dẫn lấy từ chính trò chơi.
- AI Teacher trả lời câu hỏi về chính SimLab: các màn hình, phím tắt, cài đặt và các chế độ AI.

### Security

- Cập nhật ba thư viện của phần lõi để vá các lỗi bảo mật mới được công bố.

## [0.12.1] - 2026-11-21

_Phát hành 21/11/2026 lúc 05:58 giờ Việt Nam (22:58 UTC ngày 20/11) từ main @ 392681b1 (lượt Release 44830235120, người dùng chạy; Claude thử chạy hộ khi người dùng nhờ "publish bản cập nhật mới lên ms store và github" nhưng lệnh bị chặn). Sửa lỗi giao diện người dùng báo sau khi cài 0.12.0. Số 0.12.1 do người dùng yêu cầu ("Chuẩn bị bản 0.12.1"). Phần web và phần lõi cùng lên 0.12.1. Không có thay đổi Rust sau v0.12.0: lõi được nâng số chỉ để có gói Microsoft Store 0.12.1.0 (Store chỉ nhận gói có số lớn hơn 0.12.0.0 của bản nộp 6; người dùng yêu cầu "Làm gói 0.12.1.0 và nộp lại lên Store", docs/STORE.md). Vì vậy web-update.json ghi minNative 0.12.1, nên ứng dụng 0.12.0 cài từ GitHub được báo cần tải bộ cài mới; bộ cài trong bản phát hành mang số 0.12.1. Không bắt buộc cập nhật: minRequired giữ 0.12.0 của bản trước. Gói Microsoft Store SimLab\_0.12.1.0\_x64.msix lấy từ lượt dựng thử 44773060452 (publish=false, main 1ad03e90; từ 1ad03e90 tới 392681b1 chỉ thêm tài liệu, #354): bản nộp 7 trong docs/STORE.md, gửi duyệt 21/11/2026._

Bản 0.12.1 sửa các lỗi giao diện sau bản 0.12.0: menu SimLab 3D hiện đủ nút trên màn hình máy xách tay, và vài chỗ hiển thị trong SimLab gọn gàng hơn.

### Fixed

- SimLab 3D: trên màn hình máy xách tay, nút Cài đặt của menu không còn bị cắt ở mép dưới.
- SimLab 3D: bấm chuột trong đoạn phim mở đầu không còn vô tình vào game.
- SimLab 3D: thẻ Điều khiển trong Cài đặt có lại tên.
- Lần đầu mở app: dòng ghi chú dưới các lớp không còn dính vào thẻ đang chọn.
- Ô Tìm chủ đề không còn lấn xuống danh sách; trang Hôm nay học gì? không còn dải tối ở cuối trang.

## [0.12.0] - 2026-11-20

_Phát hành 20/11/2026 từ main @ 0a662998 (lượt Release 44700384834, người dùng chạy). Có thay đổi Rust (#280, #328, #341) nên phần web và phần lõi cùng lên 0.12.0: bộ cài trong bản phát hành mang số 0.12.0, web-update.json ghi minNative 0.12.0, nên ứng dụng 0.8.2 cài từ GitHub được báo cần tải bộ cài mới. Bắt buộc cập nhật: minRequired 0.12.0 (người dùng chọn khi chạy lượt Release). Số 0.12.0 do Claude chọn theo quy tắc của docs/RELEASE.md khi người dùng giao quyền tự quyết (thêm tính năng → tăng số giữa; lõi và web cùng một số). Gói Microsoft Store (SimLab\_0.12.0.0\_x64.msix) nộp riêng: bản nộp 6 trong docs/STORE.md._

Bản 0.12.0 thêm Qwen 3.5 9B chạy ngay trên máy em, chơi chung SimLab 3D với bạn trong cùng mạng LAN, công cụ mới cho phòng thí nghiệm (Sổ ghi, Quét tham số, Theo dõi một hạt) và nhiều sửa lỗi cho AI Teacher.

### Added

- AI Teacher: Qwen 3.5 9B chạy ngay trong SimLab trên máy em, tải về khi em chọn; cần card đồ họa rời có từ 8 GB bộ nhớ.
- SimLab 3D: chơi chung với bạn trong cùng mạng LAN, thấy nhau di chuyển, thấy tên và trò chuyện bằng chữ (không có giọng nói).
- SimLab 3D: bản cập nhật mới của trò chơi.
- Phòng thí nghiệm: tab "Sổ ghi" lưu mỗi lần chạy bài Vật lí cùng đáp số.
- Chế độ Nâng cao: "Quét tham số" vẽ một đáp số theo một tham số.
- Hộp khí: "Theo dõi một hạt" (hình minh họa).
- Nguyên phân và giảm phân 3D: "Làm mờ phần còn lại" để nhìn rõ phần đang chọn.
- Ctrl+/ mở danh sách phím tắt.
- Cài đặt → Chuyển động: Theo hệ thống, Giảm hoặc Đầy đủ.
- Xóa cuộc trò chuyện với AI Teacher có nút hoàn tác.

### Improved

- Trong phòng thí nghiệm, khung AI Teacher là một cột riêng, không còn che mô phỏng.
- AI Teacher có giao diện đồng đều với phần còn lại của SimLab; câu trả lời hiện dần đúng định dạng trong lúc viết.
- Cài đặt: trang "AI trong SimLab" gồm cả Gemma và Qwen.
- Gemma: "Viết tiếp" nối liền mạch hơn, không mở lại bằng câu dẫn, không lặp hay chép lại phần đã viết.
- Gemma: câu trả lời không còn đọc lại ghi chú của thư viện hay nói về ghi chú đó.
- Gemma: thanh tải và nạp mô hình không còn nhảy lùi.
- Trang mở đầu có màn mở đầu và nền chuyển động nhẹ.
- Nút logo có tên rõ ràng và huy hiệu dễ đọc hơn, ở cả nền sáng và tối.

### Fixed

- AI Teacher: danh sách đánh số hiện đúng số; dấu chọn Deepthink hiện đúng; báo lỗi có nút mở đúng trang Cài đặt.
- AI Teacher: câu hỏi đã dừng không còn được gửi lại; công thức trong chữ đậm hiện đúng; tiêu đề không còn dấu "#" thừa.
- Nhãn "Số do AI tự đưa ra" đọc đúng phân số như ½, ¼ và (a)/(b).
- Khung mô phỏng không còn kéo con trỏ ra khỏi ô đề bài.
- Hộp khí vẫn chạy khi em chọn giảm chuyển động.

### Security

- Phòng chơi chung chỉ mở trong mạng nội bộ khi em tạo phòng, chỉ nhận kết nối từ SimLab và giới hạn số kết nối.

### Changed

- Bỏ vòng tròn chuyển màn khi bấm.
- Cập nhật các thư viện dùng chung.

### Known Issues

- Với Gemma 1B và E2B, câu trả lời đôi khi lạc đề, thiếu công thức, đánh số lại hoặc bỏ dở một mục khi "Viết tiếp".
- Chơi chung qua LAN mới được thử trên một máy. Lần đầu tạo phòng, Windows có thể hỏi về tường lửa: chọn mạng riêng tư.
- Một số nội dung mới (Theo dõi một hạt, trò chơi) đang chờ giáo viên duyệt.

## [0.11.0] - 2026-11-18

_Phát hành 18/11/2026 từ main @ e3a839dc (lượt Release 44203229726, người dùng chạy). Gói lớp 12 (#255): mọi bài lí thuyết của Vật lí 12 (21/21), Hóa học 12 (22/22) và Sinh học 12 (28/28) có chủ đề, qua 14 đợt (#293–#307); và hình 3D cho mọi bài làm được 3D (#302, chín đợt 6a–6i, PR #309–#316), cùng sửa bước npm audit (#317). Mỗi PR CI 8/8 xanh trước khi gộp. Chỉ phần web lên 0.11.0; lõi vẫn 0.8.2 (không có thay đổi Rust), nên web-update.json ghi minNative 0.8.2 và ứng dụng 0.8.2 cài từ GitHub nhận qua cập nhật trong app; bộ cài trong bản phát hành vẫn mang số 0.8.2. Bắt buộc cập nhật: minRequired 0.11.0 (người dùng chọn khi chạy lượt Release). Hộp “Có gì mới” đóng gói trong bản này được viết trước khi ghi chú nhắc tới hình 3D (thêm 18/11 sau khi phát hành)._

Bản 0.11.0 hoàn thành chương trình lớp 12 theo sách Kết nối tri thức: mọi bài lí thuyết của Vật lí 12, Hóa học 12 và Sinh học 12 đều có bài học trong SimLab, số liệu lấy từ sách giáo khoa và có ghi trang.

### Added

- Vật lí 12: nội năng, nhiệt độ, nhiệt dung riêng, nhiệt nóng chảy và nhiệt hóa hơi riêng; khí lí tưởng và các định luật chất khí; lực từ, cảm ứng từ, cảm ứng điện từ và máy phát điện xoay chiều; cấu trúc hạt nhân, năng lượng liên kết và hiện tượng phóng xạ.
- Hóa học 12: ester và chất béo, amine, amino acid và peptide, thế điện cực và pin Galvani, tính chất của kim loại, nguyên tố nhóm IA và IIA, kim loại chuyển tiếp, phức chất (có mô hình 3D khi sách nêu dạng hình học).
- Sinh học 12: operon lac, di truyền liên kết với giới tính, liên kết và hoán vị gene, đột biến nhiễm sắc thể, bằng chứng tiến hóa và các đại địa chất, giới hạn sinh thái, tháp sinh thái và hiệu suất sinh thái.
- Thêm các bài học có hướng dẫn cho những bài chủ yếu mô tả: dự đoán trước, rồi làm các hoạt động xếp thứ tự, phân loại, ghép.
- Hình 3D cho nhiều bài (bấm nút 3D trên hình): Vật lí — điện trường, điện thế, tụ điện, dòng điện, lực từ, cảm ứng điện từ, sóng điện từ, sóng cơ, giao thoa, sóng dừng, khí lí tưởng, nội năng và nhiệt lượng, hạt nhân, phóng xạ, các bài ném, chuyển động tròn đều, định luật II Kepler, con lắc đơn, con lắc lò xo; Hóa học — orbital, thành phần nguyên tử, hydrocarbon; Sinh học 12 — operon lac, di truyền liên kết với giới tính, liên kết gene, đột biến cấu trúc nhiễm sắc thể. Mọi số trong hình do SimLab tính, như hình 2D.

### Improved

- Thư viện xếp các bài lớp 12 theo đúng chương và bài của sách; mỗi thẻ khoa học ghi tên bài và trang sách.

### Known Issues

- Nội dung lớp 12 đang chờ giáo viên duyệt; những chỗ sách in chưa khớp nhau được ghi rõ trong bài.

## [0.10.0] - 2026-11-17

_Phát hành 17/11/2026 từ main @ d21a55f9 (lượt Release 43987526826, người dùng chạy). Gói lớp 11 (#255): mọi bài lý thuyết của Vật lí 11 (20/20), Hóa học 11 (19/19) và Sinh học 11 (20/20) có chủ đề, qua 12 đợt 2a–2l (PR #277, #278, #279, #283–#291, mỗi PR CI 8/8 xanh). Chỉ phần web lên 0.10.0; phần lõi vẫn 0.8.2 (không có thay đổi Rust), nên web-update.json ghi minNative 0.8.2 và ứng dụng 0.8.2 cài từ GitHub nhận qua cập nhật trong app; bộ cài trong bản phát hành vẫn mang số 0.8.2. Không bắt buộc cập nhật (minRequired để trống). Bản Store nhận ở lần nộp có lõi mới._

Bản 0.10.0 hoàn thành chương trình lớp 11 theo sách Kết nối tri thức: mọi bài lí thuyết của Vật lí 11, Hóa học 11 và Sinh học 11 đều có bài học trong SimLab, số liệu lấy từ sách giáo khoa và có ghi trang.

### Added

- Vật lí 11: sóng ngang và sóng dọc, sóng điện từ và thang sóng điện từ, điện thế và công của lực điện, tụ điện ghép nối tiếp và song song, cường độ dòng điện và tốc độ trôi của electron.
- Hóa học 11: pH và chất chỉ thị, nitrogen và sulfur trên trục số oxi hóa, nhóm chức và lập công thức phân tử, đồng phân, hydrocarbon, dẫn xuất halogen, alcohol, phenol, hợp chất carbonyl và carboxylic acid; thêm bài học có hướng dẫn về tách biệt và tinh chế.
- Sinh học 11: hai mươi bài học có hướng dẫn, từ trao đổi chất, cảm ứng, sinh trưởng và phát triển đến sinh sản, mỗi bài có câu dự đoán và các hoạt động xếp thứ tự, phân loại, ghép.

### Improved

- Thư viện xếp các bài lớp 11 theo đúng chương và bài của sách; mỗi thẻ khoa học ghi tên bài và trang sách.
- Bài chuẩn độ acid – base dùng hằng số Kw của sách giáo khoa.

### Known Issues

- Nội dung lớp 11 đang chờ giáo viên duyệt; ba chỗ sách in chưa khớp (một nhiệt độ sôi, một phần trăm phân li, một phương trình) được ghi rõ trong bài.

## [0.9.1] - 2026-11-16

_Phát hành 16/11/2026 từ main @ 59303d21 (lượt Release 43849341900, người dùng chạy). Hai việc còn lại của gói lớp 10 (#255): viết “hóa” và bảng ion nhiều nguyên tử (người dùng trả lời 16/11/2026). Chỉ phần web lên 0.9.1; phần lõi vẫn 0.8.2 (không có thay đổi Rust), nên web-update.json ghi minNative 0.8.2 và ứng dụng 0.8.2 cài từ GitHub nhận qua cập nhật trong app; bộ cài trong bản phát hành vẫn mang số 0.8.2. Không bắt buộc cập nhật (minRequired để trống). Bản Store nhận ở lần nộp có lõi mới._

Bản 0.9.1 làm nốt hai việc của gói lớp 10: app tính được số oxi hóa trong các muối như CuSO₄, AgNO₃, NH₄Cl nhờ bảng ion nhiều nguyên tử, và chữ “hóa” được viết thống nhất trong toàn app.

### Added

- Bảng ion nhiều nguyên tử cho bài Phản ứng oxi hóa – khử: NH₄⁺ theo sách giáo khoa (Quy tắc 4); SO₄²⁻, NO₃⁻, CO₃²⁻, PO₄³⁻ theo OpenStax.

### Improved

- Fe + CuSO₄, Cu + HNO₃ đặc và loãng nay có số oxi hóa, chất khử, chất oxi hóa và số electron trao đổi; AgNO₃ + NaCl và NH₄Cl → NH₃ + HCl được xếp đúng là không phải phản ứng oxi hóa – khử.

### Changed

- Toàn app viết “hóa”, “họa”, “hòa”, “khóa”, “tỏa”, “thủy” (dấu trên chữ cái đầu của vần). Tên bài trong mục lục sách vẫn chép đúng như sách in.

### Known Issues

- Bảng ion nhiều nguyên tử và cách đọc muối đang chờ giáo viên duyệt.

## [0.9.0] - 2026-11-16

_Phát hành 16/11/2026 từ main @ cc285f00 (lượt Release 43790944755). Gói lớp 10 (#255): đủ 59/59 bài lý thuyết lớp 10. Chỉ phần web lên 0.9.0; phần lõi vẫn 0.8.2 (không có thay đổi Rust), nên web-update.json ghi minNative 0.8.2 và ứng dụng 0.8.2 cài từ GitHub nhận qua cập nhật trong app; bộ cài trong bản phát hành vẫn mang số 0.8.2. Không bắt buộc cập nhật (minRequired để trống). Bản Store nhận ở lần nộp có lõi mới. Người dùng yêu cầu phát hành khi hoàn thiện (16/11/2026)._

Bản 0.9.0 có đủ các bài lý thuyết lớp 10 theo sách Kết nối tri thức: thêm 30 chủ đề Vật lí, Hóa học và Sinh học (8 trong số đó là bài học có hướng dẫn), lấy số liệu theo sách giáo khoa, và quay về giao diện cửa sổ quen thuộc.

### Added

- Vật lí 10: Tổng hợp và phân tích lực; Định luật III Newton; Trọng lực và lực căng dây; Lực cản của chất lưu; Moment lực và cân bằng vật rắn; Công, công suất và hiệu suất; Áp suất chất lỏng.
- Hóa học 10: Thành phần của nguyên tử; Nguyên tố hóa học và đồng vị; Oxide và hydroxide trong chu kì 3; Quy tắc octet; Liên kết ion; Liên kết cộng hóa trị; Liên kết hydrogen và tương tác van der Waals; Phản ứng oxi hoá – khử; Biến thiên enthalpy của phản ứng; Nhóm halogen; Hydrogen halide · Muối halide.
- Sinh học 10: Các nguyên tố hóa học và nước; Các phân tử sinh học (phân tử 3D); Sinh trưởng của quần thể vi khuẩn; Khái quát về virus (hình 3D).
- Tám bài Sinh học 10 chỉ mô tả (Bài 3, 12, 13, 14, 19, 20, 22, 25) thành bài học có hướng dẫn: dự đoán trước, rồi xếp thứ tự, ghép cặp, phân nhóm theo nội dung sách, kiểm tra và xem lí do. Các bài này không phải mô phỏng.

### Improved

- Mọi bài lý thuyết lớp 10 (59 bài) đều có chủ đề trong mục Lớp 10, xếp theo mục lục sách Kết nối tri thức.
- Thẻ Khoa học các bài Vật lí 10 ghi bài và trang sách giáo khoa; kí hiệu viết như sách (giao diện tiếng Anh dùng kí hiệu tiếng Anh).

### Changed

- Giao diện quay về cửa sổ quen thuộc: thanh trên, cột Thư viện, khung giữa, bảng dưới và cột Thuộc tính. Bàn thí nghiệm và khung chọn môn học không còn hiện; nút SimLab 3D, Thông tin máy và chế độ sáng/tối vẫn còn.
- Số liệu theo sách giáo khoa trước: g mặc định là 9,8 m/s² như SGK (máy đang để 9,81 tự chuyển sang 9,8; giá trị khác bạn tự chọn được giữ), nước ở 20 °C là 999 kg/m³ (SGK Bảng 34.2). Đề bài cho số nào thì vẫn dùng số của đề.

### Known Issues

- Câu chữ, số liệu và vị trí bài trong lớp của các bài mới đang chờ giáo viên duyệt.
- Ở vài chỗ sách giáo khoa ghi hai số khác nhau (nhiệt độ sôi của H₂S, biến thiên enthalpy khi phân hủy CaCO₃ và của phản ứng nhiệt nhôm): app dùng số trong bảng của sách và ghi chú số còn lại.

## [0.8.2] - 2026-11-14

_Phát hành 14/11/2026 từ main @ e89c7e06 (lượt Release 43601965239). Phần web và phần lõi cùng lên 0.8.2 vì lõi Rust đổi thư viện kể từ 0.8.1 (PR #251), nên ứng dụng 0.8.1 cài từ GitHub được báo cài bộ cài mới. Không bắt buộc cập nhật (minRequired để trống). Bản Store: gói 0.8.2.0, người dùng nộp tay trong Partner Center. notesReady đặt true khi mở PR #254; người dùng gộp PR ngày 14/11/2026._

Bản 0.8.2 sửa Thẻ Khoa học của các bài ném và bài Các định luật Newton, thêm ảnh bìa cho mọi thẻ bài Hóa học và Sinh học, và đổi tên "Suy nghĩ kĩ (Think)" thành "Deepthink".

### Added

- Ảnh bìa cho mọi thẻ bài Hóa học, Sinh học và bài Hoạ âm và chuỗi Fourier: chụp từ chính mô phỏng của bài, theo giao diện sáng hoặc tối. Thẻ "Tiếp tục" cũng có ảnh.

### Fixed

- Thẻ Khoa học của Ném ngang và Rơi tự do hiện đúng phương trình của bài (trước đây hiện phương trình của Ném xiên, có góc α).
- Thẻ Khoa học của Các định luật Newton hiện công thức của mặt đường ngang (N = mg − F sin α), không còn công thức mặt phẳng nghiêng.
- Sai lệch kiểm chứng trên Thẻ Khoa học ghi theo cách viết số thông thường (ví dụ 5·10⁻¹⁶), không còn dạng "0.0e+0".
- Dung lượng mô hình AI và khối lượng mol dùng dấu phẩy thập phân (3,80 GB; 46,07 g/mol).
- Bài Tinh thể kim loại và NaCl: hình 3D của ô mạng lại lấp đầy khung mô phỏng (trước đây co lại thành một dải mỏng ở trên cùng, gần như không thấy tinh thể).
- Ô nhập số hiện đủ giá trị: hằng số Coulomb k = 8987550000 N·m²/C² trước đây chỉ thấy "89875".
- Dòng "Có thể chỉnh khi đang chạy (tính là can thiệp)" dưới thanh trượt g nằm gọn trên một hàng (trước đây bị dồn mỗi dòng một chữ).
- Giao diện tiếng Anh không còn chữ tiếng Việt: bài chuẩn độ ghi V\_eq, danh sách nguyên tố, thẻ nguyên tố và chú thích bảng tuần hoàn không kèm tên tiếng Việt, ghi chú quang điện dùng K\_max.
- Bài chuẩn độ: chỉ số dưới của V\_tđ nằm đúng dòng (trước đây bị đẩy lên như số mũ).

### Security

- Cập nhật hai thư viện mạng có lỗ hổng đã biết.

### Changed

- Nút "Suy nghĩ kĩ (Think)" của AI Teacher nay tên là "Deepthink" (một AI thứ hai rà soát câu trả lời, như trước).
- Đầu trang AI Teacher không còn nhãn "Là một AI"; tên AI Teacher, dòng chú thích dưới khung chat và nhãn "AI hỗ trợ" trên mỗi câu trả lời vẫn cho biết đây là AI.

### Known Issues

- Bài Phiêu bạt di truyền ở dạng 3D: ba đường chỉ tên bên trái vẫn cắt qua hình một hòn đảo khi có nhiều đảo.
- Vị trí các bài trong từng lớp (Lớp 10 · 11 · 12) lấy từ mục lục sách Kết nối tri thức và đang chờ giáo viên duyệt.
- Câu chữ và dữ liệu có nguồn của các bài mới đang chờ giáo viên duyệt; số liệu trên màn hình vẫn do mô hình của bài tính.
- Bài Định luật II Kepler dùng đơn vị tương đối (bán trục lớn bằng 1), chưa có số liệu hành tinh thật; bài Tinh thể chưa ghi độ dài cạnh ô mạng.
- Bài Chuẩn độ chỉ có acid mạnh với base mạnh; acid yếu và dung dịch đệm chưa có.
- SimLab 3D trong app không có mức đồ hoạ Ultra, chơi nhiều người, trò chuyện bằng giọng và khuôn mặt từ ảnh.

## [0.8.1] - 2026-11-13

_Phát hành 13/11/2026 từ main @ a171a0f (lượt Release 43438967262). Gộp mọi thay đổi của 0.8.0 (bản đó không phát hành riêng). Phần web và phần lõi cùng số 0.8.1 vì lõi Rust đã đổi kể từ 0.7.1 (thư viện Cargo, PR #125 và #199), nên ứng dụng 0.7.1 cài từ GitHub được báo cài bộ cài mới thay vì cập nhật trong app. Không bắt buộc cập nhật (minRequired để trống). Bản Store: gói 0.8.1.0, người dùng nộp tay trong Partner Center. notesReady đặt true ngày 12/11/2026 theo lời đồng ý của người dùng, sau khi rà ghi chú._

Bản 0.8.1 có giao diện mới "Bàn thí nghiệm" và gộp mọi thay đổi của bản 0.8.0 (bản đó không phát hành riêng). Có nhiều bài mới bám sách Kết nối tri thức, như Chuyển động tròn đều, Giao thoa sóng, Mạch điện một chiều, Chuẩn độ acid – base và Từ tế bào đến DNA, cùng thanh chọn Lớp 10 · 11 · 12; Phòng thí nghiệm nay tên là Virtual Lab. Giao diện cũng dễ đọc và dễ bấm hơn, và các bài có chuyển động lặp lại nay chạy liên tục tới khi em bấm Tạm dừng.

### Added

- Giao diện mới "Bàn thí nghiệm" thay cho giao diện cũ: kệ bài để chọn chủ đề; khi mở một bài, sổ ở bên trái (Đồ thị, Lời giải, Thẻ Khoa học…), khay thông số ở bên phải và mép bàn ở dưới khung mô phỏng với nút Chạy, thanh tua và tốc độ.
- Vật lí: bài Chuyển động tròn đều (Vật lí 10, Bài 31–32). Em chọn đề cho biết tốc độ, tốc độ góc, chu kì hay tần số; app tính các đại lượng còn lại, gia tốc hướng tâm và lực hướng tâm.
- Vật lí: bài Sóng dừng trên dây (Vật lí 11, Bài 13). Xem bụng, nút và số bó sóng; khi chưa có sóng dừng, nút "Dùng fₙ" đặt đúng tần số cộng hưởng gần nhất.
- Vật lí: bài Điện trường của điện tích điểm (Vật lí 11, Bài 16–18). Đặt một đến ba điện tích hoặc hai bản tụ phẳng, xem đường sức, điểm có điện trường bằng 0 và lực lên điện tích thử.
- Vật lí: bài Giao thoa sóng hai nguồn (Vật lí 11, Bài 12). Kéo một nguồn hoặc điểm M; app đếm số cực đại, cực tiểu trên đoạn S₁S₂ và tính biên độ tại M. Khi hai tần số khác nhau, em thấy hiện tượng phách (phần mở rộng ngoài sách).
- Vật lí: bài Dao động cưỡng bức và cộng hưởng. Đồ thị biên độ theo tần số góc của ngoại lực cho thấy cộng hưởng; có thử thách "Tìm cộng hưởng".
- Vật lí: bài Mạch điện một chiều (Vật lí 11, Bài 23–25). Nguồn có điện trở trong, 7 cách mắc điện trở, ampe kế và vôn kế; lời giải từng bước, mọi đáp số đều được kiểm chéo.
- Vật lí: bài Định luật II Kepler (mở rộng, ngoài sách Kết nối tri thức). Quỹ đạo elip và các dải quét có diện tích bằng nhau trong những khoảng thời gian bằng nhau.
- Vật lí: bài Hoạ âm và chuỗi Fourier. Cộng dần các hoạ âm để dựng sóng vuông hoặc răng cưa; nút "Nghe" phát đúng âm đang vẽ.
- Vật lí: đồ thị không gian pha cho Lò xo, Con lắc lò xo và Con lắc đơn; con lắc lò xo không có lực cản còn có vòng tròn pha.
- Hoá học: bài Chuẩn độ acid – base. HCl trong cốc, NaOH từ buret; kéo thể tích NaOH để thấy pH và màu chất chỉ thị đổi, cùng đường cong chuẩn độ.
- Hoá học: bài Tinh thể kim loại và NaCl, hình 3D. App đếm số hạt trong một ô mạng, số phối trí và độ đặc khít của lập phương tâm khối, tâm mặt, lục phương đặc khít và NaCl.
- Hoá học: bài Cân bằng hoá học có giản đồ năng lượng phản ứng, vẽ từ năng lượng hoạt hoá em nhập; bài Phân tử 3D có thêm 22 phân tử hữu cơ và ô "Lọc theo nhóm chức".
- Sinh học: bài Tế bào nhân sơ và tế bào nhân thực (Sinh học 10, Bài 7–8), có hình 3D và 2D. Bấm một bộ phận để xem tên và chức năng.
- Sinh học: bài Từ tế bào đến DNA. Phóng to qua 6 cấp, từ tế bào tới chuỗi xoắn kép DNA; mỗi cấp có thước tỉ lệ.
- Kệ bài và bước làm quen có thanh Lớp 10 · 11 · 12 · Tất cả, xếp chủ đề theo mục lục sách Kết nối tri thức. Cách xếp này đang chờ giáo viên duyệt.
- Science Studio có hướng dẫn "Cách học" ngay trong app.
- AI Teacher dùng kết quả do SimLab tính cho thêm 8 dạng câu hỏi: khối lượng mol, cấu hình electron, đổi đơn vị, codon, mạch bổ sung và chuỗi axit amin, phép lai Mendel, Hardy–Weinberg và hằng số vật lí.
- Chế độ trưng bày: Ctrl+K → "Chế độ trưng bày (tự chạy các cảnh)" tự chạy 8 cảnh có sẵn ở chế độ trình chiếu; bấm hoặc nhấn một phím bất kì để dừng.
- Ở chế độ Nâng cao, Tệp → "Thông tin máy" cho xem mức chất lượng hiển thị (kèm lúc đo), FPS và RAM.
- Trò chơi SimLab 3D: một phòng thí nghiệm 3D nhìn qua mắt người chơi, mở từ Virtual Lab → SimLab 3D. Em chuẩn bị đồ bảo hộ rồi làm các thí nghiệm rơi tự do, ném xiên, con lắc và lò xo. Chỉ chơi một người.
- AI Teacher có diện mạo mới: một quả cầu hạt sáng đổi theo việc thầy đang làm (chờ, nghe em gõ, suy nghĩ, giảng) và phồng lên theo giọng đọc; sân khấu riêng cho giao diện sáng và tối; tab 01 Trò chuyện · 02 Bảng giảng; câu trả lời nằm trên thẻ kính. Khi sang Bảng giảng, quả cầu thu nhỏ về góc. Ở chế độ Nâng cao có thêm tab Ghi nhớ (thầy đang nhớ gì của cuộc trò chuyện) và Lượt dùng (số lượt AI trực tuyến hôm nay so với giới hạn em đặt).

### Improved

- Đồ thị các bài Vật lí đọc được trên màn hình 1366×768.
- Thẻ bài trên kệ ghi "Đã mở" cho mọi chủ đề em đã mở, kèm số bước đã làm.
- Bảng "Tôi hiểu đề như sau" báo khi đề cho một đại lượng mà cách bố trí đang chọn không dùng tới.
- Khi AI đọc đề: số viết dạng 4.10⁻⁸ được đọc đúng, số bịa rất nhỏ bị chặn chắc hơn, và bảng báo khi dấu của điện tích có thể không khớp với đề.
- AI đọc đề hiểu số thập phân dài như 0,2187 là một số.
- Rà soát toàn bộ giao diện: chữ tiếng Việt thống nhất, lựa chọn "API" nay gọi là "AI trực tuyến", nút đủ lớn để bấm, nhãn trên hình 3D Sinh học không che nhau.
- Hình Vật lí: nhãn có chỉ số dưới thật, tên mũi tên đặt sau đầu mũi tên, hai đường có thể trùng nhau được vẽ nét đứt; số trên trục không còn bị thanh công cụ che.
- Ô nhập số hiểu cả "9,81" lẫn "9.81"; khi số vượt giới hạn, dưới ô ghi rõ mô phỏng đang chạy với giá trị nào.
- Đồ thị đủ điểm khi chạy chậm hoặc bấm "Bước" từng bước; bảng Số liệu và tệp CSV vẫn là giá trị do mô hình tính, không nội suy.
- Bảng Lời giải chỉ ghi "khớp" khi phép kiểm chéo độc lập lệch không quá một phần trăm triệu; đáp số gần 0 ghi độ lệch kèm đơn vị.
- Mọi chữ của Bàn thí nghiệm to theo Cài đặt → Cỡ chữ; khi chữ to, ô Tìm và trạng thái AI chỉ còn biểu tượng để tên bài có chỗ.
- Dễ đọc và dễ bấm hơn ở mọi màn hình: chữ nhỏ nhất 12 px, mọi vùng bấm ít nhất 40 px, có viền rõ khi dùng bàn phím; tên bài và nhãn dài không còn bị cắt, chữ đầy đủ hiện khi rê chuột hoặc dùng bàn phím.
- Các bài có chuyển động lặp lại chạy liên tục tới khi em bấm Tạm dừng: chuyển động tròn đều, Kepler, dao động cưỡng bức, giao thoa, sóng dừng, lò xo và con lắc; trong Sinh học: con mồi – vật ăn thịt, tăng trưởng logistic, khuếch tán và thẩm thấu. Bảng Số liệu và tệp CSV ghi rõ đoạn thời gian đang giữ.
- Khi một bài chạy lâu làm năng lượng lệch khỏi giá trị ban đầu quá một phần tỉ, Thẻ Khoa học báo ngay và có nút chạy lại.
- Khi máy bật “giảm chuyển động”, các bài mở ở trạng thái dừng.
- Hoá học: bảng tuần hoàn ô to, chữ rõ, bấm vào chú giải để làm nổi một nhóm; bài Maxwell–Boltzmann hiện biểu đồ phân bố tốc độ ngay cạnh hộp khí. Thanh trượt Hoá và Sinh có ô nhập số và nút −/+ như bài Vật lí.
- AI Teacher gọn hơn: một tiêu đề, thêm chỗ cho cuộc trò chuyện; khi chưa kết nối AI có thẻ hướng dẫn “Kết nối AI”; nút Think nay ghi “Suy nghĩ kĩ (Think)”.
- Khi chữ to, đầu trang gọn lại: Hoàn tác và Làm lại vào menu Tệp, đường dẫn giữa thu thành “…” (đọc đủ khi rê chuột hoặc dùng bàn phím).

### Fixed

- Bảng của AI Teacher: không còn viết dòng nguồn "Theo ghi chú từ…", chữ phụ đề không còn kí hiệu thô, và không cắt câu giữa chừng.
- Thẻ Khoa học của bài Chuyển động thẳng đều ghi nhầm "gia tốc không đổi"; nay ghi đúng là vận tốc không đổi.
- Khi AI đọc một đề va chạm có câu "bỏ qua ma sát", nó không còn tự đặt độ lệch tâm bằng 0; độ lệch tâm chỉ lấy từ đề hoặc do em nhập.
- Kiểm chéo của bốn bài Mặt phẳng nghiêng, Định luật Newton, Lò xo và Con lắc lò xo không còn báo lệch nhầm; công thức của các bài vốn đúng.
- Khi AI giải thích lời giải mà chép nguyên công thức của một bước, lời giải thích không còn bị ẩn nhầm.
- Công thức giữ dấu phẩy thập phân liền số: 9,81 không còn hiện thành "9, 81", trong chat, Thẻ Khoa học và trên bảng.
- Gemma 4 E2B chạy trên máy không còn hiện cả lời nhắc trước câu trả lời.
- Hoá học: dòng "Công thức phân tử" của HCN không còn ghi CHN; phương trình gõ với mũi tên ⇌ giữ đúng mũi tên hai chiều; câu nguồn của dữ liệu nguyên tố ghi đúng phiên bản.
- Ảnh nhỏ trên thẻ bài đúng màu sau khi đổi giao diện sáng/tối.
- Nút Thoát trình chiếu không còn che các nút điều khiển của bài.
- Nguyên phân và giảm phân: tên kì không còn gãy dòng, nhãn trên thanh thời gian không còn đè nhau, nhãn cột trái ngắn lại.
- Science Studio: bước Báo cáo không còn tràn ngang màn hình.
- Bấm Ctrl+K hoặc mở “Nguồn & Giả định” khi một bài 3D đang chạy liên tục nay luôn mở được; nếu tải không được, app báo và lần sau thử lại.
- Sau khi bấm Tạm dừng, thời gian đứng đúng chỗ đã bấm.
- Khi em đã trả lời “chưa đủ 18 tuổi”, không còn lối nào mở trang AI Teacher (Ctrl+K hay nút “Hỏi thầy” trong 3D Nguyên phân, Giảm phân), đúng như thẻ AI Teacher bị khoá ở trang đầu.

### Security

- Cập nhật các thư viện có lỗ hổng đã biết và các phụ thuộc khác.

### Changed

- Giao diện cũ (thanh trên, thanh trạng thái, bảng dưới, bong bóng chat) đã bỏ; cài đặt, tiến độ và lựa chọn 3D/2D đã lưu vẫn được giữ.
- "Phòng thí nghiệm" nay tên là "Virtual Lab" ở cả tiếng Việt và tiếng Anh.
- Nút sáng/tối ở thanh trên nay là một nút mặt trăng / mặt trời; "Theo máy" nằm ở Cài đặt → Giao diện.
- Máy cài SimLab 0.7.1 từ trang GitHub cần tải bộ cài mới để lên 0.8.1; bản này không cập nhật được trong app. Bản trên Microsoft Store được Store tự cập nhật.

### Known Issues

- Bài Phiêu bạt di truyền ở dạng 3D: ba đường chỉ tên bên trái vẫn cắt qua hình một hòn đảo khi có nhiều đảo.
- Vị trí các bài trong từng lớp (Lớp 10 · 11 · 12) lấy từ mục lục sách Kết nối tri thức và đang chờ giáo viên duyệt.
- Câu chữ và dữ liệu có nguồn của các bài mới đang chờ giáo viên duyệt; số liệu trên màn hình vẫn do mô hình của bài tính.
- Bài Định luật II Kepler dùng đơn vị tương đối (bán trục lớn bằng 1), chưa có số liệu hành tinh thật; bài Tinh thể chưa ghi độ dài cạnh ô mạng.
- Bài Chuẩn độ chỉ có acid mạnh với base mạnh; acid yếu và dung dịch đệm chưa có.
- SimLab 3D trong app không có mức đồ hoạ Ultra, chơi nhiều người, trò chuyện bằng giọng và khuôn mặt từ ảnh.

## 0.8.0 - Đã gộp, chưa phát hành

_PR phiên bản (#92) gộp vào main ngày 28/10/2026; không phát hành riêng. Toàn bộ nội dung gộp vào 0.8.1 (issue #194, kế hoạch người dùng đã duyệt). Bộ cài 0.8.0 chỉ dùng cho máy demo 07/11/2026. notesReady giữ false để hộp "Có gì mới" không hiện hai lần cùng một nội dung._

_Ghi chú này là bản nháp, chưa được duyệt để công bố._

Bản 0.8.0 bám theo sách Kết nối tri thức: thêm bài Chuyển động tròn đều, Sóng dừng trên dây và Điện trường của điện tích điểm (Vật lí), bài Tế bào nhân sơ và nhân thực (Sinh học), thanh chọn Lớp 10 · 11 · 12 trong thư viện, và đổi tên Phòng thí nghiệm thành Virtual Lab.

### Added

- Vật lí: bài Chuyển động tròn đều (Vật lí 10, Bài 31–32). Em chọn đề cho biết tốc độ, tốc độ góc, chu kì hay tần số; app tính các đại lượng còn lại, gia tốc hướng tâm và lực hướng tâm.
- Vật lí: bài Sóng dừng trên dây (Vật lí 11, Bài 13). Xem bụng, nút và số bó sóng; khi chưa có sóng dừng, nút "Dùng fₙ" đặt đúng tần số cộng hưởng gần nhất.
- Vật lí: bài Điện trường của điện tích điểm (Vật lí 11, Bài 16–18). Đặt một đến ba điện tích hoặc hai bản tụ phẳng, xem đường sức, điểm có điện trường bằng 0 và lực lên điện tích thử.
- Sinh học: bài Tế bào nhân sơ và tế bào nhân thực (Sinh học 10, Bài 7–8), hình 2D. Chọn từng bộ phận trong danh sách bên cạnh hình để xem tên và chức năng.
- Thư viện, trang chủ và bước làm quen có thanh Lớp 10 · 11 · 12 · Tất cả, xếp chủ đề theo mục lục sách Kết nối tri thức. Cách xếp này đang chờ giáo viên duyệt.
- Science Studio có hướng dẫn "Cách học" ngay trong app.

### Improved

- Đồ thị các bài Vật lí đọc được trên màn hình 1366×768: vùng vẽ cao hơn, chú giải nằm ở cột bên phải.
- Dấu "Đã học" hiện cho mọi chủ đề em đã mở, kèm số bước còn lại.
- Bảng "Tôi hiểu đề như sau" báo khi đề cho một đại lượng mà cách bố trí đang chọn không dùng tới.
- Khi AI đọc đề: số viết dạng 4.10⁻⁸ được đọc đúng, số bịa rất nhỏ bị chặn chắc hơn, và bảng báo khi dấu của điện tích có thể không khớp với đề.
- Rà soát toàn bộ giao diện: chữ tiếng Việt thống nhất, lựa chọn "API" nay gọi là "AI trực tuyến", nút đủ lớn để bấm, nhãn trên hình 3D Sinh học không che nhau.
- Hình Vật lí: nhãn có chỉ số dưới thật, tên mũi tên đặt sau đầu mũi tên, hai đường có thể trùng nhau được vẽ nét đứt; số trên trục không còn bị thanh công cụ che.
- Ô nhập số hiểu cả "9,81" lẫn "9.81"; khi số vượt giới hạn, dưới ô ghi rõ mô phỏng đang chạy với giá trị nào.
- Đồ thị đủ điểm khi chạy chậm hoặc bấm "Bước" từng bước; bảng Số liệu và tệp CSV vẫn là giá trị do mô hình tính, không nội suy.

### Fixed

- Bảng của AI Teacher: không còn viết dòng nguồn "Theo ghi chú từ…", chữ phụ đề không còn kí hiệu thô, và không cắt câu giữa chừng.
- Thẻ Khoa học của bài Chuyển động thẳng đều ghi nhầm "gia tốc không đổi"; nay ghi đúng là vận tốc không đổi.
- Khi AI đọc một đề va chạm có câu "bỏ qua ma sát", nó không còn tự đặt độ lệch tâm bằng 0; độ lệch tâm chỉ lấy từ đề hoặc do em nhập.

### Security

- Cập nhật các thư viện có lỗ hổng đã biết và các phụ thuộc khác.

### Changed

- "Phòng thí nghiệm" nay tên là "Virtual Lab" ở cả tiếng Việt và tiếng Anh.
- Máy cài SimLab 0.7.1 từ trang GitHub cần tải bộ cài mới để lên 0.8.0; bản này không cập nhật được trong app. Bản trên Microsoft Store được Store tự cập nhật.

### Known Issues

- Bài Phiêu bạt di truyền ở dạng 3D: ba đường chỉ tên bên trái vẫn cắt qua hình một hòn đảo khi có nhiều đảo.
- Vị trí các bài trong từng lớp (Lớp 10 · 11 · 12) lấy từ mục lục sách Kết nối tri thức và đang chờ giáo viên duyệt.
- Khi AI giải thích lời giải mà chép nguyên công thức của một bước, lời giải thích có thể bị ẩn nhầm kèm lời báo có số chưa kiểm chứng. Số liệu do SimLab tính vẫn hiện đầy đủ; bản sau sẽ sửa.

## [0.7.1] - 2026-10-22

_Phát hành 22/10/2026 từ main @ 49c4d6a (lượt Release 39769849056). Phần web và phần lõi cùng số 0.7.1, nên ứng dụng 0.7.0 được báo cài bộ cài mới thay vì cập nhật trong app. Không bắt buộc cập nhật (minRequired để trống)._

Science Studio chuyển vào trong Phòng thí nghiệm (một lối vào cho mỗi chủ đề). Cả 11 bài Sinh học 3D đẹp và rõ hơn: bảy bài được vẽ lại, bốn bài quần thể có khung cảnh 3D riêng; không số liệu nào của mô hình bị đổi.

### Added

- Nút Science Studio ở đầu thư viện chủ đề và trong Tìm nhanh (Ctrl+K).
- Chủ đề có bài hướng dẫn (Rơi tự do, Thư viện phản ứng đã kiểm chứng, Nguyên phân) có nút Học theo bài ở bảng bên phải.
- Bốn bài quần thể có khung cảnh 3D ngoài trời riêng: Hardy–Weinberg (con vật mang màu kiểu gen, hũ vốn gen, đi qua từng thế hệ), Phiêu bạt di truyền (mỗi lần chạy là một hòn đảo, có cờ khi chỉ còn một alen), Tăng trưởng logistic (đàn trong hàng rào, cột đo có vạch K, thanh thời gian vẽ đường N(t)), Con mồi – vật ăn thịt (hai loài trên đồng cỏ, hai ống đo và bảng quỹ đạo pha). Bấm vào con vật hay cột đo để xem thẻ giải thích; ba bài sau còn đưa hình tới gần chỗ đã bấm.

### Improved

- Mọi bài Sinh học 3D có sân khấu mới: nền dải màu, ánh sáng kiểu phòng chụp, vật liệu riêng cho màng, nhiễm sắc thể, ADN, protein, thủy tinh và chất lỏng. Ở chất lượng Cao trên máy có card đồ họa rời còn có bóng đổ thật, bóng ở chỗ khuất và ánh sáng nổi.
- Nguyên phân và Giảm phân 3D: nhiễm sắc thể to và có khối hơn, thoi phân bào trong mờ, màng tế bào và màng nhân có viền rõ trên nền sáng; nhãn không bao giờ đè lên nhiễm sắc thể.
- ADN → mARN → Protein và Đột biến điểm 3D: chuỗi xoắn có mạch khung liền và cặp bazơ bo tròn, ARN pôlimeraza và ribôxôm trong suốt, tARN hình chữ L; khi Theo dõi dịch mã, máy quay tới gần ribôxôm.
- Di truyền Mendel 3D thành bàn thí nghiệm: khay Punnett có ô, ống đong cho tỉ lệ kiểu hình, đủ 16 kiểu gen ở góc nhìn Bảng Punnett, mỗi số đếm của lần tạo ngẫu nhiên có ghi tên nhóm. Động học enzyme 3D đặt trong bể kính.
- Khuếch tán & thẩm thấu 3D: bể kính hai ngăn có màng và lỗ thật, ống chữ U có mặt khum, thước có vạch khắc; bể và màng dễ thấy trên nền sáng.

### Fixed

- Thẩm thấu 3D: đáy mặt khum nay đúng bằng mực chất lỏng của mô hình, nên đọc ở đáy mặt khum ra đúng số.
- Động học enzyme 3D: hạt sản phẩm mới chỉ đi ra từ phức hợp enzyme–cơ chất (ES), không bao giờ từ phức hợp có chất ức chế (ESI).
- Đột biến điểm 3D: dấu “chuỗi kết thúc sớm” chỉ hiện khi bộ ba kết thúc thật sự đến sớm, không hiện khi chỉ mất trọn một bộ ba.
- Dịch mã 3D: màu bazơ của mARN và tARN không còn nhạt đi.
- Ở chất lượng Cao trên máy có card đồ họa rời, nền, màng tế bào và bóng dưới tế bào có đúng màu như ở các mức khác.
- Science Studio: tab môn Vật lý nay ghi “Vật lý” như tên môn ở mọi chỗ khác trong app (trước đây ghi “Vật lí”).

### Security

- Phần lõi của ứng dụng dùng bản mới của thư viện kiểm tra chứng chỉ khi kết nối Internet.

### Performance

- Các hiệu ứng ánh sáng nặng chỉ bật ở chất lượng Cao trên máy có card đồ họa rời; máy dùng đồ họa tích hợp không bị nâng mức và không có các hiệu ứng này, mức Thấp vẫn dùng hình 2D.

### Changed

- Trang mở đầu chỉ còn Phòng thí nghiệm và AI Teacher; Science Studio mở từ trong Phòng thí nghiệm, cạnh thư viện chủ đề.
- Ở chủ đề Rơi tự do, Dự đoán trước dẫn sang bài Science Studio thay vì có một phần dự đoán thứ hai.

### Known Issues

- Bản này đổi phần lõi, nên máy đã cài 0.7.0 cần cài bộ cài mới (không cập nhật được trong app).
- Khi quần thể đông hơn số hình vẽ được, mỗi hình ứng với nhiều cá thể và số hình được làm tròn; góc hình ghi rõ “1 hình = … cá thể”. Con vật, cây cỏ và chuyển động chỉ là minh họa.
- Lời giải thích mới đi kèm các hình 3D đang chờ giáo viên duyệt; số liệu vẫn do mô hình của bài tính.

## [0.7.0] - 2026-10-20

_Phát hành 20/10/2026 từ main @ 433c3a9 (lượt Release 39444423723). Phần web và phần lõi cùng số 0.7.0, nên ứng dụng 0.6.x được báo cài bộ cài mới thay vì cập nhật trong app. Không bắt buộc cập nhật (minRequired để trống)._

Bản cập nhật cho Sinh học 3D và sửa lỗi. Giảm phân, ADN → mARN → Protein, Đột biến điểm, Di truyền Mendel, Động học enzyme và Khuếch tán & thẩm thấu có hình 3D riêng; Nguyên phân 3D rõ và đẹp hơn. Mọi con số trong hình 3D do mô hình của bài tính. Ngoài ra sửa nhiều lỗi ở mô phỏng Vật lí, Hóa học, Sinh học, AI Teacher, bảng dạy, giọng đọc và phần cập nhật trong app.

### Added

- Giảm phân 3D: 12 bước từ G1 tới phân chia tế bào chất II ở tế bào động vật, có trao đổi chéo và điểm bắt chéo. Số NST, crômatit, ADN do mô hình đếm; hình 3D và hình 2D dùng cùng một lần sắp xếp ngẫu nhiên.
- ADN → mARN → Protein 3D: chuỗi xoắn kép mở ra, mARN được tổng hợp rồi ribôxôm dịch từng bộ ba. Chữ cái, bộ ba và axit amin lấy từ trình tự em nhập và bảng mã di truyền.
- Đột biến điểm 3D: ADN bình thường và ADN đột biến đặt cạnh nhau, kèm mARN và chuỗi axit amin trước và sau đột biến; chỗ nuclêôtit thay đổi và các axit amin khác nhau được tô nổi.
- Di truyền Mendel 3D: bố mẹ, giao tử, bảng Punnett và cột con lai cao theo xác suất; phần con lai ngẫu nhiên dùng cùng lần tạo ngẫu nhiên với bảng 2D.
- Động học enzyme 3D: tỉ lệ enzyme đang gắn cơ chất theo v/Vmax của công thức trong bài (làm tròn); có các dạng enzyme gắn chất ức chế và thang “1 hạt = … mM”.
- Khuếch tán & thẩm thấu 3D: số hạt mỗi ngăn theo định luật Fick ở mọi thời điểm, hạt đi qua lỗ màng; ống chữ U có thước cm và mực nước lấy từ đồ thị của bài.
- Hardy–Weinberg, Phiêu bạt di truyền, Tăng trưởng logistic và Con mồi – vật ăn thịt có hình 3D đơn giản: mỗi hình là một cá thể hoặc một nhóm cá thể (có ghi chú), số lượng lấy từ mô hình.

### Improved

- Nguyên phân 3D: mỗi crômatit co xoắn dần ngay tại chỗ, ánh sáng mới, tên bộ phận hiện trên hình, máy ảnh chuyển cảnh mượt; ở chất lượng Cao có màng nhân kép vỡ thành túi nhỏ, trung tử 9 bộ ba vi ống và túi tạo tấm tế bào.
- Mỗi bài Sinh học có nút 3D / 2D và nhớ lựa chọn; khi chất lượng hiển thị là Thấp, máy không có WebGL hoặc card đồ họa gặp lỗi, bài tự dùng hình 2D và nói lý do.
- Đồ thị ghi đơn vị ở tên trục và có đủ vạch chia; công thức dài trong Thẻ Khoa học tự thu nhỏ cho vừa khung thay vì phải cuộn ngang.
- Nút “Hỏi thầy” không còn che khung mô phỏng; nút bấm trên màn hình cảm ứng đủ lớn (≥ 40 px); chữ mờ dễ đọc hơn ở cả giao diện sáng và tối.
- Chế độ Cơ bản của các bài Sinh học giữ các thông số phụ sau nút “Thêm thông số”.

### Fixed

- Vật lí: đổi g khi đang chạy nay chạy lại đúng ở con lắc, lò xo, mặt phẳng nghiêng, ròng rọc và đường ray (trước đây vẫn chạy theo g cũ). Sửa thêm: thời điểm gặp nhau ở chuyển động thẳng, báo lỗi khi dây con lắc sẽ bị chùng hoặc ném từ mặt đất mà không có vận tốc hướng lên, chu kì lò xo có tắt dần, máy Atwood cân bằng và kết luận của bài hạt qua hai đỉnh dốc.
- Sinh học: ống thẩm thấu báo đúng khi nhánh nước cạn, con mồi – vật ăn thịt giữ chính xác khi quần thể rất nhỏ, điểm uốn của đường logistic, tên đột biến quanh bộ ba mở đầu và chuỗi protein khi đột biến tạo bộ ba mở đầu mới.
- Hóa học: động học cân bằng tính chính xác và hình động không còn đứng hình; phương trình viết khác với phản ứng trong thư viện không còn bị gắn nhãn đã kiểm chứng; hệ số thập phân bị báo lỗi; nguyên tử trung tâm VSEPR và cấu trúc SMILES hiển thị đúng chất đang tìm.
- AI: “Giải thích” chấp nhận các số do SimLab tính; cụm từ phủ định (“không có ma sát”…) không bị đọc thành một giá trị; nút dừng dừng được câu trả lời của Gemma trong app.
- AI Teacher, bảng dạy và giọng đọc: xóa trò chuyện thì dừng câu trả lời; tra thư viện và Wikipedia dùng đúng lời em hỏi; bảng giữ đúng phép chia, lũy thừa và số thập phân; giọng đọc đọc đúng 2gh, khoảng giá trị, 0,125, đơn vị m³/s² và 5′→3′; công thức tải lỗi không làm bảng treo.
- Các từ sinh học như “túi tự sát” (lizôxôm), “tế bào tự sát”, từ tiếng Anh “sex chromosomes” và các dãy số liệu không còn bị chặn nhầm.
- Cập nhật trong app: bản đang mở không còn bị xóa trước khi khởi động lại (trước đây các chủ đề chưa mở có thể không tải được); tải gói cập nhật lớn không còn bị ngắt vì quá giờ.
- Card đồ họa có mã nhận dạng dài (ví dụ máy Windows chạy chip ARM) nay chọn được trong Cài đặt.
- Mở tệp .stemsim từ bất kỳ màn hình nào cũng hiện đúng chủ đề; phím tắt của phòng thí nghiệm chỉ hoạt động khi đang ở phòng thí nghiệm; chú thích nổi hiện trên hộp thoại; xuất CSV chỉ có ở chế độ Nâng cao; g chuẩn hiện là 9,80665; “Hướng dẫn nhanh” từ menu mở đúng phòng thí nghiệm.
- Science Studio: dự đoán và kết luận theo đúng ngôn ngữ đang chọn; bài Vật lí ở lại bước thí nghiệm sau khi chạy như hai môn kia.

### Security

- Chụp ảnh đề bài nay cũng theo cổng an toàn và bộ lọc nội dung; khi em chọn Gemma, ảnh không bao giờ được gửi lên mạng.
- Hộp cập nhật bắt buộc và câu hỏi về tuổi hiện lại nếu bị đóng bằng phím Esc.
- Câu hỏi bị chặn ở lại ô nhập để em sửa, không còn bị lưu hay gửi đi sau đó.

### Performance

- Hình 3D chỉ vẽ lại khi có thay đổi, chia mức chi tiết theo chất lượng hiển thị và giải phóng bộ nhớ khi rời bài; khi máy chậm, chuyển động bớt mượt nhưng số liệu vẫn giữ nguyên độ chính xác.

### Changed

- Các bài Sinh học mở bằng hình 3D; bấm 2D để quay lại hình cũ.

### Known Issues

- Bốn bài về quần thể (Hardy–Weinberg, Phiêu bạt di truyền, Tăng trưởng logistic, Con mồi – vật ăn thịt) mới có hình 3D đơn giản; hình 3D riêng, chi tiết như các bài khác sẽ có trong một bản cập nhật sau.
- Lời văn và cách vẽ của các hình 3D mới đang chờ giáo viên duyệt. Hình dạng, kích thước, vị trí và chuyển động trong hình 3D chỉ là minh họa; chỉ số lượng và tỉ lệ lấy từ mô hình.
- Giảm phân 3D chỉ vẽ tế bào động vật và bốn tế bào con bằng nhau (phân chia không đều ở con cái chỉ được ghi chú); chưa có giảm phân ở thực vật.
- Các vấn đề đã biết của bản 0.6.0 về Gemma và AI qua API vẫn còn (xem ghi chú 0.6.0).
- Bản Microsoft Store cần nộp gói mới và chờ Microsoft duyệt, nên người dùng Store nhận bản này muộn hơn người dùng bản tải từ GitHub.

## [0.6.0] - 2026-10-19

_Phát hành 19/10/2026 từ main @ feab5a8 (lượt Release 39246720932). Phần web và phần lõi cùng số 0.6.0, nên ứng dụng 0.5.x được báo cài bộ cài mới thay vì cập nhật trong app. Không bắt buộc cập nhật (minRequired để trống)._

Bản lớn: Science Studio mới với bài học có hướng dẫn cho Hóa học, Sinh học, Vật lí và trang Soạn bài. AI Teacher giảng trên cả bảng, có “Khoanh để hỏi”, dùng được chương trình AI em tự cài trên máy (Ollama, LM Studio, llama.cpp), dùng kết quả do SimLab tính và nói rõ điều gì chưa kiểm chứng. Ngoài ra có mô phỏng Nguyên phân 3D, Gemma có thêm lớp bảo vệ trên card đồ họa tích hợp và nhiều sửa lỗi bảo mật.

### Added

- Science Studio (trang mở đầu → thẻ “Science Studio”): bài học có hướng dẫn theo các bước Dự đoán → Thí nghiệm → Quan sát → Giải thích → Kết luận → Báo cáo. Vật lí: rơi tự do, thả từ độ cao gấp đôi và so sánh hai lần chạy A và B. Hóa học: bàn thí nghiệm ảo nhận biết ion Cl⁻ bằng dung dịch AgNO₃. Sinh học: Nguyên phân 3D, tìm kì mà NST kép xếp hàng ở mặt phẳng xích đạo và tìm bộ phận tế bào theo chức năng. Mọi số đo do mô phỏng tính; hiện tượng và phương trình hóa học chép từ thư viện phản ứng của SimLab.
- Soạn bài trong Science Studio: tạo, sửa, nhân bản, xóa và xem trước bài học cho ba môn; nhập và xuất tệp bài học. Chỉ chọn được những gì mô phỏng chạy được; bài soạn lưu trên máy này và luôn ghi “chưa được kiểm duyệt”.
- Báo cáo bài học trong Science Studio: xem trước, sao chép hoặc lưu thành tệp, với số đo của mô phỏng tách riêng khỏi phần em viết; bài đang làm được giữ lại khi mở lại app. Nút “Hỏi thầy” mở AI Teacher với câu hỏi viết sẵn; thầy chỉ thấy số đo và ghi chú của bài khi em bật “Lấy thông tin từ màn hình”.
- Mô phỏng Nguyên phân 3D cho tế bào động vật và thực vật: 7 bước, phát/tạm dừng/từng bước, xoay, chọn một bộ phận để đọc chức năng, có Thẻ Khoa học riêng.
- Thẻ 'Kết quả do SimLab tính' khi câu hỏi có phương trình hóa học: bộ cân bằng của SimLab giải phương trình, AI chỉ giải thích.
- Nút 'Gợi ý từng bước', và nút 'Xem mô phỏng' dưới câu trả lời khi câu hỏi nêu đúng tên một chủ đề có mô phỏng.
- Nút 'Dừng' để dừng câu trả lời đang viết, với Gemma lẫn AI trực tuyến.
- SimLab nhắc khi đề bài có thể còn thiếu số liệu, và liệt kê các con số AI tự đưa ra mà chưa ai cho (chưa kiểm chứng).
- Cảnh báo khi bật giọng đọc mà máy không có giọng tiếng Việt.
- Hộp 'SimLab đã được cập nhật' cho biết điểm mới sau khi cập nhật, và trang 'Lịch sử phiên bản' trong Cài đặt.
- “Khoanh để hỏi” trên bảng: khoanh, gạch chân hoặc chạm vào chỗ muốn hỏi rồi bấm “Hỏi thầy chỗ này”. App đọc đúng chữ, công thức và nhãn hình đang có trên bảng; câu trả lời hiện trong khung chat và bài giảng chờ đến khi bấm “Quay lại bài giảng”. Chỗ không có chữ chỉ được gửi dạng ảnh cho AI đọc ảnh chạy trên máy, không lên mạng.
- Cài đặt → “AI trên máy khác”: tìm, kiểm tra và chọn chương trình AI em tự cài trên máy (Ollama, LM Studio, llama.cpp hoặc máy chủ kiểu OpenAI) cho AI Teacher, “Phân tích đề” và “AI diễn giải”. Chỉ dùng địa chỉ trên chính máy; khi chương trình lỗi, app nói rõ và không tự gửi câu hỏi lên mạng; mô hình cloud của Ollama bị từ chối.
- Phóng to, thu nhỏ bảng (1–2×) và nút “Vừa khung”; chữ đã viết không đổi chỗ.
- Nguyên phân 3D: nút “Hỏi thầy về bộ phận này” mở AI Teacher với câu hỏi viết sẵn về bộ phận đang chọn.
- Trên ứng dụng desktop, câu trả lời của AI trực tuyến (Gemini, Claude, Groq) hiện dần trong khi đang viết.

### Improved

- Với AI trực tuyến, AI Teacher được hướng dẫn giảng theo trình tự: mục tiêu, giải thích đơn giản, ví dụ, các bước có lý do, một lỗi hay gặp. Gemma được dặn trả lời thẳng câu hỏi trước rồi giải thích ngắn, có lý do. Câu trả lời về khái niệm được dặn kết thúc bằng một câu hỏi kiểm tra (trừ Gemma trên card đồ họa tích hợp, để câu trả lời ngắn); Gemma 1B thường chưa làm theo (khoảng 1/5 câu trả lời khi đo).
- Thầy đọc đúng chữ đang viết trên bảng; tạm dừng giữa câu thì đọc lại câu đó; đọc ký hiệu đúng hơn (2n, \[S\], (aq), mũi tên phản ứng).
- Khi giọng đọc gặp lỗi, giọng dự phòng đọc tiếp từ đoạn chưa nghe, không đọc lặp.
- Gemma trả lời đúng ý hơn và bắt đầu nhanh hơn; câu trả lời lẫn chữ nước ngoài ít hơn hẳn (50 % → 7 %) và viết méo thuật ngữ cũng ít hơn (19 % → 4,8 %), nhưng vẫn còn (đo với Gemma 1B trên 42 câu hỏi; câu trả lời dài hơn trước).
- Tìm ghi chú kiến thức hợp với câu hỏi tốt hơn; ghi chú lạc đề không được gửi cho AI.
- Giọng đọc trên máy: âm lượng giữa các đoạn như nhau, tiếng đầu tiên đến sớm hơn, ngắt nghỉ theo câu và mệnh đề, không cắt giữa số và đơn vị; trước ý chính có một quãng nghỉ ngắn.
- Đọc đúng hơn nhiều ký hiệu khoa học: MeV, MPa, đơn vị mét vuông/mét khối, cấu hình electron, mũi tên phản ứng, "tan" trong hòa tan.
- Bảng chỉ trình bày nội dung bài học: phần suy nghĩ nội bộ của AI, câu lặp lại lời nhắc, dòng nguồn và ký hiệu định dạng thừa không được viết lên bảng hay đọc to; lời chào chỉ được nói, không viết.
- Thầy dùng cả bảng: mỗi bảng được chia theo nội dung (một, hai hoặc ba cột), phần không vừa xuống một dải ngang cả bảng, công thức dài viết thành nhiều dòng; không có chữ đè lên nhau khi đổi cỡ cửa sổ hay phóng to.
- Lỗi AI được nói bằng lời dễ hiểu (hết lượt, sai khóa, mất mạng, chương trình trên máy chưa mở…), dòng “gửi tới” nêu đúng nơi câu hỏi sẽ được gửi, và nhà cung cấp dự phòng chỉ trả lời khi nhà cung cấp chính hết lượt hoặc hết tiền.

### Fixed

- Gemma có thể làm treo card đồ họa tích hợp và khiến máy khởi động lại: nay sau một lỗi card, Gemma dừng tới khi mở lại app; card tích hợp dùng lời nhắc ngắn hơn; câu trả lời bị treo được tự dừng.
- Khi bật giọng đọc, bài giảng trên bảng có thể dừng sau câu đầu tiên.
- Giọng đọc chạy trên máy không bao giờ nạp lại vào card đồ họa vừa gặp lỗi; khi card lỗi, giọng chuyển sang CPU.
- Bút của thầy có thể vẫn viết trên bảng cũ khi chuyển sang bảng khác: nay mỗi lượt giảng chỉ viết trên bảng của nó, và quay lại bảng cũ thì phần đã viết vẫn còn.
- “Viết tiếp” không còn ẩn hay đảo các dòng đã viết và không để lại phần dở dang.
- Giữ phím Enter không còn gửi câu hỏi đang gõ trong ô chat.

### Security

- Quy trình phát hành chặt hơn: chỉ phát hành mã đã có trên nhánh chính, bước ký số chạy riêng, mọi công cụ tự động được ghim đúng phiên bản; bật quét bí mật và cảnh báo thư viện có lỗ hổng.
- Liên kết do AI viết không còn bấm được, và cửa sổ app không mở trang web lạ bên trong.
- Tài liệu và ghi chú đưa cho AI được đánh dấu là dữ liệu tham khảo, không phải lệnh.
- Giới hạn lượt AI mỗi ngày chắc chắn hơn (mặc định 100 lượt).
- Mô hình Gemma và giọng đọc trên máy luôn tải đúng một phiên bản đã ghim.

### Performance

- Không tra Wikipedia khi Gemma đã có ghi chú phù hợp trong thư viện.

### Changed

- Phiên bản 0.6.0 thay đổi cả phần lõi: máy đang dùng 0.5.x cần tải bộ cài mới một lần.

### Known Issues

- Gemma 1B vẫn hay sai kiến thức và có lúc khen câu trả lời sai của học sinh; hãy kiểm tra lại bằng mô phỏng hoặc sách.
- Chưa đánh giá cách giảng với Gemini, Claude hoặc Groq thật (chưa có khóa để thử).
- Mô tả các kì của Nguyên phân 3D đang chờ giáo viên duyệt.
- Bản Microsoft Store cần nộp gói mới và chờ Microsoft duyệt, nên người dùng Store nhận bản này muộn hơn người dùng bản tải từ GitHub.
- Các lớp bảo vệ mới cho Gemma trên card đồ họa tích hợp chưa được thử lại trên một card tích hợp thật.
- Trên máy không có card đồ họa rời, giọng đọc trên máy chạy bằng CPU và chậm hơn lời nói nên có quãng chờ giữa các đoạn; ở bản này quãng chờ còn dài hơn trước (trung vị 7,3 s → 8,4 s mỗi câu, đo trên 19 câu).
- Giọng MMS không có ngữ điệu, cảm xúc thật; chưa có người nghe chấm độ tự nhiên.
- “Khoanh để hỏi”, AI trên máy khác, câu trả lời hiện dần và nút “Hỏi thầy” của Science Studio mới chỉ được thử với dịch vụ giả lập: chưa thử với khóa API thật hay Ollama, LM Studio, llama.cpp thật; ảnh vùng khoanh chưa được thử trên ứng dụng desktop.
- SimLab không chọn được card đồ họa cho chương trình AI trên máy khác; chọn trong chính chương trình đó.
- Nội dung bài học của Science Studio (mục tiêu, câu hỏi, gợi ý, kết luận tham khảo), thư viện phản ứng hóa học và mô tả kì, bộ phận tế bào của Nguyên phân 3D đang chờ giáo viên duyệt; Studio ghi “chưa được kiểm duyệt” cạnh những phần này.
- Science Studio mới có một bài cho mỗi môn, và Soạn bài chỉ tạo được bài trên các mô phỏng đó: rơi tự do (Vật lí), các phản ứng tạo kết tủa có trong thư viện (Hóa học), Nguyên phân 3D (Sinh học).

## [0.5.2] - 2026-10-13

_Chỉ nâng phần web (package.json 0.5.2); phần lõi giữ 0.5.1, nên bộ cài kèm Release mang số 0.5.1. Đây cũng là lần đầu các thay đổi của 0.5.1 đến tay người dùng._

Giao diện đẹp và dễ dùng hơn: tìm nhanh bằng Ctrl+K, Gemma trả lời hiện dần từng chữ, ghim quỹ đạo để so sánh. Đây là bản cập nhật phần giao diện; bộ cài đi kèm mang số 0.5.1.

### Added

- Tìm nhanh bằng Ctrl+K: chủ đề, trang, mục Cài đặt và thao tác; gõ không dấu vẫn tìm được.
- Câu trả lời của Gemma hiện dần từng chữ.
- Ghim quỹ đạo để so sánh trước và sau khi đổi thông số (bản sao của vết đã ghi, không tính lại).
- Bản đồ nhỏ của bảng trắng.
- Thanh tải cho biết thời gian còn lại ('còn khoảng … phút').
- Hiệu ứng nhẹ khi đoán đúng hoặc đạt thử thách (tắt khi bật giảm chuyển động).

### Improved

- Ô chọn và thẻ có viên chọn trượt; nút Chạy/Dừng và Sáng/Tối đổi hình mượt; khung chờ dạng xương thay vòng xoay.
- Tìm chủ đề không thấy thì gợi ý môn khác có kết quả, kèm nút 'Xóa tìm kiếm'.
- Thanh công cụ, bảng số nổi và đồng hồ có nền kính mờ.

### Fixed

- Bảng thông tin phân tử không còn tràn khỏi cột Thuộc tính (sửa từ 0.5.1).
- Nút AI Teacher không còn che cột cuối của bảng; nay nằm ở góc vùng mô phỏng (sửa từ 0.5.1).
- Khung chat không còn mở cao hết màn hình (sửa từ 0.5.1).

### Security

- Mỗi đoạn trả lời hiện dần của Gemma đều qua bộ lọc an toàn; có đoạn không an toàn thì cả câu trả lời bị thu lại.

### Performance

- Tìm nhanh chỉ được tải khi dùng lần đầu (gói 6 kB), nên app mở vẫn nhẹ.

### Known Issues

- Bộ cài kèm bản này mang số 0.5.1 vì phần lõi không đổi; phần giao diện là 0.5.2.
- Máy đang dùng 0.5.0 cần tải bộ cài mới một lần.

## 0.5.1 - Đã gộp, chưa phát hành

_Không có tag v0.5.1 và không có GitHub Release riêng; bộ cài lõi 0.5.1 được phát hành lần đầu kèm Release v0.5.2. Gói Microsoft Store 0.5.1.0 đã gửi duyệt ngày 13/10/2026 và được chọn giữ lại; chưa có tài liệu nào cho thấy app đã lên Store._

_Ghi chú này là bản nháp, chưa được duyệt để công bố._

Chuẩn bị đưa SimLab lên Microsoft Store và sửa vài lỗi bố cục. Bản này không có bản phát hành riêng; các sửa lỗi đến với người dùng qua bản 0.5.2.

### Added

- Gói cài cho Microsoft Store; bản cài từ Store chỉ cập nhật qua Store (nút 'Mở Microsoft Store').
- Trang chính sách quyền riêng tư trên GitHub Pages.

### Fixed

- Bảng thông tin phân tử không còn tràn khỏi cột Thuộc tính.
- Nút AI Teacher không còn che cột cuối của bảng; nay nằm ở góc vùng mô phỏng.
- Khung chat không còn mở cao hết màn hình.

### Known Issues

- Gói Store 0.5.1.0 đang chờ duyệt và được giữ lại; lúc ghi, app chưa có trên Microsoft Store.
- Gói Store này dùng giao diện cũ, chưa có phần làm đẹp của 0.5.2.
- Chưa kiểm chứng: cài thử gói Store và bộ kiểm tra của Windows (WACK).

## [0.5.0] - 2026-10-13

App đổi tên thành SimLab, 'Thầy AI' thành AI Teacher. AI Teacher giảng trên bảng trắng và đọc bằng giọng tiếng Việt; chọn được card đồ họa cho Gemma; trí nhớ hội thoại dài hơn.

### Added

- AI Teacher giảng trên bảng trắng: chữ viết tay tiếng Việt, công thức, khoanh/gạch chân/đóng khung, đồ thị và sơ đồ lực do chương trình vẽ, bút cho học sinh.
- Giọng đọc tiếng Việt với 3 nguồn: giọng Windows, Gemini TTS (trực tuyến) và giọng MMS chạy ngay trên máy.
- Chọn card đồ họa chạy Gemma trên Windows: gợi ý card rời, nút 'Mở lại ngay'.
- Trí nhớ hội thoại dài hơn, có tóm tắt phần cũ; Cài đặt 'Trí nhớ hội thoại: Vừa/Dài'.
- Nút 'Viết tiếp' khi câu trả lời dài bị dừng giữa chừng; thầy viết tiếp ngay trên cùng bảng.

### Improved

- AI Teacher được viết câu trả lời dài hơn trước.
- Cài đặt chia thành 11 trang nhỏ.
- Ô chọn đẹp hơn; trang AI Teacher và Phòng thí nghiệm gọn hơn; không để một chữ đứng một mình trên một dòng.

### Fixed

- Gemma luôn chạy trên card tích hợp dù máy có card rời.
- Nút nhanh chỉ gửi đúng hai chữ 'Chậm hơn' nên AI hiểu sai; nay gửi câu hướng dẫn đầy đủ.
- Ghi chú kiến thức có sẵn được đánh dấu là đang chờ giáo viên duyệt.

### Performance

- Bộ cài và gói cập nhật nhỏ hơn: bộ cài 21,6 MB (0.4.1) → 11,7 MB, gói cập nhật 32,1 MB → 18,2 MB.

### Changed

- Đổi tên app thành SimLab và 'Thầy AI' thành AI Teacher; dữ liệu và khóa đã lưu được giữ nguyên.
- Chỉ còn một bản cài (bỏ bản thử nghiệm THPT): một bộ cài, một kênh cập nhật; bỏ năm sinh, mã PIN người giám sát và phiếu đồng ý của phụ huynh.
- Các khung không còn ẩn/hiện bằng nút hay phím tắt Ctrl+B/I/J; vẫn kéo để đổi kích thước được.
- Phần lõi thay đổi: cần tải bộ cài mới một lần.

### Known Issues

- Máy đã cài bản thử nghiệm THPT (0.4.1 trở về trước) không nhận cập nhật nữa.
- Chưa kiểm chứng lúc phát hành: Gemma trên card rời sau khi gộp, giọng Gemini TTS với khóa thật, giọng 'Microsoft An' trong app, bộ cài Windows.

## 0.4.3 - Chưa xác minh

_Nhãn nội bộ, chưa bao giờ là số phiên bản trong package.json (commit cbb176a nâng thẳng 0.4.1 → 0.5.0). Không có tag, Release hay ZIP. Nội dung, trừ bảng giảng LessonBoard đã bị thay, đến với người dùng trong 0.5.0._

_Ghi chú này là bản nháp, chưa được duyệt để công bố._

Bước phát triển nội bộ theo yêu cầu người dùng: trí nhớ hội thoại dài hơn, nút 'Viết tiếp', bỏ ẩn/hiện khung. Không phát hành riêng; nội dung đến người dùng trong 0.5.0.

### Added

- Trí nhớ hội thoại theo độ dài, có tóm tắt phần cũ, và nút 'Viết tiếp' khi câu trả lời chạm giới hạn.
- Bảng giảng các bước hiện dần (sau đó được thay bằng bảng trắng ở 0.5.0).

### Improved

- AI được viết câu trả lời dài hơn.

### Fixed

- Nút nhanh chỉ gửi đúng hai chữ 'Chậm hơn' nên Gemma hiểu sai; nay gửi câu hướng dẫn đầy đủ.

### Changed

- Bỏ ẩn/hiện khung (3 nút trên thanh trên cùng, phím Ctrl+B/I/J, nút X).

### Known Issues

- Chưa kiểm chứng: chất lượng tóm tắt và câu trả lời với Gemma và API thật, bộ cài Windows.

## 0.4.2 - Chưa xác minh

_Nhãn nội bộ, chưa bao giờ là số phiên bản trong package.json. Không có tag, Release hay ZIP. Nội dung đến với người dùng trong 0.5.0._

_Ghi chú này là bản nháp, chưa được duyệt để công bố._

Bước phát triển nội bộ: chọn card đồ họa cho Gemma trên Windows. Không phát hành riêng; nội dung đến người dùng trong 0.5.0.

### Added

- Chọn card đồ họa chạy Gemma trên Windows: danh sách card và bộ nhớ, gợi ý card rời, nút 'Mở lại ngay'.

### Fixed

- Gemma luôn chạy trên card tích hợp dù máy có card rời.

### Known Issues

- Chưa kiểm chứng: tốc độ Gemma thật trên từng card, bộ cài Windows.

## [0.4.1] - 2026-10-12

_Bản phát hành công khai đầu tiên của nhánh AI Teacher (lúc đó gọi là 'Thầy AI'), gồm cả nội dung của bản ZIP 0.4.0. Release được publish từ nhánh fork/thay-ai 6 phút trước khi PR #7 được gộp; mã phát hành (e342263) đúng là mã được gộp._

Ra mắt Thầy AI (nay là AI Teacher): trang trò chuyện riêng, Think kiểm tra chéo bằng một AI thứ hai, Gemma chạy ngay trên máy, thư viện kiến thức STEM và ô 'Dữ liệu của em đi đâu?'.

### Added

- Trang mở đầu với hai lối vào Phòng thí nghiệm và Thầy AI; khung chat nổi trong phòng thí nghiệm và trang Thầy AI riêng.
- Think: một nhà cung cấp AI thứ hai rà soát và viết lại câu trả lời.
- Gemma chạy ngay trên máy bằng card đồ họa: tải về một lần (bản 270M khoảng 345 MB), trả lời không gửi gì ra mạng.
- Thư viện kiến thức STEM (66 ghi chú) và thêm được tài liệu văn bản của riêng em.
- Chụp đề bằng camera; thầy đọc câu trả lời bằng giọng của máy; tin nhắn hiển thị công thức và khung code.
- Ô 'Dữ liệu của em đi đâu?', dòng cho biết câu hỏi sẽ được gửi tới đâu, nhãn AI và nút báo cáo trên mỗi câu trả lời.

### Improved

- Kiểm tra chỗ trống trước khi tải mô hình, nút 'Hủy tải', báo lỗi tải dễ hiểu và bước 'đang nạp vào GPU'.

### Fixed

- Sửa 5 lỗi khiến Gemma không chạy được ở bản ZIP 0.4.0, gồm nút 'Đang tải…' quay mãi và việc mỗi lần mở app phải tải lại mô hình.
- Cài mới không còn bị kẹt chờ Gemma khi đã có khóa AI trực tuyến.
- Think không còn bị từ chối khi dùng Gemini kèm dự phòng Groq.

### Security

- Tra Wikipedia thành tùy chọn, mặc định tắt (bản fork trước đó gửi câu hỏi tới Wikipedia mỗi lần mà không báo).
- Trang ngoài chỉ mở được từ một danh sách cố định.

### Changed

- Phần lõi thay đổi: cần tải bộ cài mới một lần.

### Known Issues

- Gemma 270M hay trả lời lạc đề.
- Chưa kiểm chứng lúc phát hành: Gemma 1B/E2B, chất lượng trả lời sau khi rút gọn lời nhắc, bộ cài Windows.

## 0.4.0 - Chưa xác minh

_Bản fork 'Thầy AI' gửi dưới dạng tệp ZIP. Không commit nào mang số 0.4.0 (package.json đi thẳng 0.3.0 → 0.4.1) và ZIP chưa được mở để kiểm. Nội dung vào git và được phát hành cùng 0.4.1._

_Ghi chú này là bản nháp, chưa được duyệt để công bố._

Bản thử 'Thầy AI' gửi dạng tệp ZIP: trang mở đầu hai lối vào, chat, Think, Gemma chạy trên máy, thư viện kiến thức. Chưa xác minh được nội dung chính xác của ZIP; các tính năng này được phát hành chính thức ở 0.4.1.

### Added

- Trang mở đầu hai lối vào Phòng thí nghiệm / Thầy AI; chat dạng bong bóng và trang Thầy AI riêng.
- Think: rà soát câu trả lời bằng một nhà cung cấp AI thứ hai.
- Gemma chạy ngay trong app bằng card đồ họa (không cần Ollama).
- Thư viện kiến thức STEM (66 ghi chú) và nhập tệp văn bản trên máy.
- Chụp đề bằng camera; giọng đọc của thầy; tin nhắn hiển thị công thức và khung code.

### Fixed

- Cài mới chọn sẵn Gemma làm 'Phân tích đề' và chat bị kẹt dù đã có khóa Gemini.
- Think với Gemini và dự phòng Groq luôn bị từ chối.
- Esc đóng Cài đặt cũng thoát trang Thầy AI và kết thúc hướng dẫn.

### Security

- Tra Wikipedia thành tùy chọn, mặc định tắt.
- Gỡ phần mã Ollama cũ; trang ngoài chỉ mở từ một danh sách cố định.

### Known Issues

- Gemma trên máy chưa chạy được ở bản này; 0.4.1 sửa 5 lỗi khiến Gemma không chạy.

## [0.3.0] - 2026-10-06

Học dễ hơn với trang chủ 'Hôm nay học gì?', chế độ Cơ bản/Nâng cao, Dự đoán trước và Thử thách; thêm Claude bên cạnh Gemini, dự phòng Groq và các lớp an toàn khi dùng AI.

### Added

- Trang chủ 'Hôm nay học gì?' và phần làm quen lần đầu; chế độ Cơ bản/Nâng cao.
- Dự đoán trước (Dự đoán → Quan sát → Giải thích) và thử thách cho cả 13 chủ đề Vật lý; gợi ý từng bước; huy hiệu; nhắc nghỉ mắt sau khoảng 45 phút.
- Màn hình 'Kết nối AI' với nút 'Kiểm tra key'; thêm Claude bên cạnh Gemini.
- Dự phòng miễn phí Groq khi Gemini hoặc Claude hết lượt.
- Bộ cài thử nghiệm 'STEM Sim Lab THPT' cho buổi học có người giám sát (chỉ Claude, khóa do người giám sát nhập bằng PIN), có kênh cập nhật riêng.
- Hộp thoại tự hiện khi có bản mới ('Cập nhật ngay' / 'Để sau'); có thể đặt cập nhật bắt buộc, được ký số.

### Improved

- Tự thử lại khi máy chủ AI bận (tối đa 3 lần), giới hạn lượt AI mỗi ngày, nhớ đề đã xác nhận để không hỏi AI lại.
- Nút cao ít nhất 40 px, chữ bài học 15 px, vừa màn hình 1366×768 không cuộn ngang.

### Fixed

- Bấm 'Thử lại' trong hộp thoại lỗi không còn tự hủy.

### Security

- Lần đầu mở app hỏi xác nhận đủ 18 tuổi và điều khoản; chưa xác nhận thì không lưu khóa và không gọi AI.
- Nhãn 'Nội dung do AI hỗ trợ' và nút báo cáo; chặn đề có thông tin cá nhân; lọc câu trả lời của AI; nhật ký sự cố chỉ ghi loại và thời gian; trang Quyền riêng tư.

### Changed

- Bỏ OpenAI; AI dùng Gemini (mặc định) hoặc Claude.
- Phần lõi thay đổi: cần tải bộ cài mới một lần.

### Known Issues

- 'Dạy học bằng AI' mới ở mức thiết kế, chưa dùng được.
- Mô hình dự phòng Groq chưa được thử với khóa thật.

## [0.2.0] - 2026-10-05

_PROGRESS.md ghi 'Phiên bản 0.2.0' ngày 29/09/2026 (lúc nâng số), nhưng Release v0.2.0 phát hành ngày 05/10/2026 và gồm cả việc chuyển sang Gemini._

Cập nhật ngay trong ứng dụng, không cần cài lại; AI đọc đề chuyển sang Gemini (có gói miễn phí) kèm hướng dẫn lấy khóa API.

### Added

- Cập nhật ngay trong app (menu ☰ → Kiểm tra cập nhật): tải phần giao diện mới, không cần cài lại tệp .exe.
- Hướng dẫn lấy khóa API Gemini ngay trong Cài đặt (người tạo khóa phải từ 18 tuổi).

### Improved

- Lỗi hết lượt, khóa sai hay tên mô hình sai được giải thích bằng lời dễ hiểu.

### Security

- Bản cập nhật trong app được ký số và kiểm tra chữ ký trước khi dùng.

### Changed

- AI mặc định là Gemini (có gói miễn phí); bỏ LM Studio.

## 0.1.0 - Bản phát triển, không phát hành

_Phiên bản khởi tạo. GitHub Actions dựng bộ cài 2 lần ngày 29/09/2026 nhưng chỉ thành artifact: không có tag v0.1.0 và không có GitHub Release._

_Ghi chú này là bản nháp, chưa được duyệt để công bố._

Bản đầu tiên của STEM Sim Lab (tên cũ của SimLab): mô phỏng Vật lý, Hóa học và Sinh học chạy ngay trên máy. Bản này chỉ được dựng thử, chưa phát hành.

### Added

- 13 chủ đề Vật lý 2D có đồ thị, lời giải từng bước, bảng số liệu và xuất CSV.
- Thẻ Khoa học cho mỗi mô phỏng: mô hình, công thức, giả định, mức tin cậy và nguồn.
- AI đọc đề bài và dựng mô phỏng; mọi con số do chương trình tính, bạn xác nhận bảng 'Tôi hiểu đề như sau' trước.
- Hóa học: bảng tuần hoàn 118 nguyên tố, 63 phân tử 3D, hình dạng phân tử VSEPR, 39 phản ứng (10 có cơ chế), cân bằng phương trình.
- Sinh học: 11 chủ đề (nguyên phân, giảm phân, ADN → protein, di truyền Mendel, Hardy–Weinberg, sinh thái, enzyme, khuếch tán và thẩm thấu).
- Lưu và mở tệp .stemsim, xuất ảnh PNG, hoàn tác/làm lại, lịch sử, chế độ trình chiếu và hướng dẫn lần đầu.
- Giao diện sáng/tối, tiếng Việt và tiếng Anh.

### Fixed

- Mô phỏng không còn bỏ sót lúc vật chạm đất khi được ném từ mặt đất, hoặc khi điểm cao nhất và lúc chạm đất rơi vào cùng một bước tính.
- Công thức hiển thị đúng vị trí trong bản cài đặt.
- Không còn báo 'chuyển động chậm' sai trên màn hình có tần số quét cao.

### Known Issues

- Bản này không có bộ cài phát hành công khai; chỉ có bản dựng thử trên GitHub Actions.

[0.13.2]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.13.2
[0.13.1]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.13.1
[0.13.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.13.0
[0.12.5]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.5
[0.12.4]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.4
[0.12.3]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.3
[0.12.2]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.2
[0.12.1]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.1
[0.12.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.12.0
[0.11.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.11.0
[0.10.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.10.0
[0.9.1]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.9.1
[0.9.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.9.0
[0.8.2]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.8.2
[0.8.1]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.8.1
[0.7.1]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.7.1
[0.7.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.7.0
[0.6.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.6.0
[0.5.2]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.5.2
[0.5.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.5.0
[0.4.1]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.4.1
[0.3.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.3.0
[0.2.0]: https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/tag/v0.2.0
