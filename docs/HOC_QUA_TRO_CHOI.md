# Học qua trò chơi trong SimLab: cơ sở lý thuyết, bằng chứng và cách áp dụng

Tài liệu cho đội FPT Nova-Simlab trả lời ban giám khảo về **sư phạm** (10/12/2026). "Lý thuyết trò
chơi" ở đây là **học qua trò chơi** (game-based learning: dùng trò chơi trong học tập), **không
phải** lý thuyết trò chơi của toán học (cân bằng Nash, chiến lược tối ưu).

Đọc cùng hai tài liệu khác:

- `docs/KIEN_TRUC_SO_SANH.md`: vì sao mọi con số trong SimLab do mã tính, AI chỉ đọc đề và giải
  thích. Tài liệu này dựa vào luật đó (mục 4, dòng "Phản hồi phải đúng").
- `docs/KY_THUAT_SIMLAB3D_MOBILE.md` (PR #414, chưa có trên `main` lúc viết): phần kỹ thuật của SimLab 3D và bản Android. Tài liệu này
  không nhắc lại phần đó.

**Cách đọc:**

- Số liệu về SimLab chỉ lấy từ kho mã. Số liệu khảo sát lấy từ báo cáo dự thi của đội (mục 6).
- Mọi nguồn ở mục 9 đã được kiểm là có thật (DOI, trang nhà xuất bản hoặc hồ sơ thư viện). Ghi chú
  trong ngoặc cuối mỗi nguồn cho biết đội đã đọc tới đâu: toàn văn, tóm tắt, vài trang, hay chỉ
  thông tin xuất bản. Tài liệu chỉ dùng những gì đã đọc được.
- Hệ số trong các nghiên cứu được chép **nguyên văn** như bài báo (dấu chấm thập phân kiểu tiếng
  Anh, ví dụ d = 0.29).

**Đọc số trong nghiên cứu:** d, g, ḡ là **độ lớn hiệu quả**: nhóm học bằng trò chơi hơn nhóm kia
bao nhiêu, tính bằng số "độ lệch chuẩn" (d = 0.29 nghĩa là hơn khoảng 0,3 độ lệch chuẩn; số âm là
kém hơn). k là số nghiên cứu hoặc số phép so sánh được gộp; N là số người tham gia. 95% CI là khoảng
tin cậy: nếu khoảng này chứa 0 thì chưa chắc có hiệu quả. p < .05 nghĩa là có ý nghĩa thống kê; p >
.05 là không.

## 1. Ba khái niệm hay bị nhầm

| Khái niệm                                  | Nghĩa (theo nguồn)                                                                                                                                                                                                                                                 | Ví dụ dễ hiểu                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| **Học qua trò chơi** (game-based learning) | Theo Plass, Homer & Kinzer (2015, tr. 259), các định nghĩa thường nhấn mạnh đây là "a type of game play with defined learning outcomes": chơi một trò chơi có **kết quả học tập xác định**                                                                         | Thiết kế lại bài tập thành trò chơi có luật, có thử thách          |
| **Trò chơi nghiêm túc** (serious game)     | Trò chơi có "mục đích giáo dục rõ ràng, được suy nghĩ kỹ" và không làm ra chủ yếu để giải trí; nhưng điều đó "không có nghĩa là trò chơi nghiêm túc không, hoặc không nên, vui" (Abt, 1970, trích theo Djaouti và cộng sự, 2011)                                   | Trò chơi mô phỏng phòng thí nghiệm, trò chơi huấn luyện            |
| **Trò chơi hóa** (gamification)            | "The use of game design elements in non-game contexts": dùng yếu tố thiết kế trò chơi trong bối cảnh không phải trò chơi (Deterding và cộng sự, 2011). Plass và cộng sự (2015) thêm: thường là gắn hệ thống phần thưởng vào một việc sẵn có mà người học thấy chán | Cho điểm, sao, huy hiệu, bảng xếp hạng khi làm xong bài tập có sẵn |

Plass và cộng sự (2015, tr. 259) phân biệt bằng ví dụ bài tập toán: trò chơi hóa là cho điểm và sao
khi làm xong bài cũ; học qua trò chơi là **thiết kế lại chính hoạt động** với xung đột và luật chơi.
Cả hai đều có thể có điểm và sao; khác nhau ở chỗ cái hấp dẫn nằm trong hoạt động hay được dán bên
ngoài.

**SimLab nằm ở đâu:**

- **SimLab 3D** là phòng thí nghiệm ảo 3D có dạng trò chơi (đi lại, nhân vật, nhiệm vụ, bài kiểm tra), làm ra vì mục đích giáo dục, tức một trò chơi nghiêm túc: hành động chơi chính là làm thí nghiệm (chuẩn bị, đo, so với lý thuyết). Phần thử thách có kết quả chưa biết trước mới có ở 2 thí nghiệm phải tự tìm ẩn số (chuẩn độ; đánh dấu – bắt lại), 6 nhiệm vụ của phòng Hóa học và bài kiểm tra của thầy Quang. Các thí nghiệm khác gần với mô phỏng có hướng dẫn hơn là trò chơi, nên nghiên cứu về mô phỏng (mục 3.1) sát với chúng hơn nghiên cứu về trò chơi.
- **"Thử thách"** trong Virtual Lab và **Dự đoán – Quan sát – Giải thích** (Predict–Observe–Explain,
  POE) là hoạt động học có mục tiêu, thử lại và phản hồi, không có điểm. POE là một phương pháp dạy
  học (mục 2.6), không phải trò chơi.
- **Yếu tố trò chơi hóa:** trong Virtual Lab có huy hiệu (6 loại), dấu tiến độ trên thư viện và hiệu
  ứng chúc mừng ngắn; trong SimLab 3D có điểm bài kiểm tra trên thang 10 và bảng tiến độ của chính
  người chơi. SimLab **không có** điểm thưởng, chuỗi ngày (streak) hay bảng xếp hạng. Chi tiết và
  những chỗ còn chưa ổn: mục 5.

## 2. Cơ sở lý thuyết

Mỗi lý thuyết: nói gì, nghĩa gì cho SimLab, và giới hạn của nó. Cách SimLab làm theo nằm ở mục 4.

### 2.1. Thuyết tự quyết (Self-Determination Theory)

- **Nói gì:** con người có ba nhu cầu tâm lý: **năng lực** (competence), **tự chủ** (autonomy) và
  **gắn kết** (relatedness). Được đáp ứng thì động lực tự thân tăng (Ryan & Deci, 2000). Thử thách
  vừa sức, phản hồi giúp thấy mình làm được (effectance-promoting feedback) và không bị đánh giá hạ
  thấp làm tăng động lực tự thân; nhưng cảm giác năng lực chỉ giúp khi đi cùng cảm giác tự chủ.
  Ngược lại, phần thưởng vật chất được hứa trước, đe dọa, hạn chót, chỉ thị, đánh giá gây áp lực và
  mục tiêu áp đặt làm giảm động lực tự thân (tr. 70).
- **Với trò chơi:** trong bốn nghiên cứu của Ryan, Rigby & Przybylski (2006), cảm giác tự chủ và năng
  lực trong game gắn với mức thích chơi; người chơi thấy điều khiển dễ hiểu thì cũng báo cảm giác
  năng lực và tự chủ cao hơn (đây là tương quan, không phải thí nghiệm).
- **Nghĩa cho SimLab:** cho tự chọn thí nghiệm, thứ tự và mức độ; thử thách nên vừa sức; phản hồi nói rõ đúng
  sai và vì sao; không đếm ngược, không ép.
- **Giới hạn:** bài năm 2000 là bài tổng quan của chính người lập thuyết, không có số liệu mới. Các
  nghiên cứu năm 2006 nhỏ (89, 50, 58 sinh viên; nghiên cứu thứ tư khảo sát trực tuyến 730 người
  chơi), đo **mức thích chơi**, không đo việc học.

### 2.2. Phần thưởng bên ngoài có thể làm giảm hứng thú tự thân

- **Nói gì:** phân tích gộp 128 thí nghiệm (Deci, Koestner & Ryan, 1999). Nguyên văn phần tóm tắt:
  phần thưởng **vật chất** (tangible) cho việc tham gia, cho việc làm xong và cho kết quả tốt
  "significantly undermined free-choice intrinsic motivation (d = -0.40, -0.36, and -0.28,
  respectively)". Bài xếp cả phần thưởng tượng trưng như giấy khen "người chơi giỏi" vào nhóm phần
  thưởng vật chất. Còn **lời khen** (phản hồi tích cực bằng lời, positive feedback) "enhanced both
  free-choice behavior (d = 0.33) and self-reported interest (d = 0.31)". Đo bằng hành vi tự chọn,
  lời khen có d = 0.43 với sinh viên đại học, còn với trẻ em thì không có ý nghĩa thống kê (d =
  0.11). Lời khen mang tính kiểm soát cũng có thể làm giảm động lực.
- **Nghĩa cho SimLab:** hạn chế phần thưởng hứa trước cho việc mở hay làm xong một bài; phản hồi nên
  là thông tin (đúng chỗ nào, cần học gì), không phải "tiền công".
- **Giới hạn:** tác giả là người lập thuyết. Cùng số tạp chí có hai bài bình luận: bài của
  Eisenberger, Pierce & Cameron (1999), nhan đề nói tác động của phần thưởng có thể "âm, trung tính
  và dương"; bài của Lepper, Henderlong & Gingras (1999) cho rằng bài của Deci và cộng sự phản ánh
  tài liệu đúng hơn một phân tích gộp trước đó, nhưng cảnh báo việc dùng phân tích gộp một cách máy
  móc. Đây là thí nghiệm ngắn với việc vốn đã thú vị, không phải dùng game lâu dài trong lớp. Phần
  thưởng bất ngờ không có tác động.

### 2.3. Điều gì làm việc học tự thân hấp dẫn (Malone, 1981)

- **Nói gì:** từ các nghiên cứu về điều làm trò chơi máy tính vui, Malone đề xuất ba nhóm: **thử
  thách** (mục tiêu có kết quả không chắc chắn), **tưởng tượng** (Malone phân biệt tưởng tượng "bên
  ngoài", ít liên quan tới kỹ năng, với tưởng tượng "bên trong", gắn chặt với kỹ năng cần học) và
  **tò mò** (làm người học tin rằng hiểu biết của mình còn thiếu, mâu thuẫn hoặc rườm rà).
- **Nghĩa cho SimLab:** kỹ năng khoa học phải là hành động chơi; kết quả thí nghiệm nên làm người
  học bất ngờ so với dự đoán (khớp với POE).
- **Giới hạn:** đội chỉ đọc phần tóm tắt, nên không nêu chi tiết mẫu nghiên cứu. Bài 1981 nêu đúng
  ba nhóm; danh sách bốn yếu tố (thêm "kiểm soát") hay gặp trên mạng không phải của bài này.

### 2.4. Dòng chảy (flow)

- **Nói gì:** Csikszentmihalyi (1990) mô tả trạng thái say mê hoàn toàn vào việc đang làm. Sweetser
  & Wyeth (2005) đưa ý này vào trò chơi thành mô hình GameFlow tám yếu tố: tập trung, thử thách, kỹ
  năng, kiểm soát, mục tiêu rõ, phản hồi, nhập tâm, tương tác xã hội.
- **Nghĩa cho SimLab:** mỗi thí nghiệm nên có mục tiêu rõ, phản hồi ngay, độ khó hợp trình độ (SimLab chưa tự đo trình độ; người học tự chọn mức độ); tám yếu
  tố dùng làm danh sách tự rà khi thiết kế.
- **Giới hạn:** đội chưa đọc sách gốc của Csikszentmihalyi, nên không trích điều kiện cụ thể từ
  sách. Trong bài năm 2005, GameFlow mới được kiểm bằng cách chuyên gia đánh giá hai trò chơi chiến
  thuật thời gian thực, không có dữ liệu người chơi và không đo việc học.

### 2.5. Học qua trải nghiệm (Kolb, 1984)

- **Nói gì:** "Learning is the process whereby knowledge is created through the transformation of
  experience" (tr. 38). Vòng bốn bước: trải nghiệm cụ thể → quan sát, suy ngẫm → hình thành khái
  niệm → thử nghiệm trong tình huống mới. Trong sách, Kolb trình bày vòng này là mô hình của Lewin
  (Hình 2.1, tr. 21).
- **Nghĩa cho SimLab:** làm thí nghiệm → xem số đo, đồ thị → nối với công thức → đổi thông số chạy
  lại.
- **Giới hạn:** đây là mô hình mô tả, không phải kết quả đã kiểm chứng; bị phê bình về logic mô
  hình (Bergsteiner, Avery & Neumann, 2010) và về việc chia thành bước cứng nhắc (Seaman, 2008).
  SimLab dùng nó làm khung thiết kế lỏng, không làm "bằng chứng".

### 2.6. Kiến tạo và Dự đoán – Quan sát – Giải thích (POE)

- **Nói gì:** White & Gunstone (1992, chương 3, tr. 44) mô tả POE như một cách thăm dò hiểu biết:
  người học **dự đoán** kết quả và nêu lý do, **mô tả** điều thấy, rồi **giải quyết mâu thuẫn** giữa
  dự đoán và quan sát. Kearney (2004) dùng POE trên máy tính, với video thí nghiệm thật, cho hai lớp
  cuối cấp theo góc nhìn kiến tạo xã hội: học sinh thảo luận theo cặp ở các bước dự đoán, lập luận
  và quan sát; ông cũng ghi rằng nghiên cứu về POE trên máy tính còn ít.
- **Nghĩa cho SimLab:** dự đoán trước rồi mới chạy; kết quả do máy tính đúng; người học tự viết lời giải thích. Science Studio khóa dự đoán ngay khi mô phỏng cho kết quả (bài hướng dẫn không có mô phỏng thì khóa khi rời bước Dự đoán); thẻ "Dự đoán trước" trong Virtual Lab là bản rút gọn, không khóa (mục 4).
- **Giới hạn:** White & Gunstone là người phổ biến POE (Kearney: "promoted by"), không phải người
  nghĩ ra: theo Kearney (2004), cách làm này bắt đầu ở Đại học Pittsburgh với tên DOE (Champagne,
  Klopfer & Anderson, 1980). Sách là sách về cách thăm dò hiểu biết, không có số đo hiệu quả.

### 2.7. Nguyên tắc học trong trò chơi tốt (Gee, 2003a)

Sách của Gee liệt kê 36 nguyên tắc học (phụ lục). Bốn nguyên tắc gần SimLab nhất (tên tiếng Anh
chép nguyên văn):

| Nguyên tắc                                                                                          | Nói gì                                                                                                                    |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 6. Tạm gác hậu quả ("Psychosocial Moratorium" Principle)                                            | Người học dám thử vì hậu quả ngoài đời được giảm nhẹ (khái niệm gốc của Erikson)                                          |
| 14. Vùng vừa sức ("Regime of Competence" Principle)                                                 | Có nhiều cơ hội làm ở sát mép năng lực: thấy khó nhưng "không phải không làm được" (Gee dẫn diSessa, và nối với Vygotsky) |
| 15. Thăm dò (Probing Principle)                                                                     | Học là vòng: thử tác động lên thế giới → suy ngẫm → đặt giả thuyết → thử lại → chấp nhận hoặc nghĩ lại                    |
| 27. Thông tin rõ ràng khi cần, đúng lúc (Explicit Information On-Demand and Just-in-Time Principle) | Thông tin được đưa khi người học cần, đúng lúc cần                                                                        |

- **Nghĩa cho SimLab:** sai trong game không bị phạt; thử thách ở sát mép năng lực; vòng thử → xem →
  sửa; thầy Quang giảng ngay tại bàn thí nghiệm.
- **Giới hạn:** đây là lập luận của tác giả từ trải nghiệm chơi và khoa học nhận thức, không phải
  thực nghiệm có đối chứng. Bài báo cùng tên (Gee, 2003b) là bài ngắn khoảng 4 trang: có nói ý
  "on demand", "just in time" và "sát mép năng lực" nhưng không dùng tên hay số thứ tự nguyên tắc;
  tên nguyên tắc phải dẫn từ sách.

### 2.8. Tải nhận thức và mức hướng dẫn

- **Nói gì:** khả năng xử lý của trí nhớ làm việc có hạn. Người mới thường giải bài theo cách thông
  thường là phân tích mục tiêu – phương tiện (so chỗ đang đứng với đích rồi tìm bước thu hẹp khoảng
  cách). Cách này tốn nhiều sức xử lý, nên còn ít sức để hình thành "lược đồ" kiến thức (Sweller,
  1988). Kirschner, Sweller & Clark (2006) lập luận rằng với người mới và người học trung bình, dạy
  có hướng dẫn mạnh hiệu quả hơn để tự khám phá gần như không hướng dẫn; khi người học đã giỏi thì
  bớt hướng dẫn được.
- **Nghĩa cho SimLab:** một phòng thí nghiệm 3D tự do là **chưa đủ** cho người mới. Cần các bước
  làm, ví dụ giải mẫu, lời giảng tại chỗ, gợi ý từng bước, chế độ Cơ bản ít thông số.
- **Giới hạn:** bài 2006 có tranh cãi. Hmelo-Silver, Duncan & Chinn (2007) phản bác rằng học theo
  vấn đề (problem-based learning) và học theo tìm tòi (inquiry learning) đều có giàn giáo
  (scaffolding) dày đặc, nên không thể gộp chung với học khám phá không hướng dẫn. Hai bên đều đồng ý
  rằng người mới cần được hướng dẫn; họ khác nhau ở chỗ giàn giáo trong các cách học đó đã đủ hay
  chưa. SimLab có hướng dẫn sẵn khi người học cần: các bước làm hiện trên màn hình khi ở phòng có bàn thí nghiệm; lời giảng và ví dụ giải mẫu của thầy Quang có khi người chơi hỏi. SimLab chưa bắt người mới học có hướng dẫn trước rồi mới khám phá; theo lập luận của Kirschner và cộng sự (2006), người mới có thể không biết lúc nào cần hỏi, nên đây là điểm cần đánh giá thêm.

## 3. Bằng chứng nghiên cứu: trò chơi có giúp học tốt hơn không?

### 3.1. Các phân tích gộp chính

| Nghiên cứu                                                                                        | So sánh                                                                          | Kết quả (nguyên văn)                                                                                                                                                                       | Điều cần nói kèm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wouters và cộng sự (2013): 39 nghiên cứu                                                          | Trò chơi nghiêm túc với dạy thông thường                                         | "more effective in terms of learning (d = 0.29, p < .01) and retention (d = 0.36, p < .01), but they were not more motivating (d = 0.26, p > .05)"; phần học: 77 phép so sánh, 5 547 người | **Không** tạo thêm động lực có ý nghĩa thống kê. Ở nghiên cứu có phân nhóm ngẫu nhiên, trò chơi không hơn dạy thường (d = 0.08); chỉ chơi một buổi cũng không hơn (d = 0.10); chơi nhiều buổi thì hơn rõ (d = 0.54). Hiệu quả cao hơn khi kết hợp với cách dạy khác và khi chơi theo nhóm. Trò chơi hình giản lược hoặc chỉ có chữ hơn dạy thường (d = 0.46); trò chơi hình hoạt hình hay giống thật thì không. Sinh viên 18–24 tuổi: d = 0.23; người trên 25 tuổi chỉ có 2 phép so sánh, chưa đủ để kết luận |
| Clark, Tanner-Smith & Killingsworth (2016): 69 mẫu nghiên cứu, 6 868 người, tuổi trung bình 12–13 | Trò chơi số với không dùng trò chơi; trò chơi thiết kế thêm với bản gốc          | Có/không trò chơi: ḡ = 0.33, 95% CI [0.19, 0.48], k = 57, n = 209. Thiết kế thêm: ḡ = 0.34, 95% CI [0.17, 0.51], k = 20, n = 40 (k = số mẫu nghiên cứu, n = số hệ số hiệu quả)             | Chơi một buổi kém hơn nhiều buổi; giàn giáo do giáo viên tốt hơn chỉ báo đúng/sai/điểm. Hình ảnh giống thật: ḡ = −0.01; góc nhìn thứ nhất: ḡ = 0.12 (cả hai không có ý nghĩa). Ở phần có/không trò chơi, chỉ giữ 4 hoặc 2 nghiên cứu chất lượng cao nhất thì ḡ = 0.02 và ḡ = −0.11, đều không có ý nghĩa; tác giả dặn phải diễn giải hết sức thận trọng vì quá ít nghiên cứu                                                                                                                                  |
| Sailer & Homner (2020): 40 thí nghiệm                                                             | Trò chơi hóa (điểm, huy hiệu, bảng xếp hạng, cốt truyện…) với không trò chơi hóa | Nhận thức g = .49, 95% CI [0.30, 0.69]; động lực g = .36, 95% CI [0.18, 0.54]; hành vi g = .25, 95% CI [0.04, 0.46]                                                                        | Đây là trò chơi hóa, không phải trò chơi. Chỉ hiệu quả **nhận thức** còn vững ở nghiên cứu chặt chẽ (g = .42). Động lực (g = .22, p = .20) và hành vi (g = .27, p = .22) không còn ý nghĩa. Với hành vi, cạnh tranh kèm hợp tác tốt hơn chỉ cạnh tranh; với động lực, khác biệt này chỉ thấy ở nhóm nghiên cứu chặt chẽ và tác giả chỉ nói là "có thể"; với nhận thức, các kiểu tương tác không khác nhau                                                                                                     |

Ba nguồn tổng quan khác:

- **Mayer (2019):** chia nghiên cứu thành ba loại: "giá trị gia tăng" (cùng một trò chơi, thêm một
  tính năng), "hệ quả nhận thức" và "so sánh phương tiện". Nghiên cứu giá trị gia tăng gợi ý năm tính
  năng: **dùng lời nói** (modality), **lời lẽ kiểu trò chuyện** (personalization), **giới thiệu khái
  niệm chính trước khi chơi** (pretraining), **lời khuyên và phản hồi giải thích trong lúc chơi**
  (coaching) và **nhắc người chơi tự giải thích, suy ngẫm** (self-explanation; tác dụng mạnh hơn ở
  sinh viên đại học). So sánh phương tiện cho thấy triển vọng ở khoa học, toán và ngoại ngữ. Mayer
  cũng viết rằng hình ảnh giống thật thêm vào chỉ để giống thật "is not a promising game feature", và
  bằng chứng chưa đủ để thêm hợp tác hay cốt truyện khi mục tiêu là tăng mạnh việc học.
- **Rutten, van Joolingen & van der Veen (2012):** tổng quan 51 công bố về **mô phỏng máy tính**
  trong dạy khoa học (người học 12–20 tuổi). Mô phỏng thay thế hoặc bổ sung tốt cho bài giảng và
  chuẩn bị trước giờ thực hành. Về mức đắm chìm: "no study found a big effect for immersion as such"
  (ở đây "immersion" là xem mô phỏng qua kính lập thể hoặc kính thực tế ảo thay vì màn hình, trong
  rất ít nghiên cứu). Chỉ hai nghiên cứu tập trung vào trò chơi. Đây không phải phân tích gộp: "up
  to 1.5" là hệ số lớn nhất trong các nghiên cứu, không phải trung bình.
- **Hamari, Koivisto & Sarsa (2014):** tổng quan 24 nghiên cứu thực nghiệm về trò chơi hóa: có tác
  động tích cực nhưng phụ thuộc mạnh vào bối cảnh và người dùng; "Only two studies found all of the
  tests positive"; nhiều nghiên cứu ngắn nên có thể chỉ là hiệu ứng mới lạ.

### 3.2. Kết quả trái chiều về huy hiệu và bảng xếp hạng

- **Hanus & Fox (2015):** hai lớp đại học trong một học kỳ 16 tuần, đo bốn lần. Lớp có bảng xếp
  hạng và huy hiệu có động lực, sự hài lòng và cảm giác được trao quyền thấp hơn lớp không trò chơi
  hóa theo thời gian, và điểm thi cuối kỳ thấp hơn, qua trung gian là động lực tự thân. Hai lớp là
  hai lớp nguyên vẹn, không chia ngẫu nhiên từng sinh viên. Bài có một đính chính năm 2018 mà đội
  chưa đọc được.
- **Balci, Secaur & Morris (2022):** hai thí nghiệm trong lớp vật lý trực tuyến (N = 102 và N = 88):
  huy hiệu và bảng xếp hạng "did not affect participants' academic performance"; sinh viên tự báo là phần lớn nhìn huy hiệu và bảng xếp hạng một cách tích cực và coi chúng tạo động lực. Phiếu này chỉ làm một lần cuối khóa, nên không biết động lực tăng hay giảm theo thời gian như Hanus & Fox đã đo.
- **Plass và cộng sự (2015, tr. 276):** bảng xếp hạng chỉ ghi điểm có thể khiến người chơi nghĩ
  "I'll never be able to get to that level!" và thấy cô đơn. Tác giả gợi ý bảng cho thấy **người
  dẫn đầu đã tiến bộ thế nào theo thời gian**, để người khác nghĩ "mình cũng làm được".

### 3.3. Kết luận trung thực cho SimLab

1. Trò chơi **có thể** giúp học, nhưng hiệu quả **không lớn** (khoảng 0,3 độ lệch chuẩn), gần như mất ở nghiên cứu phân nhóm ngẫu nhiên (d = 0.08), và rất phụ thuộc vào thiết kế. Thiết kế quan trọng hơn bản thân "trò chơi". Với mô phỏng, tổng quan đội đọc (Rutten và cộng sự, 2012) không gộp số, nên tài liệu không nêu độ lớn hiệu quả.
2. Bằng chứng về **động lực** yếu và không vững: trò chơi không hơn dạy thường một cách có ý nghĩa
   (Wouters và cộng sự, 2013: d = 0.26, p > .05); với trò chơi hóa, hiệu quả lên động lực mất ý
   nghĩa ở các nghiên cứu chặt chẽ (Sailer & Homner, 2020: g = .22, p = .20). SimLab không hứa tăng
   động lực.
3. Các tổng quan đội đọc **không so sánh thẳng 3D với 2D**. Những yếu tố gần nhất (hình ảnh giống
   thật, góc nhìn thứ nhất, kính đắm chìm) không cho thấy lợi thế (Clark và cộng sự, 2016; Rutten và
   cộng sự, 2012; Mayer, 2019). 3D của SimLab có lý do khác: thấy được cấu trúc không gian và quá
   trình bên trong (các bài 3D sinh học, hóa học trong Virtual Lab), và **bổ sung**, chuẩn bị trước
   cho thực hành khi thiếu dụng cụ (mục 6, khảo sát). Không thay được thực hành thật.
4. Những thứ có bằng chứng tốt hơn: **giàn giáo và hướng dẫn**, **phản hồi giải thích**, **tự giải thích** (SimLab có, mục 4); **chơi nhiều buổi** (Wouters và cộng sự, 2013; Clark và cộng sự, 2016; việc này phụ thuộc cách giáo viên dùng, SimLab chỉ hỗ trợ bằng cách lưu tiến độ); **tránh cạnh tranh cá nhân**. Còn trái chiều: kết hợp trò chơi với cách dạy khác (Wouters thấy có lợi, Clark không thấy khác biệt) và chơi theo nhóm (Wouters thấy có lợi; Mayer, 2019, cho rằng chưa đủ bằng chứng để thêm hợp tác).

## 4. SimLab áp dụng từng nguyên tắc ra sao

Bảng này là **đối chiếu lại sau khi làm**: một phần nguyên tắc có từ đầu dự án (luật A4.1 trong
PROMPT_PHAN_2: POE, thử thách, gợi ý từng bước, động lực lành mạnh, nhắc nghỉ), phần còn lại là đội
đối chiếu khi viết tài liệu này. Mọi tính năng đều có trong mã (đường dẫn tính từ gốc kho). SimLab 3D
có 79 thí nghiệm (37 Vật lý, 21 Hóa học, 21 Sinh học; mỗi thí nghiệm một tệp trong
`game/src/content/experiments/`) và 79 ngân hàng câu hỏi, tổng 1.580 câu
(`game/src/content/questions/`, `data/game_guide.json`).

| Nguyên tắc (nguồn)                                                                                                                      | SimLab làm gì                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Ở đâu trong mã                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hành động chơi chính là kỹ năng cần học (Malone, 1981; Plass và cộng sự, 2015)                                                          | Trong SimLab 3D, người chơi chuẩn bị (quy trình vào phòng sạch: 5 giai đoạn, 15 thao tác), đi tới phòng Vật lý, Hóa học, Sinh học và tự làm thí nghiệm ở bàn thí nghiệm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `game/src/content/rooms.json`, `procedures.json`, `experiments/`                                                                                                      |
| Phản hồi phải đúng (luật cao nhất; Ryan & Deci, 2000: phản hồi về năng lực)                                                             | Kết quả thí nghiệm trong game do mô hình số tất định tính, số đo không bị chỉnh hay bịa. Trong app, mọi số của mô phỏng và lời giải do mã tính; số nào AI Teacher tự viết ra (không có trong đề, lời người học hay kết quả SimLab tính) thì bị gắn chip "Số do AI tự đưa ra"; chủ đề nào có cách tính thứ hai thì kiểm chéo (`docs/KIEN_TRUC_SO_SANH.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                | `game/src/simulation/models/`, `game/CLAUDE.md`                                                                                                                       |
| Phản hồi là thông tin, không phải phần thưởng (Deci và cộng sự, 1999; Ryan & Deci, 2000)                                                | Bảng kết quả có ba cột **Lý thuyết / Mô phỏng / Chênh lệch** (chênh lệch tương đối; không gọi là sai số vì lý thuyết có thể chỉ gần đúng); số đọc ghi kèm độ phân giải d và độ không đảm bảo chuẩn u = d/√12; khớp đường thẳng qua các lần đo. "Kiểm tra đáp án" chỉ nói đúng hay chưa đúng, không lộ đáp án. Hai thí nghiệm cố ý ẩn số lý thuyết vì người chơi phải tự tìm ẩn số (chuẩn độ; đánh dấu – bắt lại)                                                                                                                                                                                                                                                                                                                                                                         | `game/src/platform/ui/ResultsPanel.ts`, `results.ts`, `game/src/simulation/measurement.ts`, `fit.ts`                                                                  |
| Vòng trải nghiệm, vòng thăm dò (Kolb, 1984; Gee, 2003a, nguyên tắc 15)                                                                  | Làm thí nghiệm → xem số đo, đồ thị → so sánh tối đa 4 lần chạy của chính mình → đổi thông số chạy lại. Science Studio: Dự đoán → Thí nghiệm → Quan sát → Giải thích → Kết luận → Báo cáo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `game/src/platform/ui/results.ts`, `src/studio/scenario.ts` (`FLOW_STEPS`)                                                                                            |
| POE (White & Gunstone, 1992; Malone, 1981: tò mò)                                                                                       | 31 chủ đề vật lý dựng bằng cảnh mô phỏng, mỗi chủ đề có một câu dự đoán "nếu nhân X lên k lần thì Y thế nào?". Đáp án đúng do `solve()` tính trước và sau khi đổi, không gõ tay. Người học chọn dự đoán, cho chạy thật, rồi được mời tự viết lời giải thích (ở tab Thử thách: không bắt buộc, **không lưu, không gửi đi**). Lần dự đoán đầu được tính vào tiến độ. Đây là bản rút gọn: chưa hỏi lý do lúc dự đoán, và không khóa (mô phỏng và thẻ Lời giải vẫn mở, nên người học có thể xem trước). Riêng Rơi tự do làm POE trong một bài Science Studio: dự đoán bị khóa ngay khi mô phỏng chạy ra kết quả, lời giải thích là bắt buộc (ít nhất 20 ký tự), được lưu trên máy để làm báo cáo, và chỉ gửi cho AI Teacher khi người học bật "Lấy thông tin từ màn hình" rồi tự gửi câu hỏi | `src/learn/poe.ts`, `src/learn/ChallengePanel.tsx`, `src/learn/progressStore.ts`                                                                                      |
| Thử thách giải được; trong game người học tự chọn mức độ bài kiểm tra (hướng tới vừa sức: Ryan & Deci, 2000; Gee, 2003a, nguyên tắc 14) | 32 "Thử thách" cho 31 chủ đề đó (đạt một giá trị, hoặc tìm cực đại), kiểm bằng chính `solve()` của bài; test chứng minh mỗi thử thách giải được trong khoảng thanh trượt với g = 9,81; 9,8 và 10; mỗi thử thách có một gợi ý. SimLab chưa đo trình độ để tự chỉnh độ khó: test chứng minh thử thách giải được, không chứng minh vừa sức; trong game, người học tự chọn mức độ bài kiểm tra                                                                                                                                                                                                                                                                                                                                                                                               | `src/learn/challenges.ts`, `src/learn/challenges.test.ts`                                                                                                             |
| Giàn giáo, giảm tải nhận thức (Sweller, 1988; Kirschner và cộng sự, 2006; Clark và cộng sự, 2016)                                       | **Trong game:** cả 79 thí nghiệm có các bước làm, hiện trên màn hình khi ở phòng có bàn thí nghiệm; khi người chơi hỏi, thầy Quang giảng và viết ví dụ giải mẫu lên bảng (75 thí nghiệm có ví dụ), đáp số lấy từ mô hình và bước nào có biểu thức kiểm thì được máy so với mô hình; phòng Hóa học có 6 nhiệm vụ hướng dẫn từng bước. **Trong Virtual Lab:** với đề được AI đọc, gợi ý từng bước (Gợi ý 1, 2… rồi Lời giải đầy đủ); chế độ Cơ bản hiện trước 5 thông số chính (cộng các số lấy từ đề hoặc người học đã chỉnh), phần còn lại sau nút "Thêm thông số"                                                                                                                                                                                                                       | `game/src/content/experiments/`, `game/src/simulation/workedExample.ts`, `game/src/content/tasks.json`, `src/app/sim/SolutionPanel.tsx`, `src/app/sim/basicParams.ts` |
| Thông tin đúng lúc cần (Gee, 2003a, nguyên tắc 27; Mayer, 2019: coaching)                                                               | Khi người chơi nhờ, thầy Quang đi theo tới bàn thí nghiệm và giảng ngay tại đó (thí nghiệm trong một câu, từng bộ phận, nguyên lý từng bước); AI Teacher trả lời câu hỏi về game từ một bản hướng dẫn sinh tự động từ dữ liệu game                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `game/src/gameplay/npc/NpcSystem.ts`, `data/game_guide.json`, `src/teacher/chat/gameGuide.ts`                                                                         |
| Dám thử, sai không bị phạt (Gee, 2003a, nguyên tắc 6)                                                                                   | Bài kiểm tra của thầy Quang **không giới hạn thời gian**, sửa đáp án được tới khi nộp; thí nghiệm chạy lại thoải mái; chập mạch, cháy trong game chỉ là tình huống minh họa, không gây hại thật (không phải quy trình an toàn được chứng nhận; tình huống cháy chưa ghi nhãn "minh họa" trên màn hình)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `game/src/gameplay/papers/PaperSystem.ts`                                                                                                                             |
| Phản hồi chỉ ra chỗ cần học (Ryan & Deci, 2000; Mayer, 2019)                                                                            | Bài đã chấm thống kê theo từng kỹ năng (đúng bao nhiêu câu) và hiện **lời khuyên cách học** cho kỹ năng còn sai                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `game/src/platform/ui/PaperView.ts`, `game/src/content/questions/`                                                                                                    |
| Tự chủ (Ryan & Deci, 2000)                                                                                                              | Tự chọn phòng, thí nghiệm, thứ tự; tự chọn thí nghiệm, số câu (tối đa 40), dạng câu và mức độ cho bài kiểm tra; trong app tự chọn chủ đề và chế độ Cơ bản / Nâng cao                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `game/src/gameplay/papers/PaperSystem.ts`, `src/app/layout/LeftSidebar.tsx`, `src/app/learner/ModeSwitch.tsx`                                                         |
| Gắn kết, chơi chung không xếp hạng (Ryan & Deci, 2000)                                                                                  | Chơi chung qua mạng LAN: thấy nhau di chuyển, nhắn tin bằng chữ (mỗi tin qua bộ lọc an toàn của SimLab; có nút Báo cáo). Dữ liệu gửi qua mạng không có trường điểm hay tiến độ, nhưng lời thầy Quang nói (kể cả câu đọc điểm) được chia cho người đứng gần (mục 5). Chưa có nhiệm vụ hợp tác. Chơi LAN chưa thử giữa hai máy thật; tên phòng và tên người tạo phòng chưa qua bộ lọc                                                                                                                                                                                                                                                                                                                                                                                                      | `game/src/multiplayer/protocol.ts`, `game/src/platform/net/LanRooms.ts`, `game/src/platform/net/simlabHost.ts`, `docs/GAME.md` ("Chơi chung qua LAN")                 |
| Tự giải thích, bằng chứng có nguồn gốc (Mayer, 2019)                                                                                    | Science Studio ghi riêng nguồn của từng bằng chứng: máy tính, người học, AI; chỉ bản ghi của máy tính được chứa số đo. Người học tự viết phần giải thích và kết luận                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `src/studio/session.ts`, `src/studio/flow/types.ts`                                                                                                                   |
| Trung thực về mô hình (luật cao nhất)                                                                                                   | Thẻ Khoa học ghi mô hình, giả định, độ tin cậy; khi người học can thiệp bằng chuột thì hạ mức "chính xác" xuống "gần đúng" và ghi "Đã có can thiệp — kết quả là mô phỏng số."                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `src/science-card/types.ts` (`withIntervention`), `src/app/i18n/locales/vi.ts` (`intervened`)                                                                         |
| Nghỉ ngơi lành mạnh (luật A4.1; ICO, 2020, chuẩn 5 và 13)                                                                               | Trong app SimLab (mọi màn hình trừ SimLab 3D), sau khoảng 45 phút dùng liên tục có một lời nhắc nghỉ mắt nhẹ, không chặn màn hình (5 phút không dùng thì đếm lại). **SimLab 3D chưa có lời nhắc này**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `src/learn/breakReminder.ts`, `src/learn/useBreakReminder.ts`, `src/app/layout/useShellServices.ts`                                                                   |

## 5. Những điều SimLab cố ý không làm

Luật thiết kế của dự án (PROMPT_PHAN_2, mục A4.1), nguyên văn: "Động lực lành mạnh: thanh tiến độ
theo chủ đề, huy hiệu khi hoàn thành, lời khen cụ thể. **Không dùng** chuỗi ngày (streak) gây áp
lực, bảng xếp hạng so sánh, thông báo dồn dập hay cơ chế gây nghiện. Nhắc nghỉ mắt sau ~45 phút liên
tục." `CLAUDE.md` nhắc lại luật này. Luật không nói về điểm thưởng. Game từng ghi kế hoạch XP, cấp độ, thành tích (`game/docs/architecture.md`, `game/src/gameplay/ProgressionSystem.ts`) nhưng chưa làm; sau khi đối chiếu với mục 2.2, đội đề xuất không thêm.

| SimLab không làm                                                               | Vì sao                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Điểm thưởng, phần thưởng đổi được hay cộng dồn cho việc mở, tham gia, làm xong | Phần thưởng hứa trước cho tham gia và cho làm xong làm giảm động lực tự thân (Deci và cộng sự, 1999: d = -0.40 và -0.36); lời khen (phản hồi tích cực) thì giúp (d = 0.33). SimLab vẫn có huy hiệu: xem dưới                                                                                                                                                                                                                                                                                                                                      |
| Bảng xếp hạng so sánh người học                                                | Kết quả trái chiều: có nghiên cứu thấy động lực và điểm thi giảm (Hanus & Fox, 2015); có nghiên cứu thấy không ảnh hưởng tới điểm số, dù sinh viên tự báo là thích (Balci và cộng sự, 2022). Bảng chỉ ghi điểm có thể làm người học nản (Plass và cộng sự, 2015). Với trò chơi hóa, cạnh tranh kèm hợp tác tốt hơn chỉ cạnh tranh về hành vi; về động lực thì chưa chắc (Sailer & Homner, 2020)                                                                                                                                                   |
| Cạnh tranh một chọi một                                                        | Khi kiểm soát các đặc điểm khác của trò chơi, chơi một mình có cạnh tranh cho hiệu quả thấp hơn chơi một mình không cạnh tranh và cạnh tranh theo đội có hợp tác (Clark và cộng sự, 2016)                                                                                                                                                                                                                                                                                                                                                         |
| Chuỗi ngày (streak), quà đăng nhập hằng ngày                                   | Zagal, Björk & Lewis (2013) gọi việc bắt người chơi chơi theo giờ do game đặt ("Playing by Appointment") và cày lặp lại để kéo dài thời gian chơi ("Grinding") là mẫu thiết kế tối (dark pattern). Bài không dùng chữ "streak"; xếp streak vào "Playing by Appointment" là suy luận của đội                                                                                                                                                                                                                                                       |
| Thưởng theo thời gian dùng, cơ chế kéo dài thời gian dùng                      | Bộ quy tắc thiết kế cho trẻ em của Vương quốc Anh (ICO, 2020, chuẩn 5) nêu các tính năng "dính" như vòng thưởng, thông báo, tự phát tiếp khi chúng dùng dữ liệu cá nhân của trẻ; khuyên để người dùng chủ động chọn và có nút tạm dừng không mất tiến độ. Chuẩn 13 gợi ý "đẩy" nhẹ về phía nghỉ ngơi. Đội dùng bộ quy tắc này làm **chuẩn tham khảo**, vì người dưới 18 tuổi vẫn dùng được mô phỏng và SimLab 3D (chỉ AI bị tắt); nó có ràng buộc SimLab hay không là điểm pháp lý người có chuyên môn phải xác nhận (`docs/LEGAL_COMPLIANCE.md`) |
| Đếm ngược thời gian khi làm bài                                                | Hạn chót và đánh giá gây áp lực làm giảm động lực tự thân (Ryan & Deci, 2000, tr. 70)                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

**Những thứ giống trò chơi mà SimLab có, và chỗ còn chưa ổn (nói thẳng để giám khảo không bắt lỗi):**

- **Bài kiểm tra trong SimLab 3D có điểm trên thang 10**, mỗi câu chấm theo điểm của đề THPT 2025 (trắc nghiệm 0,25 điểm; câu đúng/sai 0,1 / 0,25 / 0,5 / 1 khi đúng 1 / 2 / 3 / 4 ý), rồi tổng được quy về thang 10 theo tổng điểm tối đa của bài (điểm × 10 / điểm tối đa; cách quy đổi do đội đặt; bài chỉ có phần trắc nghiệm và phần đúng/sai), kèm
  thống kê theo kỹ năng và lời khuyên cho kỹ năng còn sai. Điểm lưu trong bản lưu của chính người
  chơi; dữ liệu gửi qua LAN không có trường điểm. **Nhưng** theo mã, khi chơi chung, câu thầy Quang đọc điểm
  ("Em được … trên 10 điểm") được chia như mọi câu thầy nói: người đứng gần (trong 12 m) thấy câu đó
  trên màn hình kèm tên người được chấm và nghe đọc to (chơi LAN chưa thử giữa hai máy thật). Đây là một kiểu so sánh mà tài liệu này
  khuyên tránh; cách sửa đề xuất: không chia câu đọc điểm khi chơi LAN
  (`game/src/simulation/paper.ts`, `game/src/gameplay/papers/PaperSystem.ts`,
  `game/src/platform/net/LanRooms.ts`, `game/src/platform/ui/OverheardView.ts`).
- **Bảng "Tiến độ học tập" ở Sảnh của game:** số thí nghiệm đã làm theo môn, chủ đề đã học, nhiệm vụ
  hướng dẫn đã làm, bước tiếp theo, và biểu đồ điểm 10 bài kiểm tra gần nhất, kèm số bài, điểm trung bình và điểm cao nhất. Bảng chỉ đọc bản lưu của chính người chơi (`game/src/platform/render/progressBoard.ts`,
  `game/src/game/progressSummary.ts`).
- **Huy hiệu trong Virtual Lab: 6 loại** (mở chủ đề đầu tiên, mở 10 chủ đề, có chủ đề ở cả ba môn,
  dự đoán ở 5 chủ đề, xong một thử thách, xong mọi thử thách của một chương), chỉ lưu trên máy. Mã
  ghi chúng chỉ thưởng việc thử và làm xong, không thưởng tốc độ hay thứ hạng ("reward trying and
  finishing, never speed or rank", `src/learn/progress.ts`, `src/app/learner/HomeScreen.tsx` (`Badges`)). Huy hiệu
  dự đoán tính cả dự đoán sai ("đúng hay sai đều đáng giá"). Huy hiệu chỉ hiện sau khi đạt, nên phần lớn là phần thưởng bất ngờ (theo Deci và cộng sự, 1999, phần thưởng bất ngờ không có tác động). **Chỗ chưa ổn:** ba huy hiệu thưởng cho việc **mở** chủ đề, trong khi luật A4.1 chỉ nói "huy hiệu khi hoàn thành"; và khi chưa có huy hiệu nào, màn hình báo trước: "Mở một chủ đề, thử dự đoán hoặc làm thử thách để nhận huy hiệu đầu tiên." Câu này hứa thưởng cho việc tham gia (mở chủ đề, thử dự đoán), đúng loại ở mục 2.2 (Deci và cộng sự, 1999, xếp cả phần thưởng tượng trưng vào nhóm này); nó cũng nhắc "làm thử thách", tức báo trước cả phần thưởng cho làm xong (d = -0.36). Ngoài câu này, không chỗ nào báo trước huy hiệu. Đề xuất: bỏ câu báo trước, bỏ hoặc đổi ba huy hiệu "mở chủ đề", và đánh giá lại khi có dữ liệu.
- **Hiệu ứng chúc mừng** (`src/ui/Celebrate.tsx`): một vòng sáng dưới một giây, không âm thanh,
  không điểm ("no sound, no score"), chỉ hiện khi dự đoán đúng hoặc xong một thử thách. Như vậy nó
  thưởng việc **đoán đúng**; nên cân nhắc ghi nhận cả khi đoán sai rồi tự giải thích.
- **Dấu tiến độ** trên thư viện: "Đã học" (thực ra là đã mở chủ đề), còn mấy bước, đã hoàn thành (`src/learn/progress.ts`). **Chỗ chưa ổn:** nhãn "Đã học" và huy hiệu "Đủ ba môn" ("Đã học cả Vật lý, Hóa học và Sinh học") ghi nhận việc mở như việc học; đề xuất đổi thành "Đã mở".
- **XP, cấp độ, thành tích:** **không có.** Còn hai chỗ ghi kế hoạch cũ (`game/docs/architecture.md`, `game/src/gameplay/ProgressionSystem.ts`); đội đề xuất xóa, và nếu muốn thêm thì phải theo luật A4.1 và mục này.

## 6. Giới hạn: nói thật với giám khảo

1. **Chưa có nghiên cứu có đối chứng nào đo việc học bằng SimLab**, kể cả SimLab 3D. Mục 2–3 là cơ sở nghiên cứu cho thiết kế (một phần có từ đầu dự án qua luật A4.1, phần còn lại đối chiếu sau khi làm, mục 4), không phải bằng chứng SimLab hiệu quả.
2. **Khảo sát của đội** (báo cáo dự thi của đội, bản PDF ngoài kho mã: Phiếu 1 ở mục 2.2, Bảng
   2.2–2.3; Phiếu 2 ở mục 4.2; chủ dự án xác nhận ngày 08/12/2026 đây là số liệu thật thu từ phiếu) đều là **tự đánh
   giá**, không có nhóm đối chứng, không có bài kiểm tra kiến thức:
   - **Phiếu 1** (khảo sát ban đầu về thực trạng và nhu cầu, 156 học sinh THPT, chủ yếu lớp 10–12):
     54,5% thường xuyên hoặc rất thường xuyên "Khó hình dung hiện tượng không quan sát trực tiếp"
     (điểm trung bình 3,59/5); 53,2% "Thiếu dụng cụ hoặc điều kiện thực hành"; 46,8% "Khó hình dung
     cấu trúc không gian hoặc mô hình 3D". Chỉ 12,2% thường xuyên hoặc rất thường xuyên "Thực hành
     thí nghiệm" và 11,5% "Sử dụng phần mềm mô phỏng". Cùng phiếu, 62,8% lo rằng mô phỏng không thể
     thay thế hoàn toàn thí nghiệm thực tế. Đây là bằng chứng về **nhu cầu**, không phải về hiệu quả.
   - **Phiếu 2** (sau khi dùng thử; 120 người trả lời theo các bảng của báo cáo, báo cáo gọi là học
     sinh THPT nhưng không mô tả cách chọn mẫu; mỗi câu có từ 70 đến 120 người trả lời): ở câu chọn
     nhiều đáp án về điều SimLab đã hỗ trợ (Câu 10), 53/120 (44,2%) chọn "Hứng thú hơn khi học các
     môn khoa học" và 21/120 (17,5%) chọn "Chưa nhận thấy lợi ích rõ ràng". Câu 9 "Thay đổi cảm nhận
     so với trước trải nghiệm" được hỏi **sau** khi dùng; không có số đo trước trên chính các học
     sinh này.
   - Trong các câu của Phiếu 2 mà báo cáo trình bày, **không có câu nào về SimLab 3D** hay trò chơi;
     báo cáo không kèm toàn văn phiếu, không ghi ngày khảo sát hay phiên bản app đã dùng (phần lịch
     sử phiên bản của báo cáo dừng ở 0.7.1, 22/10/2026). SimLab 3D chỉ có trong app từ bản 0.8.1
     (phát hành 13/11/2026, `release-notes/versions.json`, `docs/GAME.md`). Vì vậy **không có số
     liệu khảo sát nào về trò chơi**.
3. **Hai nhóm người dùng:** báo cáo dự thi viết SimLab hỗ trợ học sinh THPT tự học; thư viện xếp bài theo mục lục SGK KNTT lớp 10–12 (`data/curriculum_kntt.json`, chờ giáo viên duyệt) và bài kiểm tra trong game chấm theo điểm từng câu của đề THPT. Luật của dự án (PROMPT_PHAN_2) chỉ mở phần AI cho người từ 18 tuổi (người dùng tự dùng khóa API của mình); người dưới 18 dùng mô phỏng, Science Studio và SimLab 3D, không có AI. Hai khảo sát là học sinh THPT; tài liệu này chỉ dùng chúng cho phần mô phỏng và trò chơi.
4. **Nội dung khoa học trong SimLab 3D đang chờ giáo viên duyệt** (`docs/DATA_REVIEW.md`: `GAME-1`
   cho 5 thí nghiệm vật lý đầu tiên và cách đọc số đo, `GAME-2` cho bản cập nhật 19/11/2026 với các
   thí nghiệm mới, `GAME-3` cho phần hướng dẫn về game của AI Teacher). Mô hình là mã tất định, nhưng
   công thức, đơn vị và câu chữ vẫn chờ giáo viên đối chiếu. **Ngân hàng 1.580 câu hỏi** và phần lớn
   ví dụ giải mẫu do trợ lý AI lập trình soạn nháp theo luật của game. Số trong câu hỏi và đáp số giải mẫu lấy từ mô hình; bước giải và phương án nào có biểu thức kiểm thì được máy so với mô hình khi nạp nội dung. Phần còn lại (câu khái niệm, số tra bảng, vài bước chỉ ghi công thức) không có máy kiểm, và câu chữ mới chỉ được chính trợ lý AI điều phối đọc lại (phần câu khái niệm của 948 câu đầu đọc hết, 632 câu thêm sau chỉ đọc theo mẫu); chưa giáo viên nào đọc (`game/docs/phase-y-report.md`; số đếm cụ thể ở `docs/KY_THUAT_SIMLAB3D_MOBILE.md`). Ngân hàng câu hỏi chưa có mục riêng trong `docs/DATA_REVIEW.md`.
5. **SimLab 3D có góc nhìn thứ nhất và hình ảnh khá thật**, trong khi nghiên cứu không ủng hộ hai
   điều này như lợi thế học tập (Clark và cộng sự, 2016; Mayer, 2019; trong Wouters và cộng sự, 2013,
   chỉ trò chơi hình giản lược hoặc chỉ có chữ mới hơn dạy thường). Lý do giữ: tạo cảm giác "vào
   phòng thí nghiệm" khi thiếu dụng cụ; mọi mức đồ họa cho cùng một kết quả thí nghiệm. Đây là giả
   thuyết cần kiểm, chưa phải ưu điểm đã chứng minh.
6. **Bằng chứng chung còn mỏng ở người lớn:** Wouters và cộng sự (2013) chỉ có 2 phép so sánh ở
   người trên 25 tuổi; nhóm gần SimLab nhất là sinh viên 18–24 tuổi (d = 0.23). Clark và cộng sự
   (2016) chỉ gồm học sinh, sinh viên, tuổi trung bình 12–13.
7. **Mức đã đọc khác nhau** (ghi ở cuối mỗi nguồn, mục 9): chỉ đọc tóm tắt: Bergsteiner 2010,
   Deterding 2011, Hanus & Fox 2015, Hmelo-Silver 2007, Lepper 1999, Malone 1981, Seaman 2008,
   Sweetser & Wyeth 2005, Sweller 1988; đọc một phần: Balci 2022, Kearney 2004, Kolb 1984, White &
   Gunstone 1992, sách của Gee; chỉ kiểm thông tin xuất bản: Abt 1970, Champagne 1980,
   Csikszentmihalyi 1990, Eisenberger 1999.
8. **Chỗ chưa khớp tìm ra khi viết tài liệu này** (chưa sửa; việc cần làm): câu đọc điểm được chia
   qua LAN (mục 5); ba huy hiệu "mở chủ đề", câu báo trước huy hiệu và nhãn "Đã học" (mục 5); SimLab 3D chưa có lời nhắc nghỉ; nhiệm vụ hướng
   dẫn từng bước mới có ở phòng Hóa học; POE trong app chưa hỏi lý do lúc dự đoán; 14 chủ đề vật lý
   (dạng module hoặc bài hướng dẫn) chưa có POE và thử thách; các phân tử trong thư viện, cơ chế phản ứng và tinh thể của Hóa học chỉ vẽ bằng 3D; máy không vẽ được 3D thì không có hình 2D thay thế.
9. **Kế hoạch đo thật** (chưa làm): theo mục 4.3 báo cáo của đội, hai lớp nguyên vẹn khối 10 hoặc
   11 (không chia ngẫu nhiên), một chủ đề Vật lý trong 3–4 tuần, bài kiểm tra trước và một bài tương
   đương sau. Hạn chế đã biết (báo cáo cũng nêu): hai lớp nguyên vẹn nên không tách được khác biệt giữa hai lớp khỏi ảnh hưởng của SimLab; cùng một giáo viên dạy cả hai nhóm nên có thể vô tình dạy khác đi; có hiệu ứng mới lạ. Nên mở rộng: nhiều lớp, chia ngẫu nhiên nếu được, nhiều buổi, thêm một nhánh đo riêng SimLab 3D, một nhóm sinh viên 18+ dùng bản có AI Teacher, theo dõi cả tác động tiêu cực. Nghiên cứu với học sinh dưới 18 tuổi cần nhà trường và phụ huynh đồng ý; đây là điểm người có chuyên môn phải xác nhận (`docs/LEGAL_COMPLIANCE.md`).

## 7. Câu hỏi giám khảo có thể hỏi

- **"Lý thuyết trò chơi các em dùng là gì, có phải Nash không?"** — Không. Là học qua trò chơi:
  thuyết tự quyết (Ryan & Deci), học qua trải nghiệm (Kolb), POE (White & Gunstone), nguyên tắc học
  của Gee, và tải nhận thức (Sweller) để biết khi nào cần hướng dẫn.
- **"Có bằng chứng trò chơi giúp học và tạo động lực không?"** — Giúp học: có, nhưng không lớn
  (Wouters và cộng sự, 2013: d = 0.29; Clark và cộng sự, 2016: ḡ = 0.33) và không còn ý nghĩa thống kê ở nghiên cứu phân nhóm ngẫu nhiên (d = 0.08) và ở vài nghiên cứu chất lượng cao nhất (ḡ = 0.02). Động lực: chưa có bằng chứng vững (d = 0.26, không có ý nghĩa). Vì vậy SimLab đặt cược
  vào thiết kế có bằng chứng tốt hơn: giàn giáo, phản hồi giải thích, tự giải thích. Khảo sát sau
  dùng thử có 44,2% chọn "Hứng thú hơn khi học các môn khoa học" và 17,5% chọn "Chưa nhận thấy lợi
  ích rõ ràng", nhưng đó là tự đánh giá và không có câu nào hỏi về game.
- **"Sao không có bảng xếp hạng, chuỗi ngày, điểm thưởng như nhiều ứng dụng học tập?"** — Luật A4.1
  của dự án cấm chuỗi ngày và bảng xếp hạng so sánh. Điểm thưởng thì chưa làm, và sau khi đối chiếu nghiên cứu đội đề xuất không thêm: phần thưởng hứa trước cho tham gia làm giảm hứng thú tự thân (Deci và cộng sự, 1999). Bảng xếp hạng có kết quả trái chiều: có nghiên cứu thấy động lực và điểm thi giảm (Hanus & Fox, 2015); Balci và cộng sự (2022) thấy cả huy hiệu lẫn bảng xếp hạng đều không làm điểm số tốt hơn, nên đội không coi huy hiệu là cách tăng điểm, chỉ là ghi nhận nhẹ. Chuỗi ngày gần với "mẫu thiết kế tối".
- **"Vậy sao game lại chấm điểm trên 10, và sao lại có huy hiệu?"** — Điểm là bài kiểm tra chấm theo điểm từng câu của đề THPT, quy về thang 10, để người học tự biết mình, kèm lời khuyên theo kỹ năng; không đổi được gì, không có giờ ép. Đội
  biết hai chỗ chưa ổn và đã ghi lại: câu thầy đọc điểm còn được người chơi gần đó nghe khi chơi LAN,
  và ba huy hiệu thưởng cho việc chỉ mở chủ đề, kèm một câu báo trước (mục 5).
- **"Thả học sinh vào phòng 3D tự do có phải học khám phá không hướng dẫn không?"** — Không hoàn toàn tự do: cả 79 thí nghiệm có các bước làm hiện trên màn hình khi ở phòng có bàn thí nghiệm; khi người chơi hỏi, thầy Quang giảng tại bàn và viết ví dụ giải mẫu (75 thí nghiệm); phòng Hóa học có 6 nhiệm vụ từng bước. Nhưng lời giảng và ví dụ chỉ có khi người chơi hỏi, chưa bắt buộc trước khi khám phá, mà người mới có thể không biết lúc nào cần hỏi (Kirschner và cộng sự, 2006). Phòng
  Vật lý và Sinh học chưa có nhiệm vụ từng bước: đây là chỗ cần làm thêm.
- **"Làm sao biết kết quả và câu hỏi trong game đúng?"** — Kết quả do mô hình số tất định tính, số đo
  không bị chỉnh; bảng kết quả đặt số đo cạnh số lý thuyết. Ngân hàng câu hỏi do trợ lý AI lập trình
  soạn nháp; số lấy từ mô hình, và phương án nào có biểu thức kiểm thì được máy so với mô hình. Câu khái niệm và câu chữ thì chưa có máy kiểm; nội dung khoa học vẫn đang chờ giáo viên duyệt (`GAME-1`, `GAME-2`), đội nói rõ điều này.
- **"3D có giúp học tốt hơn 2D không?"** — Các tổng quan không so sánh thẳng 3D với 2D; những yếu tố
  gần nhất (hình ảnh giống thật, góc nhìn thứ nhất, kính đắm chìm) không cho thấy lợi thế (Clark và
  cộng sự, 2016; Rutten và cộng sự, 2012). SimLab dùng 3D để **thấy** điều khó thấy (cấu trúc không
  gian, quá trình bên trong tế bào). Các bài 3D sinh học và vật lý có bản 2D (tự chuyển sang 2D trên
  máy yếu); các trình xem phân tử, cơ chế phản ứng và tinh thể của Hóa học hiện chỉ có 3D.
- **"POE trong app khác gì một câu trắc nghiệm?"** — Đáp án do máy tính tính từ chính mô phỏng trước
  và sau khi đổi; người học chọn dự đoán, cho chạy thật để xem kết quả, rồi được mời tự viết lời giải thích (ở tab Thử thách: không bắt buộc, không lưu, không gửi đi). Bản hiện tại chưa hỏi lý do lúc dự đoán và không khóa việc xem trước; bài Science Studio thì khóa dự đoán và bắt viết lời giải thích.
- **"AI chỉ cho người 18+, sao đề tài lại dành cho học sinh THPT?"** — Mô phỏng, Science Studio và SimLab 3D mở cho mọi người và xếp theo SGK KNTT lớp 10–12; đó là phần học sinh THPT dùng, và là phần hai khảo sát nói tới. Phần AI (AI Teacher, đọc đề) chỉ mở cho người từ 18 tuổi theo luật của dự án; học sinh dưới 18 vẫn học bằng mô phỏng, chỉ không có AI (mục 6, ý 3).
- **"Các em sẽ chứng minh hiệu quả thế nào?"** — Bắt đầu từ kế hoạch hai lớp có đối chứng ở báo cáo
  của đội, sau khi giáo viên duyệt nội dung; biết rõ hạn chế của hai lớp nguyên vẹn nên sẽ mở rộng ra
  nhiều lớp, nhiều buổi, đo riêng SimLab 3D (mục 6, ý 9).

## 8. Tóm tắt cho 1–2 slide

**Slide 1: Học qua trò chơi, có cơ sở**

- Học qua trò chơi ≠ lý thuyết trò chơi (Nash) ≠ trò chơi hóa (điểm, huy hiệu)
- SimLab 3D: phòng thí nghiệm ảo dạng trò chơi, làm thí nghiệm là cách chơi (79 thí nghiệm, 3 môn)
- Thuyết tự quyết: tự chọn thí nghiệm và mức độ, phản hồi đúng; POE: dự đoán → chạy thật → tự giải
  thích
- Có giàn giáo: các bước làm hiện tại bàn thí nghiệm; thầy Quang giảng tại bàn và viết ví dụ giải mẫu khi người chơi hỏi
- Số đo do mô hình tất định tính (không do AI), đặt cạnh lý thuyết; nội dung đang chờ giáo viên duyệt

**Slide 2: Trung thực với bằng chứng**

- Nghiên cứu: trò chơi giúp học ở mức không lớn (d = 0.29; ḡ = 0.33), gần như mất ở nghiên cứu phân nhóm ngẫu nhiên (d = 0.08); **chưa chắc** tăng động lực
- SimLab **không** có bảng xếp hạng, chuỗi ngày (luật thiết kế từ đầu) và điểm thưởng (chưa làm, đội đề xuất không thêm), khớp với nghiên cứu; có huy hiệu và điểm bài kiểm tra trên 10, đội đã ghi chỗ cần sửa; app nhắc nghỉ sau 45 phút (SimLab 3D chưa có)
- Khảo sát ban đầu 156 học sinh THPT (tự đánh giá): 54,5% thường xuyên hoặc rất thường xuyên "Khó hình dung hiện tượng không quan sát trực tiếp" — dấu hiệu về nhu cầu, chưa phải bằng chứng hiệu quả
- Chưa có nghiên cứu đối chứng; chưa có số liệu khảo sát nào về SimLab 3D
- Bước tiếp: thử nghiệm có đối chứng, nhiều buổi, sau khi giáo viên duyệt nội dung

## 9. Tài liệu tham khảo

Xếp theo APA 7 (tên tác giả, A–Z). Ghi chú trong ngoặc cuối mỗi mục: đội đã đọc tới đâu.

- Abt, C. C. (1970). _Serious games_. Viking Press. (Chỉ thông tin xuất bản; định nghĩa trích theo
  Djaouti và cộng sự, 2011.)
- Balci, S., Secaur, J. M., & Morris, B. J. (2022). Comparing the effectiveness of badges and
  leaderboards on academic performance and motivation of students in fully versus partially gamified
  online physics classes. _Education and Information Technologies, 27_(6), 8669–8704.
  https://doi.org/10.1007/s10639-022-10983-z (Tóm tắt và một phần toàn văn.)
- Bergsteiner, H., Avery, G. C., & Neumann, R. (2010). Kolb's experiential learning model: Critique
  from a modelling perspective. _Studies in Continuing Education, 32_(1), 29–46.
  https://doi.org/10.1080/01580370903534355 (Tóm tắt.)
- Champagne, A. B., Klopfer, L. E., & Anderson, J. H. (1980). Factors influencing the learning of
  classical mechanics. _American Journal of Physics, 48_(12), 1074–1079.
  https://doi.org/10.1119/1.12290 (Chỉ thông tin xuất bản; dẫn theo Kearney, 2004.)
- Clark, D. B., Tanner-Smith, E. E., & Killingsworth, S. S. (2016). Digital games, design, and
  learning: A systematic review and meta-analysis. _Review of Educational Research, 86_(1), 79–122.
  https://doi.org/10.3102/0034654315582065 (Toàn văn.)
- Csikszentmihalyi, M. (1990). _Flow: The psychology of optimal experience_. Harper & Row. (Chỉ thông
  tin xuất bản.)
- Deci, E. L., Koestner, R., & Ryan, R. M. (1999). A meta-analytic review of experiments examining
  the effects of extrinsic rewards on intrinsic motivation. _Psychological Bulletin, 125_(6),
  627–668. https://doi.org/10.1037/0033-2909.125.6.627 (Toàn văn.)
- Deterding, S., Dixon, D., Khaled, R., & Nacke, L. (2011). From game design elements to
  gamefulness: Defining "gamification". In _Proceedings of the 15th International Academic MindTrek
  Conference: Envisioning Future Media Environments_ (pp. 9–15). ACM.
  https://doi.org/10.1145/2181037.2181040 (Tóm tắt.)
- Djaouti, D., Alvarez, J., Jessel, J.-P., & Rampnoux, O. (2011). Origins of serious games. In M. Ma,
  A. Oikonomou, & L. C. Jain (Eds.), _Serious games and edutainment applications_ (pp. 25–43).
  Springer. https://doi.org/10.1007/978-1-4471-2161-9_3 (Toàn văn, bản tác giả trên HAL.)
- Eisenberger, R., Pierce, W. D., & Cameron, J. (1999). Effects of reward on intrinsic motivation—
  Negative, neutral, and positive: Comment on Deci, Koestner, and Ryan (1999). _Psychological
  Bulletin, 125_(6), 677–691. https://doi.org/10.1037/0033-2909.125.6.677 (Chỉ thông tin xuất bản.)
- Gee, J. P. (2003a). _What video games have to teach us about learning and literacy_. Palgrave
  Macmillan. (Đọc qua bản số hóa: danh sách nguyên tắc ở phụ lục và chú thích chương 3.)
- Gee, J. P. (2003b). What video games have to teach us about learning and literacy. _Computers in
  Entertainment, 1_(1), 20. https://doi.org/10.1145/950566.950595 (Toàn văn.)
- Hamari, J., Koivisto, J., & Sarsa, H. (2014). Does gamification work? — A literature review of
  empirical studies on gamification. In _Proceedings of the 47th Hawaii International Conference on
  System Sciences_ (pp. 3025–3034). IEEE. https://doi.org/10.1109/HICSS.2014.377 (Toàn văn.)
- Hanus, M. D., & Fox, J. (2015). Assessing the effects of gamification in the classroom: A
  longitudinal study on intrinsic motivation, social comparison, satisfaction, effort, and academic
  performance. _Computers & Education, 80_, 152–161. https://doi.org/10.1016/j.compedu.2014.08.019
  (Tóm tắt, qua bản hiển thị của các trang chỉ mục. Đính chính: _Computers & Education, 127_, 298,
  2018, https://doi.org/10.1016/j.compedu.2018.09.019; đội chưa đọc được nội dung đính chính.)
- Hmelo-Silver, C. E., Duncan, R. G., & Chinn, C. A. (2007). Scaffolding and achievement in
  problem-based and inquiry learning: A response to Kirschner, Sweller, and Clark (2006).
  _Educational Psychologist, 42_(2), 99–107. https://doi.org/10.1080/00461520701263368 (Tóm tắt.)
- Information Commissioner's Office. (2020). _Age appropriate design: A code of practice for online
  services_ (Standard 5: Detrimental use of data; Standard 13: Nudge techniques).
  https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/
  (Toàn văn trang web, đọc ngày 10/12/2026.)
- Kearney, M. (2004). Classroom use of multimedia-supported predict–observe–explain tasks in a social
  constructivist learning environment. _Research in Science Education, 34_(4), 427–453.
  https://doi.org/10.1007/s11165-004-8795-y (Đọc một phần, bản tác giả.)
- Kirschner, P. A., Sweller, J., & Clark, R. E. (2006). Why minimal guidance during instruction does
  not work: An analysis of the failure of constructivist, discovery, problem-based, experiential,
  and inquiry-based teaching. _Educational Psychologist, 41_(2), 75–86.
  https://doi.org/10.1207/s15326985ep4102_1 (Toàn văn.)
- Kolb, D. A. (1984). _Experiential learning: Experience as the source of learning and development_.
  Prentice-Hall. (Đọc qua bản số hóa chương 2: tr. 21, 38.)
- Lepper, M. R., Henderlong, J., & Gingras, I. (1999). Understanding the effects of extrinsic rewards
  on intrinsic motivation—Uses and abuses of meta-analysis: Comment on Deci, Koestner, and Ryan
  (1999). _Psychological Bulletin, 125_(6), 669–676. https://doi.org/10.1037/0033-2909.125.6.669
  (Tóm tắt.)
- Malone, T. W. (1981). Toward a theory of intrinsically motivating instruction. _Cognitive Science,
  5_(4), 333–369. https://doi.org/10.1207/s15516709cog0504_2 (Tóm tắt.)
- Mayer, R. E. (2019). Computer games in education. _Annual Review of Psychology, 70_, 531–549.
  https://doi.org/10.1146/annurev-psych-010418-102744 (Toàn văn, miễn phí trên trang Annual
  Reviews.)
- Plass, J. L., Homer, B. D., & Kinzer, C. K. (2015). Foundations of game-based learning.
  _Educational Psychologist, 50_(4), 258–283. https://doi.org/10.1080/00461520.2015.1122533 (Toàn
  văn.)
- Rutten, N., van Joolingen, W. R., & van der Veen, J. T. (2012). The learning effects of computer
  simulations in science education. _Computers & Education, 58_(1), 136–153.
  https://doi.org/10.1016/j.compedu.2011.07.017 (Toàn văn qua bản in lại trong luận án của Rutten,
  2014, chương 2, kho Đại học Twente.)
- Ryan, R. M., & Deci, E. L. (2000). Self-determination theory and the facilitation of intrinsic
  motivation, social development, and well-being. _American Psychologist, 55_(1), 68–78.
  https://doi.org/10.1037/0003-066X.55.1.68 (Toàn văn.)
- Ryan, R. M., Rigby, C. S., & Przybylski, A. (2006). The motivational pull of video games: A
  self-determination theory approach. _Motivation and Emotion, 30_(4), 344–360.
  https://doi.org/10.1007/s11031-006-9051-8 (Toàn văn.)
- Sailer, M., & Homner, L. (2020). The gamification of learning: A meta-analysis. _Educational
  Psychology Review, 32_(1), 77–112. https://doi.org/10.1007/s10648-019-09498-w (Toàn văn.)
- Seaman, J. (2008). Experience, reflect, critique: The end of the "learning cycles" era. _Journal of
  Experiential Education, 31_(1), 3–18. https://doi.org/10.1177/105382590803100103 (Tóm tắt.)
- Sweetser, P., & Wyeth, P. (2005). GameFlow: A model for evaluating player enjoyment in games.
  _Computers in Entertainment, 3_(3), Article 3. https://doi.org/10.1145/1077246.1077253 (Tóm tắt.)
- Sweller, J. (1988). Cognitive load during problem solving: Effects on learning. _Cognitive
  Science, 12_(2), 257–285. https://doi.org/10.1207/s15516709cog1202_4 (Tóm tắt.)
- White, R. T., & Gunstone, R. F. (1992). _Probing understanding_. Falmer Press. (Đọc qua bản số hóa:
  chương 3, tr. 44.)
- Wouters, P., van Nimwegen, C., van Oostendorp, H., & van der Spek, E. D. (2013). A meta-analysis
  of the cognitive and motivational effects of serious games. _Journal of Educational Psychology,
  105_(2), 249–265. https://doi.org/10.1037/a0031311 (Toàn văn.)
- Zagal, J. P., Björk, S., & Lewis, C. (2013). Dark patterns in the design of games. In G. N.
  Yannakakis, E. Aarseth, K. Jørgensen, & J. C. Lester (Eds.), _Proceedings of the 8th International
  Conference on the Foundations of Digital Games (FDG 2013)_ (pp. 39–46). Society for the
  Advancement of the Science of Digital Games.
  http://www.fdg2013.org/program/papers/paper06_zagal_etal.pdf (Toàn văn.)
