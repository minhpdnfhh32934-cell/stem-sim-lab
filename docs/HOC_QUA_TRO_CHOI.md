# Học qua trò chơi trong SimLab: cơ sở lý thuyết, bằng chứng và cách áp dụng

Tài liệu cho đội FPT Nova-Simlab trả lời ban giám khảo về **sư phạm** (10/12/2026). "Lý thuyết trò
chơi" ở đây là **học qua trò chơi** (game-based learning: dùng trò chơi trong học tập), **không
phải** lý thuyết trò chơi của toán học (cân bằng Nash, chiến lược tối ưu).

Đọc cùng hai tài liệu khác:

- `docs/KIEN_TRUC_SO_SANH.md`: vì sao mọi con số trong SimLab do mã tính, AI chỉ đọc đề và giải
  thích. Tài liệu này dựa vào luật đó (mục 4, dòng "Phản hồi phải đúng").
- `docs/KY_THUAT_SIMLAB3D_MOBILE.md`: phần kỹ thuật của SimLab 3D và bản Android. Tài liệu này
  không nhắc lại phần đó.

**Cách đọc số liệu:** hệ số trong các nghiên cứu được chép **nguyên văn** như bài báo in (dấu chấm
thập phân kiểu tiếng Anh, ví dụ d = 0.29). Cột "Đã đọc" cho biết nhóm đã đọc toàn văn hay chỉ phần
tóm tắt; mọi nguồn đã được kiểm là có thật qua DOI, trang nhà xuất bản hoặc hồ sơ thư viện (mục 9). Số liệu về
SimLab chỉ lấy từ kho mã; số liệu khảo sát lấy từ báo cáo của đội (mục 6).

## 1. Ba khái niệm hay bị nhầm

| Khái niệm                                  | Nghĩa (theo nguồn)                                                                                                                                                                                                                                         | Ví dụ dễ hiểu                                                      |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Học qua trò chơi** (game-based learning) | Chơi một trò chơi có **kết quả học tập xác định** ("a type of game play with defined learning outcomes", Plass, Homer & Kinzer, 2015, tr. 259)                                                                                                             | Thiết kế lại bài tập thành trò chơi có luật, có thử thách          |
| **Trò chơi nghiêm túc** (serious game)     | Trò chơi có "mục đích giáo dục rõ ràng, được suy nghĩ kỹ" và không làm ra chủ yếu để giải trí; nhưng điều đó "không có nghĩa là trò chơi nghiêm túc không, hoặc không nên, vui" (Abt, 1970, trích theo Djaouti và cộng sự, 2011)                           | Trò chơi mô phỏng phòng thí nghiệm, trò chơi huấn luyện            |
| **Trò chơi hóa** (gamification)            | "Dùng các yếu tố thiết kế trò chơi trong bối cảnh không phải trò chơi" ("the use of game design elements in non-game contexts", Deterding và cộng sự, 2011). Plass và cộng sự (2015) thêm: thường là gắn hệ thống phần thưởng vào một việc sẵn có, dễ chán | Cho điểm, sao, huy hiệu, bảng xếp hạng khi làm xong bài tập có sẵn |

Plass và cộng sự (2015, tr. 259) phân biệt bằng ví dụ bài tập toán: trò chơi hóa là "cho điểm và
sao" khi làm xong bài cũ; học qua trò chơi là **thiết kế lại chính hoạt động** với xung đột và luật
chơi. Hai cách có thể cùng có điểm và sao; khác nhau ở chỗ cái vui nằm trong hoạt động hay dán bên
ngoài.

**SimLab nằm ở đâu:**

- **SimLab 3D** là trò chơi nghiêm túc, theo kiểu học qua trò chơi: hành động chơi **chính là** làm
  thí nghiệm (chuẩn bị, đo, so với lý thuyết, làm bài kiểm tra của thầy Quang).
- **"Thử thách nhỏ"** trong Virtual Lab và **Dự đoán – Quan sát – Giải thích** (Predict–Observe–
  Explain, POE) là hoạt động học có mục tiêu, thử lại và phản hồi, nhưng không có điểm. POE là một
  phương pháp dạy học (mục 2.6), không phải trò chơi.
- Yếu tố trò chơi hóa duy nhất trong app là **huy hiệu** (6 loại, chỉ lưu trên máy) và hiệu ứng
  chúc mừng ngắn (mục 5). SimLab không có điểm, chuỗi ngày hay bảng xếp hạng.

## 2. Cơ sở lý thuyết

Mỗi lý thuyết: nói gì, nghĩa gì cho SimLab, và giới hạn của nó. Cách SimLab làm theo nằm ở mục 4.

### 2.1. Thuyết tự quyết (Self-Determination Theory)

- **Nói gì:** con người có ba nhu cầu tâm lý: **năng lực** (competence), **tự chủ** (autonomy) và
  **gắn kết** (relatedness). Được đáp ứng thì động lực tự thân tăng (Ryan & Deci, 2000). Thử thách
  vừa sức, phản hồi giúp thấy mình tiến bộ và không bị đánh giá hạ thấp làm tăng động lực tự thân
  (tr. 70); nhưng năng lực chỉ giúp khi đi cùng cảm giác tự chủ. Ngược lại, phần thưởng vật chất
  được hứa trước, đe dọa, hạn chót, đánh giá gây áp lực và mục tiêu áp đặt làm giảm động lực tự thân
  (tr. 70).
- **Với trò chơi:** Ryan, Rigby & Przybylski (2006), bốn nghiên cứu: cảm giác tự chủ và năng lực
  trong game gắn với mức thích chơi; điều khiển dễ hiểu làm tăng cảm giác năng lực.
- **Nghĩa cho SimLab:** cho chọn thí nghiệm và thứ tự; thử thách vừa sức; phản hồi nói rõ đúng sai
  và vì sao; không đếm ngược, không ép.
- **Giới hạn:** bài năm 2000 là bài tổng quan của chính người lập thuyết, không có số liệu mới. Các
  nghiên cứu năm 2006 nhỏ (89, 50, 58 sinh viên; nghiên cứu 4 khảo sát trực tuyến 730 người chơi),
  đo **mức thích chơi**, không đo việc học.

### 2.2. Phần thưởng bên ngoài có thể làm giảm hứng thú tự thân

- **Nói gì:** phân tích gộp 128 thí nghiệm (Deci, Koestner & Ryan, 1999). Nguyên văn tóm tắt:
  phần thưởng cho việc tham gia, cho việc làm xong và cho kết quả tốt "significantly undermined
  free-choice intrinsic motivation (d = -0.40, -0.36, and -0.28, respectively)". Còn **lời khen
  cụ thể** (positive feedback) "enhanced both free-choice behavior (d = 0.33) and self-reported
  interest (d = 0.31)". Với sinh viên đại học, lời khen có d = 0.43; với trẻ em thì không có ý
  nghĩa thống kê (d = 0.11).
- **Nghĩa cho SimLab:** không phát điểm hay quà chỉ vì mở hoặc làm xong một thí nghiệm; phản hồi
  nên là thông tin (đúng chỗ nào, cần học gì), không phải "tiền công".
- **Giới hạn:** tác giả là người lập thuyết; cùng số tạp chí có hai bài phản biện (Eisenberger,
  Pierce & Cameron, 1999; Lepper, Henderlong & Gingras, 1999). Đây là thí nghiệm ngắn trong phòng
  thí nghiệm với việc vốn đã thú vị, không phải dùng game lâu dài trong lớp. Phần thưởng bất ngờ
  không có tác động.

### 2.3. Điều gì làm việc học tự thân hấp dẫn (Malone, 1981)

- **Nói gì:** từ các nghiên cứu về điều làm trò chơi máy tính vui, Malone đề xuất ba nhóm: **thử
  thách** (mục tiêu có kết quả không chắc chắn), **tưởng tượng** (tốt nhất là tưởng tượng gắn chặt
  với chính kỹ năng cần học) và **tò mò** (làm người học thấy hiểu biết của mình còn thiếu, mâu
  thuẫn).
- **Nghĩa cho SimLab:** kỹ năng khoa học phải là hành động chơi; kết quả thí nghiệm nên làm người
  học bất ngờ so với dự đoán (khớp với POE).
- **Giới hạn:** nhóm chỉ đọc phần tóm tắt; yếu tố thứ tư "kiểm soát" là của bài sau (Malone &
  Lepper, 1987), không phải bài 1981. Nghiên cứu làm với trẻ em đầu thập niên 1980.

### 2.4. Dòng chảy (flow)

- **Nói gì:** Csikszentmihalyi (1990) mô tả trạng thái say mê hoàn toàn vào việc đang làm. Sweetser
  & Wyeth (2005) đưa ý này vào trò chơi thành mô hình GameFlow tám yếu tố: tập trung, thử thách, kỹ
  năng, kiểm soát, mục tiêu rõ, phản hồi, nhập tâm, tương tác xã hội.
- **Nghĩa cho SimLab:** mỗi thí nghiệm có mục tiêu rõ, phản hồi ngay, độ khó theo trình độ; tám
  yếu tố dùng làm danh sách tự rà khi thiết kế.
- **Giới hạn:** nhóm chưa đọc sách gốc của Csikszentmihalyi, nên không trích điều kiện cụ thể từ
  sách. GameFlow chỉ được kiểm bằng chuyên gia đánh giá hai trò chơi chiến thuật, không có dữ liệu
  người chơi và không đo việc học.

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
  người học **dự đoán** kết quả và nêu lý do, **mô tả** điều thấy, rồi **giải quyết mâu thuẫn**
  giữa dự đoán và quan sát. POE hay được dùng trong lớp học theo hướng kiến tạo xã hội, kể cả với
  video và máy tính (Kearney, 2004).
- **Nghĩa cho SimLab:** khóa dự đoán trước khi chạy; kết quả do máy tính đúng; người học tự viết lời
  giải thích.
- **Giới hạn:** White & Gunstone là người mô tả và đặt tên POE, không phải người nghĩ ra: theo
  Kearney (2004), cách làm này bắt đầu ở Đại học Pittsburgh với tên DOE (Champagne, Klopfer &
  Anderson, 1980). Sách là sách về cách thăm dò, không có số đo hiệu quả.

### 2.7. Nguyên tắc học trong trò chơi tốt (Gee, 2003)

Sách của Gee liệt kê 36 nguyên tắc học (phụ lục). Bốn nguyên tắc gần SimLab nhất (tên chép nguyên
văn):

| Nguyên tắc                                                    | Nói gì                                                                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 6. "Psychosocial Moratorium" Principle                        | Người học dám thử vì hậu quả ngoài đời được giảm nhẹ (khái niệm gốc của Erikson)                       |
| 14. "Regime of Competence" Principle                          | Luôn ở sát mép năng lực: thấy khó nhưng "không phải không làm được" (Gee dựa vào diSessa)              |
| 15. Probing Principle                                         | Học là vòng: thử tác động lên thế giới → suy ngẫm → đặt giả thuyết → thử lại → chấp nhận hoặc nghĩ lại |
| 27. Explicit Information On-Demand and Just-in-Time Principle | Thông tin được đưa khi người học cần, đúng lúc cần                                                     |

- **Giới hạn:** đây là lập luận của tác giả từ trải nghiệm chơi và khoa học nhận thức, không phải
  thực nghiệm có đối chứng. Bài báo cùng tên (Gee, 2003, Computers in Entertainment) là bài tóm tắt
  ngắn, không dùng các tên nguyên tắc trên; tên nguyên tắc phải dẫn từ sách.

### 2.8. Tải nhận thức và mức hướng dẫn

- **Nói gì:** bộ nhớ làm việc có hạn; người mới giải bài bằng cách mò (phân tích mục tiêu – phương
  tiện) tốn nhiều sức nên khó hình thành "lược đồ" kiến thức (Sweller, 1988). Kirschner, Sweller &
  Clark (2006) lập luận rằng với người mới và người học trung bình, dạy có hướng dẫn mạnh hiệu quả
  hơn để tự khám phá gần như không hướng dẫn; khi người học đã giỏi thì bớt hướng dẫn được.
- **Nghĩa cho SimLab:** một phòng thí nghiệm 3D tự do là **chưa đủ** cho người mới. Cần nhiệm vụ có
  bước, gợi ý từng bước, ví dụ giải mẫu, chế độ Cơ bản ít thông số.
- **Giới hạn:** bài 2006 là bài tổng quan có tranh cãi: Hmelo-Silver, Duncan & Chinn (2007) phản
  bác rằng học theo vấn đề và học khám phá có giàn giáo (scaffolding) không phải là "không hướng dẫn".
  Hai bên thật ra cùng đồng ý một điều SimLab dùng: **khám phá phải có giàn giáo**.

## 3. Bằng chứng nghiên cứu: trò chơi có giúp học tốt hơn không?

### 3.1. Các phân tích gộp chính

| Nghiên cứu                                                    | So sánh                                                                         | Kết quả (nguyên văn)                                                                                                                                                                    | Điều cần nói kèm                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wouters và cộng sự (2013), 39 nghiên cứu                      | Trò chơi nghiêm túc với dạy thông thường                                        | "more effective in terms of learning (d = 0.29, p < .01) and retention (d = 0.36, p < .01), but they were not more motivating (d = 0.26, p > .05)"; học: k = 77 phép so sánh, N = 5,547 | **Không** tạo thêm động lực có ý nghĩa thống kê. Nghiên cứu có phân nhóm ngẫu nhiên và chỉ chơi một buổi: không hơn dạy thường. Hiệu quả cao hơn khi kết hợp với cách dạy khác, chơi nhiều buổi, chơi theo nhóm, hình ảnh giản lược. Người lớn trên 25 tuổi: không thấy ưu thế |
| Clark, Tanner-Smith & Killingsworth (2016), 69 mẫu nghiên cứu | Trò chơi số với không dùng trò chơi; trò chơi thiết kế thêm với bản gốc         | Có/không trò chơi: ḡ = 0.33, 95% CI [0.19, 0.48], k = 57, n = 209. Thiết kế thêm: ḡ = 0.34, 95% CI [0.17, 0.51], k = 20, n = 40                                                         | Chơi một buổi kém hơn nhiều buổi; giàn giáo do giáo viên tốt hơn chỉ báo đúng/sai/điểm. Hình ảnh thật: ḡ = −0.01; góc nhìn thứ nhất: ḡ = 0.12 (cả hai không có ý nghĩa). Chỉ giữ nghiên cứu chất lượng cao nhất (2–4 nghiên cứu) thì hiệu quả không còn ý nghĩa                |
| Sailer & Homner (2020), 40 thí nghiệm                         | Trò chơi hóa (điểm, huy hiệu, bảng xếp hạng, cốt truyện) với không trò chơi hóa | Nhận thức g = .49, 95% CI [0.30, 0.69]; động lực g = .36, 95% CI [0.18, 0.54]; hành vi g = .25, 95% CI [0.04, 0.46]                                                                     | Chỉ hiệu quả **nhận thức** còn vững ở nghiên cứu chặt chẽ (g = .42). Động lực (g = .22, p = .20) và hành vi (g = .27, p = .22) không còn ý nghĩa. Cạnh tranh kèm hợp tác tốt hơn chỉ cạnh tranh                                                                                |

Ba nguồn tổng quan khác:

- **Mayer (2019):** chia nghiên cứu thành ba loại: "giá trị gia tăng" (cùng một trò chơi, thêm một
  tính năng), "hệ quả nhận thức" và "so sánh phương tiện". Nghiên cứu giá trị gia tăng gợi ý năm
  tính năng: **giọng nói thay chữ trên màn hình** (modality), **lời lẽ thân mật** (personalization),
  **học trước khái niệm chính** (pretraining), **hướng dẫn** (coaching) và **tự giải thích**
  (self-explanation). So sánh phương tiện cho thấy triển vọng ở khoa học, toán và ngoại ngữ. Mayer
  kêu gọi kiểm các lời hứa về trò chơi bằng nghiên cứu nghiêm ngặt.
- **Rutten, van Joolingen & van der Veen (2012):** tổng quan 51 công bố về **mô phỏng máy tính**
  trong dạy khoa học (người học 12–20 tuổi). Mô phỏng thay thế hoặc bổ sung tốt cho bài giảng và
  chuẩn bị trước giờ thực hành. Nhưng: "no study found a big effect for immersion as such" (không
  nghiên cứu nào thấy hiệu quả lớn của riêng sự nhập vai 3D), và chỉ hai nghiên cứu tập trung vào
  trò chơi. Đây không phải phân tích gộp: con số "up to 1.5" là giá trị lớn nhất, không phải trung
  bình.
- **Hamari, Koivisto & Sarsa (2014):** tổng quan 24 nghiên cứu thực nghiệm về trò chơi hóa: có tác
  động tích cực nhưng phụ thuộc mạnh vào bối cảnh và người dùng; "Only two studies found all of the
  tests positive"; nhiều nghiên cứu ngắn nên có thể chỉ là hiệu ứng mới lạ.

### 3.2. Kết quả trái chiều về huy hiệu và bảng xếp hạng

- **Hanus & Fox (2015):** một học kỳ, hai lớp đại học, lớp có bảng xếp hạng và huy hiệu cho thấy
  động lực, sự hài lòng giảm dần theo thời gian và điểm thi cuối kỳ thấp hơn, thông qua động lực
  tự thân giảm. Đây là một nghiên cứu bán thực nghiệm, không phân nhóm ngẫu nhiên.
- **Balci, Secaur & Morris (2022):** hai thí nghiệm trong lớp vật lí trực tuyến (N = 102 và N = 88):
  huy hiệu và bảng xếp hạng "did not affect participants' academic performance", và (trái với Hanus
  & Fox) không làm giảm động lực.
- **Plass và cộng sự (2015, tr. 276):** bảng xếp hạng chỉ ghi điểm có thể khiến người chơi nghĩ "I'll
  never be able to get to that level!" và thấy cô đơn; tác giả khuyên nếu có bảng thì nên cho thấy
  **sự tiến bộ của chính mình** theo thời gian.

### 3.3. Kết luận trung thực cho SimLab

1. Trò chơi và mô phỏng **có thể** giúp học, với hiệu quả **nhỏ đến vừa**, rất phụ thuộc vào thiết
   kế. Thiết kế quan trọng hơn bản thân "trò chơi".
2. **Không có bằng chứng** rằng trò chơi tự nó làm người học có động lực hơn dạy thường (Wouters
   2013; Sailer & Homner 2020 ở nghiên cứu chặt chẽ). SimLab không hứa điều đó.
3. **Không có bằng chứng** rằng 3D, nhập vai, hình ảnh giống thật hay góc nhìn thứ nhất tự làm học
   tốt hơn (Clark 2016; Rutten 2012). 3D của SimLab có lý do khác: thấy được thứ mắt thường không
   thấy (mục 4) và thay phòng thí nghiệm thật khi trường thiếu dụng cụ (mục 6, khảo sát).
4. Những thứ có bằng chứng tốt hơn: **giàn giáo và hướng dẫn**, **nhiều buổi**, **kết hợp với dạy
   học khác**, **tự giải thích**, **hợp tác thay vì chỉ cạnh tranh**. Mục 4 cho thấy SimLab làm
   những điều này ở đâu.

## 4. SimLab áp dụng từng nguyên tắc ra sao

Mọi tính năng dưới đây đều có trong mã (đường dẫn tính từ gốc kho). SimLab 3D có 79 thí nghiệm
(37 Vật lí, 21 Hóa học, 21 Sinh học; mỗi thí nghiệm một tệp trong `game/src/content/experiments/`)
và 79 ngân hàng câu hỏi, tổng 1580 câu (`game/src/content/questions/`, `data/game_guide.json`).

| Nguyên tắc (nguồn)                                                                   | SimLab làm gì                                                                                                                                                                                                                                               | Ở đâu trong mã                                                                                                                       |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Hành động chơi chính là kỹ năng cần học (Malone 1981; Plass 2015)                    | Trong SimLab 3D, người chơi chuẩn bị (năm bước vào phòng sạch), đi tới phòng Vật lí, Hóa học, Sinh học và tự làm thí nghiệm ở bàn thí nghiệm                                                                                                                | `game/src/content/rooms.json`, `procedures.json`, `experiments/`                                                                     |
| Phản hồi phải đúng (luật cao nhất; Ryan & Deci 2000: phản hồi về năng lực)           | Kết quả thí nghiệm trong game do mô hình số tất định tính, số đo không bị chỉnh hay bịa; trong app, mọi số do mã tính và kiểm chéo (`docs/KIEN_TRUC_SO_SANH.md`)                                                                                            | `game/src/simulation/models/`, `game/CLAUDE.md`                                                                                      |
| Phản hồi thông tin, không phải phần thưởng (Deci 1999; Ryan & Deci 2000)             | Bảng kết quả đặt **số đo cạnh số lý thuyết** và sai số tương đối; báo độ không chắc chắn do vạch chia u = d/√12; khớp đường thẳng qua các lần đo. "Kiểm tra đáp án" chỉ nói đúng hay chưa đúng, không lộ đáp án                                             | `game/src/platform/ui/ResultsPanel.ts`, `results.ts`, `game/src/simulation/measurement.ts`, `fit.ts`                                 |
| Vòng trải nghiệm, vòng thăm dò (Kolb 1984; Gee 2003, nguyên tắc 15)                  | Làm thí nghiệm → xem số đo, đồ thị → so sánh tối đa 4 lần chạy của chính mình → đổi thông số chạy lại. Science Studio: Dự đoán → Thao tác → Quan sát → Giải thích → Kết luận → Báo cáo                                                                      | `game/src/platform/ui/results.ts`, `src/studio/scenario.ts` (`FLOW_STEPS`)                                                           |
| POE (White & Gunstone 1992; Malone 1981: tò mò)                                      | Mỗi chủ đề vật lí có một câu dự đoán "nếu nhân X lên k lần thì Y thế nào?"; đáp án đúng do `solve()` tính trước và sau khi đổi, không gõ tay. Lời giải thích người học tự viết, **không lưu, không gửi đi**. Lần dự đoán đầu được giữ, thử lại không ghi đè | `src/learn/poe.ts`, `src/learn/ChallengePanel.tsx`, `src/learn/progressStore.ts`                                                     |
| Thử thách vừa sức (Ryan & Deci 2000; Gee 2003, nguyên tắc 14)                        | 32 "Thử thách nhỏ" (đạt một giá trị, hoặc tìm cực đại), kiểm bằng chính `solve()` của bài; test chứng minh mỗi thử thách giải được trong khoảng thanh trượt với g = 9,81; 9,8 và 10                                                                         | `src/learn/challenges.ts`, `src/learn/challenges.test.ts`                                                                            |
| Giàn giáo, giảm tải nhận thức (Sweller 1988; Kirschner 2006; Clark 2016)             | Gợi ý từng bước (Gợi ý 1, 2… rồi Lời giải đầy đủ); chế độ Cơ bản chỉ hiện 5 thông số đầu; 6 nhiệm vụ hướng dẫn từng bước trong phòng Hóa học của game; thầy Quang viết **ví dụ giải mẫu** lên bảng, mỗi bước kiểm với dự đoán của mô hình                   | `src/app/sim/SolutionPanel.tsx`, `src/app/sim/basicParams.ts`, `game/src/content/tasks.json`, `game/src/simulation/workedExample.ts` |
| Thông tin đúng lúc cần (Gee 2003, nguyên tắc 27; Mayer 2019: coaching)               | Thầy Quang đi theo người chơi tới bàn thí nghiệm và giảng ngay tại đó (thí nghiệm trong một câu, từng bộ phận, nguyên lý từng bước); AI Teacher trả lời câu hỏi về game từ "Hướng dẫn SimLab 3D" sinh từ dữ liệu game                                       | `game/src/gameplay/npc/NpcSystem.ts`, `data/game_guide.json`, `src/teacher/chat/gameGuide.ts`                                        |
| Dám thử, sai không bị phạt (Gee 2003, nguyên tắc 6)                                  | Bài kiểm tra của thầy Quang **không giới hạn thời gian**, sửa đáp án được tới khi nộp; thí nghiệm chạy lại thoải mái; chập mạch, cháy trong game chỉ là tình huống minh họa, không gây hại thật (không phải quy trình an toàn được chứng nhận)              | `game/src/gameplay/papers/PaperSystem.ts`                                                                                            |
| Phản hồi chỉ ra chỗ cần học (Ryan & Deci 2000; Mayer 2019)                           | Bài đã chấm thống kê theo từng kỹ năng (đúng bao nhiêu câu) và hiện **lời khuyên cách học** cho mỗi kỹ năng còn hổng                                                                                                                                        | `game/src/platform/ui/PaperView.ts`, `game/src/content/questions/`                                                                   |
| Tự chủ (Ryan & Deci 2000)                                                            | Tự chọn phòng, thí nghiệm, thứ tự; tự chọn thí nghiệm, số câu (tối đa 40), dạng câu và mức độ cho bài kiểm tra; trong app tự chọn chủ đề, Cơ bản / Nâng cao                                                                                                 | `game/src/gameplay/papers/PaperSystem.ts`, `src/app/layout/LeftSidebar.tsx`                                                          |
| Gắn kết, hợp tác không xếp hạng (Ryan & Deci 2000; Clark 2016; Sailer & Homner 2020) | Chơi chung qua mạng LAN: thấy nhau di chuyển, nhắn tin (qua bộ lọc nội dung). Không có tin nhắn nào mang điểm hay tiến độ, nên không có so sánh giữa người chơi                                                                                             | `game/src/multiplayer/protocol.ts`, `docs/GAME.md` ("Chơi chung qua LAN")                                                            |
| Bằng chứng có nguồn gốc (tự giải thích, Mayer 2019)                                  | Science Studio ghi riêng nguồn của từng bằng chứng: máy tính, người học, AI; chỉ bản ghi của máy tính được chứa số đo. Người học tự viết phần giải thích và kết luận                                                                                        | `src/studio/session.ts`, `src/studio/flow/types.ts`                                                                                  |
| Trung thực về mô hình (luật cao nhất)                                                | Thẻ Khoa học ghi mô hình, giả định, độ tin cậy; khi người học can thiệp bằng chuột thì hạ độ tin cậy và ghi "Đã có can thiệp — kết quả là mô phỏng số."                                                                                                     | `src/science-card/types.ts` (`withIntervention`)                                                                                     |
| Nghỉ ngơi lành mạnh (A4; ICO 2020, chuẩn 5 và 13)                                    | Sau khoảng 45 phút dùng liên tục, một lời nhắc nghỉ mắt nhẹ, không chặn màn hình (5 phút không dùng thì đếm lại)                                                                                                                                            | `src/learn/breakReminder.ts`, `src/learn/useBreakReminder.ts`                                                                        |

## 5. Những điều SimLab cố ý không làm

Luật thiết kế của dự án (PROMPT_PHAN_2, mục A4.1), nguyên văn: "**Không dùng** chuỗi ngày (streak)
gây áp lực, bảng xếp hạng so sánh, thông báo dồn dập hay cơ chế gây nghiện. Nhắc nghỉ mắt sau ~45
phút liên tục." `CLAUDE.md` nhắc lại luật này.

| SimLab không làm                                          | Vì sao                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Điểm hay phần thưởng cho việc mở, tham gia, làm xong      | Phần thưởng hứa trước cho tham gia và cho làm xong làm giảm động lực tự thân (Deci, Koestner & Ryan, 1999: d = -0.40 và -0.36); lời khen cụ thể thì giúp (d = 0.33)                                                                                                                                                |
| Bảng xếp hạng so sánh người học                           | Kết quả trái chiều: có nghiên cứu thấy giảm động lực và điểm thi (Hanus & Fox, 2015), có nghiên cứu thấy không có tác dụng gì (Balci và cộng sự, 2022). Bảng chỉ ghi điểm có thể làm người học nản (Plass và cộng sự, 2015). Cạnh tranh chỉ cho lợi rõ khi đi cùng hợp tác (Sailer & Homner, 2020)                 |
| Cạnh tranh một chọi một                                   | Chơi cạnh tranh từng người cho hiệu quả thấp hơn chơi không cạnh tranh hoặc cạnh tranh theo đội có hợp tác (Clark 2016; Sailer & Homner 2020)                                                                                                                                                                      |
| Chuỗi ngày (streak), quà đăng nhập hằng ngày              | Zagal, Björk & Lewis (2013) gọi việc bắt người chơi chơi theo giờ do game đặt ("Playing by Appointment") và cày lặp lại ("Grinding") là mẫu thiết kế tối (dark pattern). Bài không dùng chữ "streak"; xếp streak vào "Playing by Appointment" là suy luận của nhóm                                                 |
| Thưởng theo thời gian dùng, cơ chế kéo dài thời gian dùng | Bộ quy tắc thiết kế cho trẻ em của Vương quốc Anh (ICO, 2020, chuẩn 5) nêu các tính năng "dính" như vòng thưởng, thông báo, tự phát tiếp; khuyên cho người dùng tự chọn và có nút tạm dừng không mất tiến độ. SimLab dành cho người 18+ và ở Việt Nam, nên đây là **chuẩn tham khảo**, không phải nghĩa vụ pháp lý |
| Đếm ngược thời gian khi làm bài                           | Hạn chót và đánh giá gây áp lực làm giảm động lực tự thân (Ryan & Deci, 2000, tr. 70)                                                                                                                                                                                                                              |

**Những thứ giống trò chơi mà SimLab có (nói thẳng để giám khảo không bắt lỗi):**

- **Bài kiểm tra trong SimLab 3D có điểm trên thang 10**, chấm theo cách tính điểm THPT 2025 (0,25
  điểm mỗi câu trắc nghiệm; câu đúng/sai được 0,1 / 0,25 / 0,5 / 1 khi đúng 1 / 2 / 3 / 4 ý). Điểm
  chỉ lưu trong bản lưu của chính người chơi, không gửi qua LAN, không so với ai, và luôn kèm thống
  kê theo kỹ năng cùng lời khuyên cách học. Đây là phản hồi kiểu bài kiểm tra ở trường, không phải
  điểm thưởng (`game/src/simulation/paper.ts`, `game/src/gameplay/papers/PaperSystem.ts`).
- **Huy hiệu trong app: 6 loại** (mở chủ đề đầu tiên, mở 10 chủ đề, có chủ đề ở cả ba môn, dự đoán
  ở 5 chủ đề, xong một thử thách, xong mọi thử thách của một chương). Mã ghi chúng "reward trying
  and finishing, never speed or rank"; chỉ lưu trên máy (`src/learn/progress.ts`,
  `src/app/learner/Badges.tsx`). Huy hiệu dự đoán tính cả dự đoán sai ("đúng hay sai đều đáng
  giá"). Hai huy hiệu đầu thưởng cho việc **mở** chủ đề, gần với loại "phần thưởng cho tham gia"
  trong mục 2.2; nhưng huy hiệu là biểu tượng, không phải phần thưởng vật chất. Nên đánh giá lại khi
  có dữ liệu (mục 6).
- **Hiệu ứng chúc mừng** (`src/ui/Celebrate.tsx`): một vòng sáng dưới một giây, "no sound, no
  score", chỉ khi dự đoán đúng hoặc xong một thử thách.
- **Tiến độ:** thư viện đánh dấu chủ đề đã học; game có "Bảng Tiến độ học tập" ở Sảnh (đã làm bao
  nhiêu thí nghiệm, chủ đề). Đều là tiến độ của chính mình, lưu trên máy.
- **XP, cấp độ, thành tích:** **không có.** Chỉ còn một dòng chú thích kế hoạch cũ trong
  `game/src/gameplay/ProgressionSystem.ts`; nếu có ai muốn thêm, phải theo luật A4 và mục này.

## 6. Giới hạn: nói thật với giám khảo

1. **Chưa có nghiên cứu có đối chứng nào đo việc học bằng SimLab**, kể cả SimLab 3D. Mọi lý lẽ ở
   mục 2–3 là "thiết kế theo nghiên cứu", không phải "đã chứng minh SimLab hiệu quả".
2. **Khảo sát của đội** (số liệu từ báo cáo của đội, bản PDF ngoài kho mã; người dùng xác nhận
   ngày 08/12/2026 là số liệu thật) đều là **tự đánh giá**, không có nhóm đối chứng, không có bài
   kiểm tra kiến thức:
   - **Phiếu 1** (thực trạng và nhu cầu, trước khi dùng SimLab, 156 học sinh THPT): 54,5% thường
     xuyên hoặc rất thường xuyên "Khó hình dung hiện tượng không quan sát trực tiếp" (điểm trung
     bình 3,59/5); 53,2% "Thiếu dụng cụ hoặc điều kiện thực hành"; 46,8% "Khó hình dung cấu trúc không
     gian hoặc mô hình 3D". Chỉ 12,2% thường xuyên "Thực hành thí nghiệm" và 11,5% thường xuyên "Sử
     dụng phần mềm mô phỏng". Đây là bằng chứng về **nhu cầu**, không phải về hiệu quả.
   - **Phiếu 2** (sau khi dùng thử, 120 học sinh THPT, mỗi câu có từ 70 đến 120 người trả lời): ở
     câu chọn nhiều đáp án về điều SimLab đã hỗ trợ, 53/120 (44,2%) chọn "Hứng thú hơn khi học các môn
     khoa học" và 21/120 (17,5%) chọn "Chưa nhận thấy lợi ích rõ ràng". Câu "thay đổi so với trước"
     được hỏi **sau** khi dùng, không có số đo trước.
   - Phiếu 2 **không có câu nào về SimLab 3D**, và báo cáo không ghi ngày khảo sát hay phiên bản app
     đã dùng; SimLab 3D chỉ có trong app từ bản 0.8.1 (13/11/2026, `docs/GAME.md`). Vì vậy **không
     có số liệu khảo sát nào về trò chơi**.
   - Người được khảo sát là học sinh THPT, còn SimLab hướng tới sinh viên 18+ (PROMPT_PHAN_2), nên
     kết quả chỉ chuyển sang được một phần.
3. **Nội dung khoa học trong SimLab 3D đang chờ giáo viên duyệt** (`docs/DATA_REVIEW.md`: `GAME-1`
   cho các thí nghiệm và cách đọc số đo, `GAME-2` cho bản cập nhật 19/11/2026, `GAME-3` cho "Hướng
   dẫn SimLab 3D" của AI Teacher). Mô hình tính là mã tất định, nhưng câu chữ, ngân hàng câu hỏi và
   cách trình bày chưa được giáo viên kiểm.
4. **SimLab 3D có góc nhìn thứ nhất và hình ảnh khá thật**, trong khi nghiên cứu không ủng hộ hai
   điều này như lợi thế học tập (Clark 2016; trong Wouters 2013 chỉ trò chơi hình giản lược mới hơn dạy thường). Lý do giữ:
   tạo cảm giác "vào phòng thí nghiệm" cho nơi thiếu dụng cụ; mỗi mức đồ họa cho cùng một kết quả
   thí nghiệm. Đây là giả thuyết cần kiểm, chưa phải ưu điểm đã chứng minh.
5. **Bằng chứng chung còn yếu ở người lớn:** Wouters (2013) không thấy ưu thế ở người trên 25 tuổi;
   phần lớn nghiên cứu ở mục 3 là học sinh, sinh viên trong một vài buổi.
6. **Một số nguồn chỉ đọc phần tóm tắt** (Malone 1981, Sweller 1988, Mayer 2019, Hanus & Fox 2015,
   Hmelo-Silver 2007, Bergsteiner 2010, Seaman 2008, Kolb 1984, White & Gunstone 1992 qua bản số
   hóa) và **một nguồn chỉ kiểm thông tin xuất bản** (sách Flow của Csikszentmihalyi). Tài liệu chỉ
   dùng những gì đã đọc được.
7. **Kế hoạch đo thật** (đề xuất, chưa làm): hai lớp có đối chứng, kiểm tra trước và sau bằng cùng
   một đề, nhiều buổi; đo riêng SimLab 3D với bài học thường; theo dõi cả tác động tiêu cực.

## 7. Câu hỏi giám khảo có thể hỏi

- **"Lý thuyết trò chơi các em dùng là gì, có phải Nash không?"** — Không. Là học qua trò chơi:
  thuyết tự quyết (Ryan & Deci), học qua trải nghiệm (Kolb), POE (White & Gunstone), nguyên tắc học
  của Gee, và tải nhận thức (Sweller) để biết khi nào cần hướng dẫn.
- **"Có bằng chứng trò chơi giúp học tốt hơn không?"** — Có, nhưng nhỏ đến vừa và phụ thuộc thiết
  kế: Wouters 2013 (d = 0.29), Clark 2016 (ḡ = 0.33). Nghiên cứu chặt chẽ nhất thì hiệu quả yếu đi,
  nên SimLab đặt cược vào thiết kế đã có bằng chứng: hướng dẫn, nhiều buổi, tự giải thích.
- **"Game của các em có làm học sinh có động lực hơn không?"** — Chưa đo, và nhóm không hứa:
  Wouters 2013 thấy trò chơi không tạo thêm động lực có ý nghĩa thống kê. Khảo sát sau dùng thử có
  44,2% chọn "hứng thú hơn", nhưng đó là tự đánh giá, chưa hỏi riêng về game.
- **"Sao không có bảng xếp hạng, chuỗi ngày, điểm thưởng như nhiều ứng dụng học tập?"** — Vì phần thưởng hứa
  trước cho tham gia làm giảm hứng thú tự thân (Deci 1999), bảng xếp hạng có kết quả trái chiều và
  không cải thiện điểm (Balci 2022), chuỗi ngày gần với "mẫu thiết kế tối". Luật A4 của dự án cấm
  chúng.
- **"Vậy sao game lại chấm điểm trên 10?"** — Đó là bài kiểm tra kiểu THPT để người học tự biết
  mình, kèm lời khuyên theo từng kỹ năng; điểm không so với ai, không đổi được gì, không có giờ ép.
- **"Thả học sinh vào phòng 3D tự do có phải học khám phá không hướng dẫn không?"** — Không. Có
  nhiệm vụ từng bước, thầy Quang giảng tại bàn, ví dụ giải mẫu trên bảng, gợi ý từng bước và chế độ
  Cơ bản (Sweller 1988; Kirschner 2006).
- **"Làm sao biết kết quả trong game đúng?"** — Kết quả do mô hình số tất định tính, số đo không bị
  chỉnh; app đặt số đo cạnh số lý thuyết. Nhưng nội dung game vẫn đang chờ giáo viên duyệt
  (`GAME-1`), nhóm nói rõ điều này.
- **"3D có giúp học tốt hơn 2D không?"** — Nghiên cứu không cho thấy riêng 3D hay nhập vai làm học
  tốt hơn (Rutten 2012; Clark 2016). SimLab dùng 3D khi nó giúp **thấy** điều khó thấy (cấu trúc
  không gian, quá trình bên trong tế bào), và các bài 3D trong Virtual Lab đều có bản 2D.
- **"POE trong app khác gì một câu trắc nghiệm?"** — Đáp án do máy tính tính từ chính mô phỏng
  trước và sau khi đổi; người học phải tự viết lời giải thích (không lưu, không gửi đi), rồi xem
  kết quả chạy thật.
- **"Các em sẽ chứng minh hiệu quả thế nào?"** — Nghiên cứu hai lớp có đối chứng, kiểm tra trước –
  sau, nhiều buổi, sau khi giáo viên duyệt nội dung (mục 6, ý 7).

## 8. Tóm tắt cho 1–2 slide

**Slide 1: Học qua trò chơi, có cơ sở**

- Học qua trò chơi ≠ lý thuyết trò chơi (Nash) ≠ trò chơi hóa (điểm, huy hiệu)
- SimLab 3D: trò chơi nghiêm túc, làm thí nghiệm **chính là** cách chơi (79 thí nghiệm, 3 môn)
- Thuyết tự quyết: tự chọn, thử thách vừa sức, phản hồi đúng; POE: dự đoán → chạy → tự giải thích
- Có giàn giáo: thầy Quang giảng tại bàn, ví dụ giải mẫu, gợi ý từng bước, chế độ Cơ bản
- Mọi số đo do mô hình tính, đặt cạnh lý thuyết: phản hồi luôn đúng

**Slide 2: Trung thực với bằng chứng**

- Nghiên cứu: trò chơi giúp học ở mức nhỏ đến vừa (d = 0.29; ḡ = 0.33), **không** chắc tăng động
  lực
- Nên SimLab **không** có bảng xếp hạng, chuỗi ngày, điểm thưởng; có nhắc nghỉ sau 45 phút
- Khảo sát 156 học sinh: 54,5% khó hình dung hiện tượng không thấy được (nhu cầu thật)
- Chưa có nghiên cứu đối chứng; nội dung game đang chờ giáo viên duyệt
- Bước tiếp: thử nghiệm hai lớp có đối chứng, nhiều buổi

## 9. Tài liệu tham khảo

Cột cuối: mức nhóm đã đọc (toàn văn / tóm tắt / chỉ thông tin xuất bản).

1. Abt, C. C. (1970). _Serious games_. Viking Press. ISBN 0670634905. (Chỉ thông tin xuất bản; định
   nghĩa trích theo Djaouti và cộng sự, 2011.)
2. Balci, S., Secaur, J. M., & Morris, B. J. (2022). Comparing the effectiveness of badges and
   leaderboards on academic performance and motivation of students in fully versus partially
   gamified online physics classes. _Education and Information Technologies, 27_(6), 8669–8704.
   https://doi.org/10.1007/s10639-022-10983-z (Tóm tắt và một phần toàn văn.)
3. Bergsteiner, H., Avery, G. C., & Neumann, R. (2010). Kolb's experiential learning model:
   Critique from a modelling perspective. _Studies in Continuing Education, 32_(1), 29–46.
   https://doi.org/10.1080/01580370903534355 (Tóm tắt.)
4. Champagne, A. B., Klopfer, L. E., & Anderson, J. H. (1980). Factors influencing the learning of
   classical mechanics. _American Journal of Physics, 48_(12), 1074–1079.
   https://doi.org/10.1119/1.12290 (Chỉ thông tin xuất bản; dẫn theo Kearney, 2004.)
5. Clark, D. B., Tanner-Smith, E. E., & Killingsworth, S. S. (2016). Digital games, design, and
   learning: A systematic review and meta-analysis. _Review of Educational Research, 86_(1),
   79–122. https://doi.org/10.3102/0034654315582065 (Toàn văn.)
6. Csikszentmihalyi, M. (1990). _Flow: The psychology of optimal experience_. Harper & Row. ISBN 0060162538. (Chỉ thông tin xuất bản.)
7. Deci, E. L., Koestner, R., & Ryan, R. M. (1999). A meta-analytic review of experiments examining
   the effects of extrinsic rewards on intrinsic motivation. _Psychological Bulletin, 125_(6),
   627–668. https://doi.org/10.1037/0033-2909.125.6.627 (Toàn văn.)
8. Deterding, S., Dixon, D., Khaled, R., & Nacke, L. (2011). From game design elements to
   gamefulness: Defining "gamification". In _Proceedings of the 15th International Academic
   MindTrek Conference: Envisioning Future Media Environments_ (pp. 9–15). ACM.
   https://doi.org/10.1145/2181037.2181040 (Tóm tắt.)
9. Djaouti, D., Alvarez, J., Jessel, J.-P., & Rampnoux, O. (2011). Origins of serious games. In M.
   Ma, A. Oikonomou, & L. C. Jain (Eds.), _Serious games and edutainment applications_ (pp.
   25–43). Springer. https://doi.org/10.1007/978-1-4471-2161-9_3 (Toàn văn, bản tác giả trên HAL.)
10. Eisenberger, R., Pierce, W. D., & Cameron, J. (1999). Effects of reward on intrinsic
    motivation—Negative, neutral, and positive: Comment on Deci, Koestner, and Ryan (1999).
    _Psychological Bulletin, 125_(6), 677–691. https://doi.org/10.1037/0033-2909.125.6.677 (Chỉ
    thông tin xuất bản.)
11. Gee, J. P. (2003). _What video games have to teach us about learning and literacy_. Palgrave
    Macmillan. (Đọc qua bản số hóa: tên và câu mở đầu các nguyên tắc.)
12. Gee, J. P. (2003). What video games have to teach us about learning and literacy. _Computers in
    Entertainment, 1_(1), 20. https://doi.org/10.1145/950566.950595 (Toàn văn.)
13. Hamari, J., Koivisto, J., & Sarsa, H. (2014). Does gamification work? — A literature review of
    empirical studies on gamification. In _Proceedings of the 47th Hawaii International Conference
    on System Sciences_ (pp. 3025–3034). IEEE. https://doi.org/10.1109/HICSS.2014.377 (Toàn văn.)
14. Hanus, M. D., & Fox, J. (2015). Assessing the effects of gamification in the classroom: A
    longitudinal study on intrinsic motivation, social comparison, satisfaction, effort, and
    academic performance. _Computers & Education, 80_, 152–161.
    https://doi.org/10.1016/j.compedu.2014.08.019 (Tóm tắt.)
15. Hmelo-Silver, C. E., Duncan, R. G., & Chinn, C. A. (2007). Scaffolding and achievement in
    problem-based and inquiry learning: A response to Kirschner, Sweller, and Clark (2006).
    _Educational Psychologist, 42_(2), 99–107. https://doi.org/10.1080/00461520701263368 (Tóm tắt.)
16. Information Commissioner's Office. (2020). _Age appropriate design: A code of practice for
    online services_ (Standard 5: Detrimental use of data; Standard 13: Nudge techniques).
    https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/
    (Toàn văn trang web, đọc ngày 10/12/2026.)
17. Kearney, M. (2004). Classroom use of multimedia-supported predict–observe–explain tasks in a
    social constructivist learning environment. _Research in Science Education, 34_(4), 427–453.
    https://doi.org/10.1007/s11165-004-8795-y (Phần mở đầu, bản tác giả.)
18. Kirschner, P. A., Sweller, J., & Clark, R. E. (2006). Why minimal guidance during instruction
    does not work: An analysis of the failure of constructivist, discovery, problem-based,
    experiential, and inquiry-based teaching. _Educational Psychologist, 41_(2), 75–86.
    https://doi.org/10.1207/s15326985ep4102_1 (Toàn văn.)
19. Kolb, D. A. (1984). _Experiential learning: Experience as the source of learning and
    development_. Prentice-Hall. (Đọc qua bản số hóa: tr. 21, 30, 38.)
20. Lepper, M. R., Henderlong, J., & Gingras, I. (1999). Understanding the effects of extrinsic
    rewards on intrinsic motivation—Uses and abuses of meta-analysis: Comment on Deci, Koestner,
    and Ryan (1999). _Psychological Bulletin, 125_(6), 669–676.
    https://doi.org/10.1037/0033-2909.125.6.669 (Chỉ thông tin xuất bản.)
21. Malone, T. W. (1981). Toward a theory of intrinsically motivating instruction. _Cognitive
    Science, 5_(4), 333–369. https://doi.org/10.1207/s15516709cog0504_2 (Tóm tắt.)
22. Mayer, R. E. (2019). Computer games in education. _Annual Review of Psychology, 70_, 531–549.
    https://doi.org/10.1146/annurev-psych-010418-102744 (Tóm tắt.)
23. Plass, J. L., Homer, B. D., & Kinzer, C. K. (2015). Foundations of game-based learning.
    _Educational Psychologist, 50_(4), 258–283. https://doi.org/10.1080/00461520.2015.1122533
    (Toàn văn.)
24. Rutten, N., van Joolingen, W. R., & van der Veen, J. T. (2012). The learning effects of
    computer simulations in science education. _Computers & Education, 58_(1), 136–153.
    https://doi.org/10.1016/j.compedu.2011.07.017 (Toàn văn.)
25. Ryan, R. M., & Deci, E. L. (2000). Self-determination theory and the facilitation of intrinsic
    motivation, social development, and well-being. _American Psychologist, 55_(1), 68–78.
    https://doi.org/10.1037/0003-066X.55.1.68 (Toàn văn.)
26. Ryan, R. M., Rigby, C. S., & Przybylski, A. (2006). The motivational pull of video games: A
    self-determination theory approach. _Motivation and Emotion, 30_(4), 344–360.
    https://doi.org/10.1007/s11031-006-9051-8 (Toàn văn.)
27. Sailer, M., & Homner, L. (2020). The gamification of learning: A meta-analysis. _Educational
    Psychology Review, 32_(1), 77–112. https://doi.org/10.1007/s10648-019-09498-w (Toàn văn.)
28. Seaman, J. (2008). Experience, reflect, critique: The end of the "learning cycles" era. _Journal
    of Experiential Education, 31_(1), 3–18. https://doi.org/10.1177/105382590803100103 (Tóm tắt.)
29. Sweetser, P., & Wyeth, P. (2005). GameFlow: A model for evaluating player enjoyment in games.
    _Computers in Entertainment, 3_(3), Article 3. https://doi.org/10.1145/1077246.1077253 (Tóm
    tắt.)
30. Sweller, J. (1988). Cognitive load during problem solving: Effects on learning. _Cognitive
    Science, 12_(2), 257–285. https://doi.org/10.1207/s15516709cog1202_4 (Tóm tắt.)
31. White, R., & Gunstone, R. (1992). _Probing understanding_. Falmer Press. (Đọc qua bản số hóa:
    chương 3, tr. 44.)
32. Wouters, P., van Nimwegen, C., van Oostendorp, H., & van der Spek, E. D. (2013). A
    meta-analysis of the cognitive and motivational effects of serious games. _Journal of
    Educational Psychology, 105_(2), 249–265. https://doi.org/10.1037/a0031311 (Toàn văn.)
33. Zagal, J. P., Björk, S., & Lewis, C. (2013). Dark patterns in the design of games. In
    _Proceedings of the 8th International Conference on the Foundations of Digital Games (FDG 2013)_ (pp. 39–46). Society for the Advancement of the Science of Digital Games. (Toàn văn.)
