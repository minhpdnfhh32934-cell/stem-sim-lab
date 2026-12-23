"""Generate data/curriculum_kntt.json and docs/CURRICULUM_KNTT.md: where SimLab's topics sit in
the textbooks "Kết nối tri thức với cuộc sống" (NXB Giáo dục Việt Nam), Vật lí / Hoá học /
Sinh học 10–12.

Source: the official tables of contents (MỤC LỤC, printed page 4–5 of each book) in NXBGD's
training reader https://taphuan.nxbgd.vn/tap-huan/doc-sach/<book>, page images uploaded in
April 2026, read on 26/10/2026. Chapter and lesson titles are copied verbatim (the table of
contents prints chapter names in capitals; `label` is the same words in normal case). Only titles
are copied, never the books' content. Everything is review_status "pending": a teacher has not
checked the placements yet (plan #37 §3.3, user decision 2026-10-22; DATA_REVIEW 12, KNTT-*).

Placement rule: a topic is placed only when a lesson title clearly names what the topic shows;
otherwise it stays unplaced with its reason and the candidate lessons. Never guess.

    python scripts/data/gen_curriculum_kntt.py
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT_JSON = ROOT / "data" / "curriculum_kntt.json"
OUT_MD = ROOT / "docs" / "CURRICULUM_KNTT.md"
VI = ROOT / "src" / "app" / "i18n" / "locales" / "vi.ts"
ACCESSED = "2026-10-26"
READER = "https://taphuan.nxbgd.vn/tap-huan/doc-sach/"

# id, subject, grade, title, reader slug, printed pages of the MỤC LỤC
BOOKS = [
    ("VL10", "physics", 10, "Vật lí 10", "sgk-vat-li-10.4700746482", [4]),
    ("VL11", "physics", 11, "Vật lí 11", "sgk-vat-li-11.4701093133", [4]),
    ("VL12", "physics", 12, "Vật lí 12", "shs-vat-li-12.4701697631", [4]),
    ("HH10", "chemistry", 10, "Hoá học 10", "sgk-hoa-hoc-10.4700854983", [4, 5]),
    ("HH11", "chemistry", 11, "Hoá học 11", "sgk-hoa-hoc-11.4701111834", [4, 5]),
    ("HH12", "chemistry", 12, "Hoá học 12", "sgk-hoa-hoc-12.4701708102", [4, 5]),
    ("SH10", "biology", 10, "Sinh học 10", "sgk-sinh-hoc-10.4700819489", [4]),
    ("SH11", "biology", 11, "Sinh học 11", "sgk-sinh-hoc-11.4701129740", [4]),
    ("SH12", "biology", 12, "Sinh học 12", "sgk-sinh-hoc-12.4701665546", [4]),
]

# Table of contents, verbatim: (printed heading, label in normal case, part label or None,
# [(lesson number or None, title, page)]). Front and back matter (Hướng dẫn sử dụng sách, Lời nói
# đầu, Bảng đơn vị…, Giải thích một số thuật ngữ…) are left out. HH10's unnumbered "Mở đầu" row
# and SH10's "PHẦN MỞ ĐẦU" (Bài 1–3, no chapter) are kept as their own group.
TOC = {
    "VL10": [
        ("CHƯƠNG I. MỞ ĐẦU", "Chương I. Mở đầu", None, [
            (1, "Làm quen với Vật lí", 7),
            (2, "Các quy tắc an toàn trong phòng thực hành Vật lí", 12),
            (3, "Thực hành tính sai số trong phép đo. Ghi kết quả đo", 17),
        ]),
        ("CHƯƠNG II. ĐỘNG HỌC", "Chương II. Động học", None, [
            (4, "Độ dịch chuyển và quãng đường đi được", 21),
            (5, "Tốc độ và vận tốc", 26),
            (6, "Thực hành: Đo tốc độ của vật chuyển động", 30),
            (7, "Đồ thị độ dịch chuyển – thời gian", 34),
            (8, "Chuyển động biến đổi. Gia tốc", 37),
            (9, "Chuyển động thẳng biến đổi đều", 40),
            (10, "Sự rơi tự do", 44),
            (11, "Thực hành: Đo gia tốc rơi tự do", 47),
            (12, "Chuyển động ném", 49),
        ]),
        ("CHƯƠNG III. ĐỘNG LỰC HỌC", "Chương III. Động lực học", None, [
            (13, "Tổng hợp và phân tích lực. Cân bằng lực", 56),
            (14, "Định luật 1 Newton", 60),
            (15, "Định luật 2 Newton", 63),
            (16, "Định luật 3 Newton", 67),
            (17, "Trọng lực và lực căng", 69),
            (18, "Lực ma sát", 72),
            (19, "Lực cản và lực nâng", 77),
            (20, "Một số ví dụ về cách giải các bài toán thuộc phần động lực học", 80),
            (21, "Moment lực. Cân bằng của vật rắn", 83),
            (22, "Thực hành: Tổng hợp lực", 86),
        ]),
        ("CHƯƠNG IV. NĂNG LƯỢNG, CÔNG, CÔNG SUẤT", "Chương IV. Năng lượng, công, công suất", None, [
            (23, "Năng lượng. Công cơ học", 91),
            (24, "Công suất", 96),
            (25, "Động năng, thế năng", 99),
            (26, "Cơ năng và định luật bảo toàn cơ năng", 102),
            (27, "Hiệu suất", 106),
        ]),
        ("CHƯƠNG V. ĐỘNG LƯỢNG", "Chương V. Động lượng", None, [
            (28, "Động lượng", 110),
            (29, "Định luật bảo toàn động lượng", 113),
            (30, "Thực hành: Xác định động lượng của vật trước và sau va chạm", 116),
        ]),
        ("CHƯƠNG VI. CHUYỂN ĐỘNG TRÒN ĐỀU", "Chương VI. Chuyển động tròn đều", None, [
            (31, "Động học của chuyển động tròn đều", 120),
            (32, "Lực hướng tâm và gia tốc hướng tâm", 123),
        ]),
        ("CHƯƠNG VII. BIẾN DẠNG CỦA VẬT RẮN. ÁP SUẤT CHẤT LỎNG", "Chương VII. Biến dạng của vật rắn. Áp suất chất lỏng", None, [
            (33, "Biến dạng của vật rắn", 128),
            (34, "Khối lượng riêng. Áp suất chất lỏng", 131),
        ]),
    ],
    "VL11": [
        ("Chương I. DAO ĐỘNG", "Chương I. Dao động", None, [
            (1, "Dao động điều hoà", 6),
            (2, "Mô tả dao động điều hoà", 10),
            (3, "Vận tốc, gia tốc trong dao động điều hoà", 14),
            (4, "Bài tập về dao động điều hoà", 17),
            (5, "Động năng. Thế năng. Sự chuyển hoá năng lượng trong dao động điều hoà", 20),
            (6, "Dao động tắt dần. Dao động cưỡng bức. Hiện tượng cộng hưởng", 24),
            (7, "Bài tập về sự chuyển hoá năng lượng trong dao động điều hoà", 28),
        ]),
        ("Chương II. SÓNG", "Chương II. Sóng", None, [
            (8, "Mô tả sóng", 32),
            (9, "Sóng ngang. Sóng dọc. Sự truyền năng lượng của sóng cơ", 37),
            (10, "Thực hành: Đo tần số của sóng âm", 41),
            (11, "Sóng điện từ", 44),
            (12, "Giao thoa sóng", 48),
            (13, "Sóng dừng", 52),
            (14, "Bài tập về sóng", 55),
            (15, "Thực hành: Đo tốc độ truyền âm", 58),
        ]),
        ("Chương III. ĐIỆN TRƯỜNG", "Chương III. Điện trường", None, [
            (16, "Lực tương tác giữa các điện tích", 61),
            (17, "Khái niệm điện trường", 65),
            (18, "Điện trường đều", 71),
            (19, "Thế năng điện", 76),
            (20, "Điện thế", 79),
            (21, "Tụ điện", 83),
        ]),
        ("Chương IV. DÒNG ĐIỆN. MẠCH ĐIỆN", "Chương IV. Dòng điện. Mạch điện", None, [
            (22, "Cường độ dòng điện", 91),
            (23, "Điện trở. Định luật Ohm", 95),
            (24, "Nguồn điện", 102),
            (25, "Năng lượng và công suất điện", 106),
            (26, "Thực hành: Đo suất điện động và điện trở trong của pin điện hoá", 111),
        ]),
    ],
    "VL12": [
        ("Chương I. VẬT LÍ NHIỆT", "Chương I. Vật lí nhiệt", None, [
            (1, "Cấu trúc của chất. Sự chuyển thể", 6),
            (2, "Nội năng. Định luật I của nhiệt động lực học", 10),
            (3, "Nhiệt độ. Thang nhiệt độ – nhiệt kế", 15),
            (4, "Nhiệt dung riêng", 20),
            (5, "Nhiệt nóng chảy riêng", 24),
            (6, "Nhiệt hoá hơi riêng", 27),
            (7, "Bài tập về vật lí nhiệt", 30),
        ]),
        ("Chương II. KHÍ LÍ TƯỞNG", "Chương II. Khí lí tưởng", None, [
            (8, "Mô hình động học phân tử chất khí", 34),
            (9, "Định luật Boyle", 37),
            (10, "Định luật Charles", 41),
            (11, "Phương trình trạng thái của khí lí tưởng", 45),
            (12, "Áp suất khí theo mô hình động học phân tử. Quan hệ giữa động năng phân tử và nhiệt độ", 48),
            (13, "Bài tập về khí lí tưởng", 52),
        ]),
        ("Chương III. TỪ TRƯỜNG", "Chương III. Từ trường", None, [
            (14, "Từ trường", 56),
            (15, "Lực từ tác dụng lên dây dẫn mang dòng điện. Cảm ứng từ", 61),
            (16, "Từ thông. Hiện tượng cảm ứng điện từ", 66),
            (17, "Máy phát điện xoay chiều", 72),
            (18, "Ứng dụng hiện tượng cảm ứng điện từ", 78),
            (19, "Điện từ trường. Mô hình sóng điện từ", 82),
            (20, "Bài tập về từ trường", 86),
        ]),
        ("Chương IV. VẬT LÍ HẠT NHÂN", "Chương IV. Vật lí hạt nhân", None, [
            (21, "Cấu trúc hạt nhân", 91),
            (22, "Phản ứng hạt nhân và năng lượng liên kết", 96),
            (23, "Hiện tượng phóng xạ", 104),
            (24, "Công nghiệp hạt nhân", 114),
            (25, "Bài tập về vật lí hạt nhân", 119),
        ]),
    ],
    "HH10": [
        ("Mở đầu", "Mở đầu", None, [
            (None, "Mở đầu", 6),
        ]),
        ("Chương 1. Cấu tạo nguyên tử", "Chương 1. Cấu tạo nguyên tử", None, [
            (1, "Thành phần của nguyên tử", 13),
            (2, "Nguyên tố hoá học", 17),
            (3, "Cấu trúc lớp vỏ electron nguyên tử", 21),
            (4, "Ôn tập chương 1", 26),
        ]),
        ("Chương 2. Bảng tuần hoàn các nguyên tố hoá học và định luật tuần hoàn", "Chương 2. Bảng tuần hoàn các nguyên tố hoá học và định luật tuần hoàn", None, [
            (5, "Cấu tạo của bảng tuần hoàn các nguyên tố hoá học", 30),
            (6, "Xu hướng biến đổi một số tính chất của nguyên tử các nguyên tố trong một chu kì và trong một nhóm", 34),
            (7, "Xu hướng biến đổi thành phần và một số tính chất của hợp chất trong một chu kì", 40),
            (8, "Định luật tuần hoàn. Ý nghĩa của bảng tuần hoàn các nguyên tố hoá học", 43),
            (9, "Ôn tập chương 2", 45),
        ]),
        ("Chương 3. Liên kết hoá học", "Chương 3. Liên kết hoá học", None, [
            (10, "Quy tắc octet", 49),
            (11, "Liên kết ion", 51),
            (12, "Liên kết cộng hoá trị", 55),
            (13, "Liên kết hydrogen và tương tác van der Waals", 64),
            (14, "Ôn tập chương 3", 68),
        ]),
        ("Chương 4. Phản ứng oxi hoá – khử", "Chương 4. Phản ứng oxi hoá – khử", None, [
            (15, "Phản ứng oxi hoá – khử", 71),
            (16, "Ôn tập chương 4", 78),
        ]),
        ("Chương 5. Năng lượng hoá học", "Chương 5. Năng lượng hoá học", None, [
            (17, "Biến thiên enthalpy trong các phản ứng hoá học", 81),
            (18, "Ôn tập chương 5", 89),
        ]),
        ("Chương 6. Tốc độ phản ứng", "Chương 6. Tốc độ phản ứng", None, [
            (19, "Tốc độ phản ứng", 92),
            (20, "Ôn tập chương 6", 101),
        ]),
        ("Chương 7. Nguyên tố nhóm halogen", "Chương 7. Nguyên tố nhóm halogen", None, [
            (21, "Nhóm halogen", 104),
            (22, "Hydrogen halide · Muối halide", 112),
            (23, "Ôn tập chương 7", 117),
        ]),
    ],
    "HH11": [
        ("Chương 1. CÂN BẰNG HOÁ HỌC", "Chương 1. Cân bằng hoá học", None, [
            (1, "Khái niệm về cân bằng hoá học", 6),
            (2, "Cân bằng trong dung dịch nước", 16),
            (3, "Ôn tập chương 1", 27),
        ]),
        ("Chương 2. NITROGEN – SULFUR", "Chương 2. Nitrogen – sulfur", None, [
            (4, "Nitrogen", 29),
            (5, "Ammonia • Muối ammonium", 33),
            (6, "Một số hợp chất của nitrogen với oxygen", 38),
            (7, "Sulfur và sulfur dioxide", 42),
            (8, "Sulfuric acid và muối sulfate", 48),
            (9, "Ôn tập chương 2", 55),
        ]),
        ("Chương 3. ĐẠI CƯƠNG VỀ HOÁ HỌC HỮU CƠ", "Chương 3. Đại cương về hoá học hữu cơ", None, [
            (10, "Hợp chất hữu cơ và hoá học hữu cơ", 57),
            (11, "Phương pháp tách biệt và tinh chế hợp chất hữu cơ", 63),
            (12, "Công thức phân tử hợp chất hữu cơ", 70),
            (13, "Cấu tạo hoá học hợp chất hữu cơ", 74),
            (14, "Ôn tập chương 3", 80),
        ]),
        ("Chương 4. HYDROCARBON", "Chương 4. Hydrocarbon", None, [
            (15, "Alkane", 82),
            (16, "Hydrocarbon không no", 92),
            (17, "Arene (Hydrocarbon thơm)", 102),
            (18, "Ôn tập chương 4", 110),
        ]),
        ("Chương 5. DẪN XUẤT HALOGEN – ALCOHOL – PHENOL", "Chương 5. Dẫn xuất halogen – alcohol – phenol", None, [
            (19, "Dẫn xuất halogen", 112),
            (20, "Alcohol", 119),
            (21, "Phenol", 129),
            (22, "Ôn tập chương 5", 134),
        ]),
        ("Chương 6. HỢP CHẤT CARBONYL – CARBOXYLIC ACID", "Chương 6. Hợp chất carbonyl – carboxylic acid", None, [
            (23, "Hợp chất carbonyl", 136),
            (24, "Carboxylic acid", 145),
            (25, "Ôn tập chương 6", 153),
        ]),
    ],
    "HH12": [
        ("Chương 1. ESTER – LIPID", "Chương 1. Ester – Lipid", None, [
            (1, "Ester – Lipid", 6),
            (2, "Xà phòng và chất giặt rửa", 14),
            (3, "Ôn tập chương 1", 18),
        ]),
        ("CHƯƠNG 2. CARBOHYDRATE", "Chương 2. Carbohydrate", None, [
            (4, "Giới thiệu về carbohydrate. Glucose và fructose", 20),
            (5, "Saccharose và maltose", 25),
            (6, "Tinh bột và cellulose", 28),
            (7, "Ôn tập chương 2", 33),
        ]),
        ("Chương 3. HỢP CHẤT CHỨA NITROGEN", "Chương 3. Hợp chất chứa nitrogen", None, [
            (8, "Amine", 35),
            (9, "Amino acid và peptide", 41),
            (10, "Protein và enzyme", 46),
            (11, "Ôn tập chương 3", 49),
        ]),
        ("Chương 4. POLYMER", "Chương 4. Polymer", None, [
            (12, "Đại cương về polymer", 51),
            (13, "Vật liệu polymer", 56),
            (14, "Ôn tập chương 4", 65),
        ]),
        ("Chương 5. PIN ĐIỆN VÀ ĐIỆN PHÂN", "Chương 5. Pin điện và điện phân", None, [
            (15, "Thế điện cực và nguồn điện hoá học", 67),
            (16, "Điện phân", 78),
            (17, "Ôn tập chương 5", 85),
        ]),
        ("Chương 6. ĐẠI CƯƠNG VỀ KIM LOẠI", "Chương 6. Đại cương về kim loại", None, [
            (18, "Cấu tạo và liên kết trong tinh thể kim loại", 87),
            (19, "Tính chất vật lí và tính chất hoá học của kim loại", 89),
            (20, "Kim loại trong tự nhiên và phương pháp tách kim loại", 94),
            (21, "Hợp kim", 99),
            (22, "Sự ăn mòn kim loại", 102),
            (23, "Ôn tập chương 6", 106),
        ]),
        ("Chương 7. NGUYÊN TỐ NHÓM IA VÀ NHÓM IIA", "Chương 7. Nguyên tố nhóm IA và nhóm IIA", None, [
            (24, "Nguyên tố nhóm IA", 108),
            (25, "Nguyên tố nhóm IIA", 116),
            (26, "Ôn tập chương 7", 126),
        ]),
        ("Chương 8. SƠ LƯỢC VỀ DÃY KIM LOẠI CHUYỂN TIẾP THỨ NHẤT VÀ PHỨC CHẤT", "Chương 8. Sơ lược về dãy kim loại chuyển tiếp thứ nhất và phức chất", None, [
            (27, "Đại cương về kim loại chuyển tiếp dãy thứ nhất", 128),
            (28, "Sơ lược về phức chất", 134),
            (29, "Một số tính chất và ứng dụng của phức chất", 138),
            (30, "Ôn tập chương 8", 142),
        ]),
    ],
    "SH10": [
        ("PHẦN MỞ ĐẦU", "Phần mở đầu", None, [
            (1, "Giới thiệu khái quát môn Sinh học", 5),
            (2, "Phương pháp nghiên cứu và học tập môn Sinh học", 12),
            (3, "Các cấp độ tổ chức của thế giới sống", 18),
        ]),
        ("CHƯƠNG 1 THÀNH PHẦN HOÁ HỌC CỦA TẾ BÀO", "Chương 1. Thành phần hoá học của tế bào", "Phần một. Sinh học tế bào", [
            (4, "Các nguyên tố hoá học và nước", 23),
            (5, "Các phân tử sinh học", 28),
            (6, "Thực hành: Nhận biết một số phân tử sinh học", 41),
        ]),
        ("CHƯƠNG 2 CẤU TRÚC TẾ BÀO", "Chương 2. Cấu trúc tế bào", "Phần một. Sinh học tế bào", [
            (7, "Tế bào nhân sơ", 44),
            (8, "Tế bào nhân thực", 48),
            (9, "Thực hành: Quan sát tế bào", 61),
        ]),
        ("CHƯƠNG 3 TRAO ĐỔI CHẤT QUA MÀNG VÀ TRUYỀN TIN TẾ BÀO", "Chương 3. Trao đổi chất qua màng và truyền tin tế bào", "Phần một. Sinh học tế bào", [
            (10, "Trao đổi chất qua màng tế bào", 64),
            (11, "Thực hành: Thí nghiệm co và phản co nguyên sinh", 71),
            (12, "Truyền tin tế bào", 73),
        ]),
        ("CHƯƠNG 4 CHUYỂN HOÁ NĂNG LƯỢNG TRONG TẾ BÀO", "Chương 4. Chuyển hoá năng lượng trong tế bào", "Phần một. Sinh học tế bào", [
            (13, "Khái quát về chuyển hoá vật chất và năng lượng", 78),
            (14, "Phân giải và tổng hợp các chất trong tế bào", 85),
            (15, "Thực hành: Thí nghiệm phân tích ảnh hưởng của một số yếu tố đến hoạt tính của enzyme và kiểm tra hoạt tính của enzyme amylase", 94),
        ]),
        ("CHƯƠNG 5 CHU KÌ TẾ BÀO VÀ PHÂN BÀO", "Chương 5. Chu kì tế bào và phân bào", "Phần một. Sinh học tế bào", [
            (16, "Chu kì tế bào và nguyên phân", 97),
            (17, "Giảm phân", 104),
            (18, "Thực hành: Làm và quan sát tiêu bản quá trình nguyên phân và giảm phân", 108),
            (19, "Công nghệ tế bào", 110),
        ]),
        ("CHƯƠNG 6 SINH HỌC VI SINH VẬT", "Chương 6. Sinh học vi sinh vật", "Phần hai. Sinh học vi sinh vật và virus", [
            (20, "Sự đa dạng và phương pháp nghiên cứu vi sinh vật", 116),
            (21, "Trao đổi chất, sinh trưởng và sinh sản ở vi sinh vật", 122),
            (22, "Vai trò và ứng dụng của vi sinh vật", 131),
            (23, "Thực hành: Một số phương pháp nghiên cứu vi sinh vật thông dụng, tìm hiểu về các sản phẩm công nghệ vi sinh vật và làm một số sản phẩm lên men từ vi sinh vật", 138),
        ]),
        ("CHƯƠNG 7 VIRUS", "Chương 7. Virus", "Phần hai. Sinh học vi sinh vật và virus", [
            (24, "Khái quát về virus", 141),
            (25, "Một số bệnh do virus và các thành tựu nghiên cứu ứng dụng virus", 145),
            (26, "Thực hành: Điều tra một số bệnh do virus và tuyên truyền phòng chống bệnh", 155),
        ]),
    ],
    "SH11": [
        ("CHƯƠNG 1 TRAO ĐỔI CHẤT VÀ CHUYỂN HOÁ NĂNG LƯỢNG Ở SINH VẬT", "Chương 1. Trao đổi chất và chuyển hoá năng lượng ở sinh vật", "Phần ba. Sinh học cơ thể", [
            (1, "Khái quát về trao đổi chất và chuyển hoá năng lượng", 5),
            (2, "Trao đổi nước và khoáng ở thực vật", 9),
            (3, "Thực hành: Trao đổi nước và khoáng ở thực vật", 22),
            (4, "Quang hợp ở thực vật", 26),
            (5, "Thực hành: Quang hợp ở thực vật", 35),
            (6, "Hô hấp ở thực vật", 38),
            (7, "Thực hành: Hô hấp ở thực vật", 44),
            (8, "Dinh dưỡng và tiêu hoá ở động vật", 46),
            (9, "Hô hấp ở động vật", 54),
            (10, "Tuần hoàn ở động vật", 61),
            (11, "Thực hành: Một số thí nghiệm về hệ tuần hoàn", 69),
            (12, "Miễn dịch ở người và động vật", 72),
            (13, "Bài tiết và cân bằng nội môi", 80),
        ]),
        ("CHƯƠNG 2 CẢM ỨNG Ở SINH VẬT", "Chương 2. Cảm ứng ở sinh vật", "Phần ba. Sinh học cơ thể", [
            (14, "Khái quát về cảm ứng ở sinh vật", 88),
            (15, "Cảm ứng ở thực vật", 90),
            (16, "Thực hành: Cảm ứng ở thực vật", 97),
            (17, "Cảm ứng ở động vật", 100),
            (18, "Tập tính ở động vật", 115),
        ]),
        ("CHƯƠNG 3 SINH TRƯỞNG VÀ PHÁT TRIỂN Ở SINH VẬT", "Chương 3. Sinh trưởng và phát triển ở sinh vật", "Phần ba. Sinh học cơ thể", [
            (19, "Khái quát về sinh trưởng và phát triển ở sinh vật", 125),
            (20, "Sinh trưởng và phát triển ở thực vật", 129),
            (21, "Thực hành: Bấm ngọn, tỉa cành; xử lí kích thích tố và tính tuổi cây", 141),
            (22, "Sinh trưởng và phát triển ở động vật", 145),
            (23, "Thực hành: Quan sát quá trình biến thái ở động vật", 153),
        ]),
        ("CHƯƠNG 4 SINH SẢN Ở SINH VẬT", "Chương 4. Sinh sản ở sinh vật", "Phần ba. Sinh học cơ thể", [
            (24, "Khái quát về sinh sản ở sinh vật", 156),
            (25, "Sinh sản ở thực vật", 159),
            (26, "Thực hành: Nhân giống vô tính và thụ phấn cho cây", 167),
            (27, "Sinh sản ở động vật", 170),
        ]),
        ("CHƯƠNG 5 MỐI QUAN HỆ GIỮA CÁC QUÁ TRÌNH SINH LÍ TRONG CƠ THỂ SINH VẬT VÀ MỘT SỐ NGÀNH NGHỀ LIÊN QUAN ĐẾN SINH HỌC CƠ THỂ", "Chương 5. Mối quan hệ giữa các quá trình sinh lí trong cơ thể sinh vật và một số ngành nghề liên quan đến sinh học cơ thể", "Phần ba. Sinh học cơ thể", [
            (28, "Mối quan hệ giữa các quá trình sinh lí trong cơ thể sinh vật", 183),
            (29, "Một số ngành nghề liên quan đến sinh học cơ thể", 185),
        ]),
    ],
    "SH12": [
        ("Chương 1 DI TRUYỀN PHÂN TỬ", "Chương 1. Di truyền phân tử", "Phần bốn. Di truyền học", [
            (1, "DNA và cơ chế tái bản DNA", 5),
            (2, "Gene, hệ gene và quá trình truyền đạt thông tin di truyền", 9),
            (3, "Điều hoà biểu hiện gene", 18),
            (4, "Đột biến gene", 23),
            (5, "Công nghệ gene", 27),
            (6, "Thực hành: Tách chiết DNA", 32),
        ]),
        ("Chương 2 DI TRUYỀN NHIỄM SẮC THỂ", "Chương 2. Di truyền nhiễm sắc thể", "Phần bốn. Di truyền học", [
            (7, "Cấu trúc và chức năng của nhiễm sắc thể", 36),
            (8, "Học thuyết di truyền Mendel", 40),
            (9, "Mở rộng học thuyết Mendel", 46),
            (10, "Di truyền giới tính và di truyền liên kết với giới tính", 50),
            (11, "Liên kết gene và hoán vị gene", 54),
            (12, "Đột biến nhiễm sắc thể", 60),
            (13, "Di truyền học người và di truyền y học", 68),
            (14, "Thực hành: Quan sát một số dạng đột biến nhiễm sắc thể", 75),
        ]),
        ("Chương 3 MỞ RỘNG HỌC THUYẾT DI TRUYỀN NHIỄM SẮC THỂ", "Chương 3. Mở rộng học thuyết di truyền nhiễm sắc thể", "Phần bốn. Di truyền học", [
            (15, "Di truyền gene ngoài nhân", 78),
            (16, "Tương tác giữa kiểu gene với môi trường và thành tựu chọn giống", 83),
            (17, "Thực hành: Thí nghiệm về thường biến ở cây trồng", 88),
        ]),
        ("Chương 4 DI TRUYỀN QUẦN THỂ", "Chương 4. Di truyền quần thể", "Phần bốn. Di truyền học", [
            (18, "Di truyền học quần thể", 91),
        ]),
        ("Chương 5 BẰNG CHỨNG VÀ CÁC HỌC THUYẾT TIẾN HOÁ", "Chương 5. Bằng chứng và các học thuyết tiến hoá", "Phần năm. Tiến hoá", [
            (19, "Các bằng chứng tiến hoá", 97),
            (20, "Quan niệm của Darwin về chọn lọc tự nhiên và hình thành loài", 101),
            (21, "Học thuyết tiến hoá tổng hợp hiện đại", 106),
            (22, "Tiến hoá lớn và quá trình phát sinh chủng loại", 113),
        ]),
        ("Chương 6 MÔI TRƯỜNG VÀ SINH THÁI HỌC QUẦN THỂ", "Chương 6. Môi trường và sinh thái học quần thể", "Phần sáu. Sinh thái học và môi trường", [
            (23, "Môi trường và các nhân tố sinh thái", 122),
            (24, "Sinh thái học quần thể", 128),
            (25, "Thực hành: Xác định một số đặc trưng của quần thể", 138),
        ]),
        ("Chương 7 SINH THÁI HỌC QUẦN XÃ", "Chương 7. Sinh thái học quần xã", "Phần sáu. Sinh thái học và môi trường", [
            (26, "Quần xã sinh vật", 141),
            (27, "Thực hành: Tìm hiểu cấu trúc dinh dưỡng của quần xã trong tự nhiên", 150),
            (28, "Hệ sinh thái", 152),
            (29, "Trao đổi vật chất và chuyển hoá năng lượng trong hệ sinh thái", 155),
            (30, "Diễn thế sinh thái", 161),
            (31, "Sinh quyển, khu sinh học và chu trình sinh - địa - hoá", 165),
            (32, "Thực hành: Thiết kế một hệ sinh thái nhân tạo", 172),
        ]),
        ("Chương 8 SINH THÁI HỌC PHỤC HỒI, BẢO TỒN VÀ PHÁT TRIỂN BỀN VỮNG", "Chương 8. Sinh thái học phục hồi, bảo tồn và phát triển bền vững", "Phần sáu. Sinh thái học và môi trường", [
            (33, "Sinh thái học phục hồi và bảo tồn đa dạng sinh vật", 175),
            (34, "Phát triển bền vững", 180),
            (35, "Dự án: Tìm hiểu thực trạng bảo tồn hệ sinh thái tại địa phương và đề xuất giải pháp bảo tồn", 188),
        ]),
    ],
}

# Lessons that are not "theory" (plan #37 §4.3): subject openings, practicals, reviews, exercise
# lessons ("Bài tập…", "Một số ví dụ về cách giải…"), projects, careers. Prefixes decide; the
# openings and the careers lesson are listed by number (their titles carry no prefix).
KIND_PREFIXES = [
    ("Thực hành", "practice"),
    ("Ôn tập", "review"),
    ("Bài tập", "exercise"),
    ("Một số ví dụ về cách giải", "exercise"),
    ("Dự án", "project"),
]
KIND_BY_NUMBER = {
    # Chương I "Mở đầu": getting to know physics, lab safety (Bài 3 is a practical).
    ("VL10", 1): "intro",
    ("VL10", 2): "intro",
    # Phần mở đầu: the subject and how to study it (Bài 3, levels of organisation, is theory).
    ("SH10", 1): "intro",
    ("SH10", 2): "intro",
    ("SH11", 29): "career",
}
# Counting choices a teacher may change (plan #37 §4.3).
COUNT_NOTES = [
    "VL10 Bài 1 (Làm quen với Vật lí) tính là mở đầu môn học; VL10 Bài 3 (Thực hành tính sai số…, không có dấu hai chấm) tính là thực hành.",
    "VL10 Bài 2 (quy tắc an toàn) tính là mở đầu môn học; VL10 Bài 20 (Một số ví dụ về cách giải…) tính là bài tập.",
    "SH10 Bài 1–2 tính là mở đầu môn học; SH10 Bài 3 tính là lí thuyết.",
    "SH11 Bài 29 (ngành nghề) không tính là lí thuyết.",
    "HH10 \"Mở đầu\" không đánh số: không tính vào tổng số bài.",
]

# Placed topics: (topic, book, lessons, reason). Only when the lesson titles clearly name it.
PLACEMENTS = [
    ("uniformMotion", "VL10", [4, 5, 7], "Tên Bài 4–5: độ dịch chuyển, quãng đường, tốc độ, vận tốc; Tên Bài 7: đồ thị độ dịch chuyển – thời gian (cảnh vẽ đồ thị tọa độ – thời gian)."),
    ("uniformAcceleration", "VL10", [8, 9], "Tên Bài 8–9: gia tốc và chuyển động thẳng biến đổi đều."),
    ("freeFall", "VL10", [10, 11], "Tên Bài 10: sự rơi tự do; Tên Bài 11: thực hành đo gia tốc rơi tự do (mô phỏng con trong cùng bài: trụ thép rơi qua cổng quang, g tính từ số chỉ của đồng hồ). Mô phỏng con \"Thước rơi và thời gian phản xạ\" là ứng dụng thêm của s = ½gt², không có tên bài nào nêu: nhờ giáo viên xác nhận."),
    ("horizontalProjectile", "VL10", [12], "Tên Bài 12: chuyển động ném."),
    ("obliqueProjectile", "VL10", [12], "Tên Bài 12: chuyển động ném."),
    ("forceComposition", "VL10", [13, 22], "Tên Bài 13: tổng hợp và phân tích lực, cân bằng lực (cảnh có 2–3 lực đồng quy, hợp lực, hai thành phần theo trục, vòng đứng yên khi hợp lực bằng 0); Tên Bài 22: thực hành tổng hợp lực (mô phỏng con trong cùng bài: hai lực kế kéo vòng dây rồi một lực kế thay cho cả hai; chưa có phần hai lực song song)."),
    ("newtonLaws", "VL10", [14, 15, 18], "Tên Bài 14–15: định luật 1, 2 Newton; Tên Bài 18: lực ma sát (cảnh có hệ số ma sát). Cảnh chỉ có một vật nên không xếp Bài 16 (định luật 3)."),
    ("newtonThirdLaw", "VL10", [16], "Tên Bài 16: định luật 3 Newton (cảnh hai xe đẩy nhau bằng lò xo, lực tương tác cùng độ lớn, ngược chiều)."),
    ("stringTension", "VL10", [17], "Tên Bài 17: trọng lực và lực căng (cảnh đèn treo bằng một hoặc hai dây, trọng lực và lực căng mỗi dây)."),
    ("fluidFall", "VL10", [19], "Tên Bài 19: lực cản và lực nâng (cảnh có lực cản của chất lưu và lực đẩy Archimedes lên quả cầu rơi hoặc nổi; chưa có lực nâng khí động của cánh)."),
    ("torqueBalance", "VL10", [21], "Tên Bài 21: moment lực, cân bằng của vật rắn (cảnh thanh quay quanh trục ở trung điểm, quy tắc moment, thanh quay khi chưa cân bằng)."),
    ("workPower", "VL10", [23, 24, 27], "Tên Bài 23–24, 27: năng lượng, công cơ học, công suất, hiệu suất (cảnh kéo thùng trên sàn hoặc lên dốc có ma sát: công từng lực, công suất, hiệu suất)."),
    ("liquidPressure", "VL10", [34], "Tên Bài 34: khối lượng riêng, áp suất chất lỏng (cảnh điểm đo ở độ sâu h trong bể hở: p = pa + ρgh)."),
    ("hookeSpring", "VL10", [33], "Tên Bài 33: biến dạng của vật rắn (cảnh vẽ lực đàn hồi theo độ biến dạng). Tên bài không nêu định luật Hooke; xếp theo quyết định của người dùng ngày 15/11/2026, chờ giáo viên duyệt."),
    ("energyConservation", "VL10", [25, 26], "Tên Bài 25–26: động năng, thế năng, cơ năng và định luật bảo toàn cơ năng."),
    ("collisions", "VL10", [28, 29, 30], "Tên Bài 28–30: động lượng, định luật bảo toàn động lượng; Bài 30 (thực hành xác định động lượng trước và sau va chạm): mô phỏng “Hai xe trên đệm khí” trong hàng mô phỏng của bài."),
    ("springPendulum", "VL11", [1, 2, 3, 5, 6], "Tên Bài 1–3, 5: dao động điều hoà, vận tốc, gia tốc, năng lượng; Bài 6: chỉ phần dao động tắt dần (cảnh có lực cản, không có dao động cưỡng bức, cộng hưởng)."),
    ("simplePendulum", "VL11", [1, 2, 3, 5, 6], "Tên Bài 1–3, 5: dao động điều hoà (con lắc đơn dao động điều hoà khi góc nhỏ), vận tốc, gia tốc, năng lượng; Bài 6: chỉ phần dao động tắt dần (cảnh có lực cản, không có dao động cưỡng bức, cộng hưởng)."),
    ("atomComposition", "HH10", [1], "Tên Bài 1: thành phần của nguyên tử (cảnh chọn số proton, neutron, electron: nguyên tố, số khối, điện tích, khối lượng các hạt, kích thước hạt nhân so với nguyên tử)."),
    ("isotopes", "HH10", [2], "Tên Bài 2: nguyên tố hoá học (cảnh chọn một nguyên tố: các đồng vị tự nhiên, nguyên tử khối trung bình, bài toán ngược tìm phần trăm hai đồng vị)."),
    ("periodicTable", "HH10", [5, 6, 8], "Tên Bài 5, 6, 8: cấu tạo bảng tuần hoàn, xu hướng biến đổi tính chất, định luật tuần hoàn."),
    ("periodTrends", "HH10", [7], "Tên Bài 7: xu hướng biến đổi thành phần và một số tính chất của hợp chất trong một chu kì (cảnh có oxide, hydroxide ứng với hoá trị cao nhất của chu kì 3 và tính acid – base theo Bảng 7.2)."),
    ("redox", "HH10", [15], "Tên Bài 15: phản ứng oxi hoá – khử (cảnh có số oxi hoá theo quy tắc của bài, chất oxi hoá, chất khử, quá trình oxi hoá, quá trình khử, số electron trao đổi cho các phản ứng của thư viện)."),
    ("reactionEnthalpy", "HH10", [17], "Tên Bài 17: biến thiên enthalpy trong các phản ứng hoá học (cảnh tính ΔrH°298 theo nhiệt tạo thành, Bảng 17.1; chưa có phần tính theo năng lượng liên kết)."),
    ("halogens", "HH10", [21], "Tên Bài 21: nhóm halogen (cảnh có cấu hình lớp ngoài cùng, bán kính, độ âm điện, năng lượng ion hoá, trạng thái, màu, nhiệt độ nóng chảy và sôi từ F đến I)."),
    ("hydrogenHalides", "HH10", [22], "Tên Bài 22: hydrogen halide, muối halide (cảnh có độ dài, năng lượng liên kết H–X, nhiệt độ sôi, xu hướng tính acid; nhận biết ion halide chỉ có phản ứng tạo AgCl của thư viện)."),
    ("electronConfiguration", "HH10", [3], "Tên Bài 3: cấu trúc lớp vỏ electron nguyên tử."),
    ("orbitals", "HH10", [3], "Tên Bài 3: cấu trúc lớp vỏ electron nguyên tử."),
    ("collisionTheory", "HH10", [19], "Tên Bài 19: tốc độ phản ứng."),
    ("octetRule", "HH10", [10], "Tên Bài 10: quy tắc octet (cảnh đếm electron quanh mỗi nguyên tử của các phân tử, ion mẫu và tự tìm ngoại lệ)."),
    ("ionicBond", "HH10", [11], "Tên Bài 11: liên kết ion (cảnh nhường – nhận electron, cấu hình ion, công thức từ cân bằng điện tích; phần tinh thể NaCl ở chủ đề Tinh thể)."),
    ("covalentBond", "HH10", [12], "Tên Bài 12: liên kết cộng hoá trị (cảnh hiệu độ âm điện → loại liên kết theo Bảng 12.1, số liên kết σ và π)."),
    ("intermolecularForces", "HH10", [13], "Tên Bài 13: liên kết hydrogen và tương tác van der Waals (cảnh nhiệt độ sôi các hydride nhóm IVA–VIIA theo chu kì)."),
    ("chemicalEquilibrium", "HH11", [1], "Tên Bài 1: khái niệm về cân bằng hoá học."),
    ("diffusionOsmosis", "SH10", [10], "Tên Bài 10: trao đổi chất qua màng tế bào. Chỉ phần vận chuyển thụ động (khuếch tán, thẩm thấu), trên mô hình hai ngăn và ống chữ U, không phải màng tế bào thật."),
    ("mitosis", "SH10", [16], "Tên Bài 16: chu kì tế bào và nguyên phân."),
    ("meiosis", "SH10", [17], "Tên Bài 17: giảm phân."),
    ("centralDogma", "SH12", [2], "Tên Bài 2: quá trình truyền đạt thông tin di truyền (Bài 1 về DNA và tái bản: giáo viên quyết định)."),
    ("pointMutation", "SH12", [4], "Tên Bài 4: đột biến gene."),
    ("mendel", "SH12", [8, 9], "Tên Bài 8–9: học thuyết di truyền Mendel và mở rộng học thuyết Mendel (cảnh chỉ mở rộng tới trội không hoàn toàn)."),
    ("hardyWeinberg", "SH12", [18], "Tên Bài 18: di truyền học quần thể."),
    ("logisticGrowth", "SH12", [24], "Tên Bài 24: sinh thái học quần thể."),
    ("cellStructure", "SH10", [7, 8], "Tên Bài 7–8: tế bào nhân sơ và tế bào nhân thực."),
    ("uniformCircularMotion", "VL10", [31, 32], "Tên Bài 31–32: động học của chuyển động tròn đều; lực hướng tâm và gia tốc hướng tâm."),
    ("travellingWave", "VL11", [8, 9], "Tên Bài 8: mô tả sóng (biên độ, chu kì, tần số, tốc độ, bước sóng); tên Bài 9: sóng ngang, sóng dọc, sự truyền năng lượng của sóng cơ (cảnh một nguồn O, chọn sóng ngang hoặc sóng dọc)."),
    ("matterStructure", "VL12", [1], "Tên Bài 1: cấu trúc của chất, sự chuyển thể (bài học có hướng dẫn: dự đoán và các hoạt động phân loại, ghép; không có mô phỏng)."),
    ("gasKinetic", "VL12", [8], "Tên Bài 8: mô hình động học phân tử chất khí, chuyển động Brown, khí lí tưởng (bài học có hướng dẫn: dự đoán và các hoạt động ghép, phân loại)."),
    ("idealGas", "VL12", [9, 10, 11, 12], "Tên Bài 9: định luật Boyle (pV = hằng số, Bảng 9.1); Bài 10: định luật Charles (V/T = hằng số, Bảng 10.1); Bài 11: phương trình trạng thái, pV = nRT; Bài 12: áp suất khí theo mô hình động học phân tử, Ēđ = 3/2 kT."),
    ("magneticField", "VL12", [14], "Tên Bài 14: từ trường, đường sức từ, quy tắc nắm bàn tay phải (bài học có hướng dẫn: dự đoán và các hoạt động ghép, phân loại)."),
    ("magneticForce", "VL12", [15], "Tên Bài 15: lực từ tác dụng lên dây dẫn mang dòng điện, F = BIL sinα, cảm ứng từ, số liệu Bảng 15.1."),
    ("induction", "VL12", [16, 17], "Tên Bài 16: từ thông Φ = BS cosα, định luật Faraday và Lenz; Bài 17: máy phát điện xoay chiều, E₀ = NBSω, giá trị hiệu dụng."),
    ("inductionApplications", "VL12", [18], "Tên Bài 18: ứng dụng hiện tượng cảm ứng điện từ: máy biến áp, sạc không dây, đàn ghi ta điện, dòng điện Foucault (bài học có hướng dẫn)."),
    ("electromagneticField", "VL12", [19], "Tên Bài 19: điện từ trường, mô hình sóng điện từ (bài học có hướng dẫn)."),
    ("emWave", "VL12", [19], "Tên Bài 19 nêu sóng điện từ: λ = cT = c/f, sóng ngang với E, B vuông góc phương truyền (cùng chủ đề đã xếp VL11 Bài 11)."),
    ("nucleus", "VL12", [21, 22], "Tên Bài 21: cấu trúc hạt nhân, bán kính R = 1,2·10⁻¹⁵·A^(1/3) m, Bảng 21.1; Bài 22: phản ứng hạt nhân, độ hụt khối, năng lượng liên kết, phân hạch, tổng hợp."),
    ("radioactivity", "VL12", [23], "Tên Bài 23: hiện tượng phóng xạ, định luật phóng xạ, độ phóng xạ, Bảng 23.1, 23.2, an toàn phóng xạ."),
    ("nuclearIndustry", "VL12", [24], "Tên Bài 24: công nghiệp hạt nhân: nhà máy điện hạt nhân, y học hạt nhân, ứng dụng phóng xạ (bài học có hướng dẫn)."),
    ("esterLipid", "HH12", [1], "Tên Bài 1: ester – lipid: tên gọi, đồng phân, thủy phân, ester hóa, chất béo (Hình 1.2), xà phòng hóa, hydrogen hóa."),
    ("soapDetergent", "HH12", [2], "Tên Bài 2: xà phòng và chất giặt rửa (bài học có hướng dẫn)."),
    ("monosaccharides", "HH12", [4], "Tên Bài 4: carbohydrate, glucose và fructose (bài học có hướng dẫn)."),
    ("disaccharides", "HH12", [5], "Tên Bài 5: saccharose và maltose (bài học có hướng dẫn)."),
    ("polysaccharides", "HH12", [6], "Tên Bài 6: tinh bột và cellulose (bài học có hướng dẫn)."),
    ("amine", "HH12", [8], "Tên Bài 8: amine: bậc amine, tên gốc – chức và tên thay thế, đồng phân, Bảng 8.1, tính base, phản ứng với nitrous acid, nước bromine."),
    ("aminoAcidPeptide", "HH12", [9], "Tên Bài 9: amino acid và peptide: Bảng 9.1, dạng ion lưỡng cực, điện di, liên kết peptide, phản ứng màu biuret."),
    ("proteinEnzyme", "HH12", [10], "Tên Bài 10: protein và enzyme (bài học có hướng dẫn)."),
    ("polymerBasics", "HH12", [12], "Tên Bài 12: đại cương về polymer (bài học có hướng dẫn)."),
    ("polymerMaterials", "HH12", [13], "Tên Bài 13: vật liệu polymer (bài học có hướng dẫn)."),
    ("electrodePotential", "HH12", [15], "Tên Bài 15: thế điện cực và nguồn điện hóa học: Bảng 15.1, quy tắc α, pin Galvani, E°pin = E°cathode − E°anode."),
    ("electrolysis", "HH12", [16], "Tên Bài 16: điện phân (bài học có hướng dẫn)."),
    ("metalProperties", "HH12", [19], "Tên Bài 19: tính chất vật lí và tính chất hóa học của kim loại: kim loại với nước (E° < −0,414 V), dung dịch acid loãng (E° < 0), dung dịch muối theo Bảng 15.1; các số liệu vật lí sách nêu."),
    ("metalExtraction", "HH12", [20], "Tên Bài 20: kim loại trong tự nhiên và phương pháp tách kim loại (bài học có hướng dẫn)."),
    ("alloys", "HH12", [21], "Tên Bài 21: hợp kim (bài học có hướng dẫn)."),
    ("corrosion", "HH12", [22], "Tên Bài 22: sự ăn mòn kim loại (bài học có hướng dẫn)."),
    ("groupIA", "HH12", [24], "Tên Bài 24: nguyên tố nhóm IA: Bảng 24.1–24.3, xu hướng bán kính, nhiệt độ nóng chảy, nhiệt độ sôi, khối lượng riêng, độ cứng, phản ứng với nước, màu ngọn lửa."),
    ("groupIIA", "HH12", [25], "Tên Bài 25: nguyên tố nhóm IIA: Bảng 25.1–25.4, độ tan của hydroxide và muối, độ bền nhiệt của muối carbonate, nitrate."),
    ("transitionMetals", "HH12", [27], "Tên Bài 27: đại cương về kim loại chuyển tiếp dãy thứ nhất: Bảng 27.1, 27.2, 27.4, cấu hình electron của ion, chuẩn độ FeSO₄ bằng KMnO₄."),
    ("complexStructure", "HH12", [28], "Tên Bài 28: sơ lược về phức chất: nguyên tử trung tâm, phối tử, điện tích, Bảng 28.1 (mô hình 3D khi sách nêu dạng hình học)."),
    ("complexReactions", "HH12", [29], "Tên Bài 29: một số tính chất và ứng dụng của phức chất: dấu hiệu tạo phức, màu sắc, phản ứng thế phối tử."),
    ("dnaReplication", "SH12", [1], "Tên Bài 1: DNA và cơ chế tái bản DNA (bài học có hướng dẫn)."),
    ("lacOperon", "SH12", [3], "Tên Bài 3: điều hoà biểu hiện gene: operon lac, thí nghiệm của Monod và Jacob, câu 2 tr. 21."),
    ("geneTechnology", "SH12", [5], "Tên Bài 5: công nghệ gene (bài học có hướng dẫn)."),
    ("sexLinkage", "SH12", [10], "Tên Bài 10: di truyền giới tính và di truyền liên kết với giới tính: XX – XY, phép lai thuận nghịch của Morgan (Hình 10.2)."),
    ("geneLinkage", "SH12", [11], "Tên Bài 11: liên kết gene và hoán vị gene: lai phân tích của Morgan, tần số hoán vị gene, câu 2 tr. 59."),
    ("chromosomeMutation", "SH12", [12], "Tên Bài 12: đột biến nhiễm sắc thể: cấu trúc (Hình 12.1), lệch bội, đa bội, hội chứng Down theo tuổi mẹ."),
    ("humanGenetics", "SH12", [13], "Tên Bài 13: di truyền học người và di truyền y học (bài học có hướng dẫn)."),
    ("extranuclearInheritance", "SH12", [15], "Tên Bài 15: di truyền gene ngoài nhân (bài học có hướng dẫn)."),
    ("genotypeEnvironment", "SH12", [16], "Tên Bài 16: tương tác giữa kiểu gene với môi trường và thành tựu chọn giống (bài học có hướng dẫn)."),
    ("evolutionEvidence", "SH12", [19, 22], "Tên Bài 19: các bằng chứng tiến hoá (Bảng 19.1, cytochrome C); Bài 22: tiến hoá lớn và quá trình phát sinh chủng loại (Bảng 22.1, các đại địa chất)."),
    ("darwinSelection", "SH12", [20], "Tên Bài 20: quan niệm của Darwin về chọn lọc tự nhiên và hình thành loài (bài học có hướng dẫn)."),
    ("modernSynthesis", "SH12", [21], "Tên Bài 21: học thuyết tiến hoá tổng hợp hiện đại (bài học có hướng dẫn)."),
    ("ecologicalFactors", "SH12", [23], "Tên Bài 23: môi trường và các nhân tố sinh thái: quy luật giới hạn sinh thái với ví dụ nhiệt độ của sách."),
    ("community", "SH12", [26], "Tên Bài 26: quần xã sinh vật (bài học có hướng dẫn)."),
    ("ecosystem", "SH12", [28], "Tên Bài 28: hệ sinh thái (bài học có hướng dẫn)."),
    ("ecosystemEnergy", "SH12", [29], "Tên Bài 29: trao đổi vật chất và chuyển hoá năng lượng trong hệ sinh thái: tháp sinh thái Hình 29.6, hiệu suất sinh thái."),
    ("succession", "SH12", [30], "Tên Bài 30: diễn thế sinh thái (bài học có hướng dẫn)."),
    ("biosphere", "SH12", [31], "Tên Bài 31: sinh quyển, khu sinh học và chu trình sinh – địa – hoá (bài học có hướng dẫn)."),
    ("conservation", "SH12", [33], "Tên Bài 33: sinh thái học phục hồi và bảo tồn đa dạng sinh vật (bài học có hướng dẫn)."),
    ("sustainability", "SH12", [34], "Tên Bài 34: phát triển bền vững (bài học có hướng dẫn)."),
    ("heatAndPhase", "VL12", [2, 3, 4, 5, 6], "Tên Bài 2: nội năng, định luật I (ΔU = A + Q); Bài 3: nhiệt độ, thang nhiệt độ; Bài 4: nhiệt dung riêng (Q = mcΔT); Bài 5: nhiệt nóng chảy riêng (Q = λm); Bài 6: nhiệt hóa hơi riêng (Q = Lm), số liệu Bảng 4.1, 5.1, 6.1."),
    ("emWave", "VL11", [11], "Tên Bài 11: sóng điện từ (vectơ E, B vuông góc với phương truyền; λ = c/f; thang sóng điện từ theo Bảng 11.1)."),
    ("interference", "VL11", [12], "Tên Bài 12: giao thoa sóng (cảnh có hai nguồn cùng pha trên mặt nước; phần phách là mở rộng)."),
    ("dcCircuit", "VL11", [23, 24, 25], "Tên Bài 23–25: điện trở, định luật Ohm, nguồn điện, năng lượng và công suất điện (cảnh có nguồn E, r và 1–3 điện trở)."),
    ("standingWave", "VL11", [13], "Tên Bài 13: sóng dừng (cảnh chỉ có dây hai đầu cố định)."),
    ("electricField", "VL11", [16, 17, 18], "Tên Bài 16–18: lực tương tác giữa các điện tích, khái niệm điện trường, điện trường đều."),
    ("halideAlcoholPhenol", "HH11", [19, 20, 21], "Tên Chương 5 và các Bài 19 (dẫn xuất halogen), 20 (alcohol), 21 (phenol): bảng nhiệt độ sôi, độ tan, so sánh với hydrocarbon, ether; năng lượng liên kết C–X; phản ứng tách theo quy tắc Zaitsev; phản ứng trong sách."),
    ("carbonylAcid", "HH11", [23, 24], "Tên Bài 23: hợp chất carbonyl; tên Bài 24: carboxylic acid (Bảng 23.1, 24.2, 24.3; so sánh nhiệt độ sôi alkane, aldehyde, alcohol, acid; độ phân li tính từ Ka; phản ứng trong sách)."),
    ("hydrocarbons", "HH11", [15, 16, 17], "Tên Bài 15: alkane; tên Bài 16: hydrocarbon không no (alkene, alkyne); tên Bài 17: arene (công thức chung, bảng tính chất vật lí, phương trình đốt cháy, phản ứng trong sách)."),
    ("organicBasics", "HH11", [10, 12, 13], "Tên Bài 10: hợp chất hữu cơ và hóa học hữu cơ (nhóm chức, phổ hồng ngoại); tên Bài 12: công thức phân tử hợp chất hữu cơ; tên Bài 13: cấu tạo hóa học hợp chất hữu cơ (công thức cấu tạo, đồng phân)."),
    ("organicSeparation", "HH11", [11], "Tên Bài 11: phương pháp tách biệt và tinh chế hợp chất hữu cơ (bài học có hướng dẫn: dự đoán, ghép đôi, xếp thứ tự; không có mô phỏng)."),
    ("nitrogenSulfur", "HH11", [4, 5, 6, 7, 8], "Tên Bài 4–8 nêu các chất mà bài có thẻ chất và đặt lên trục số oxi hóa: nitrogen (Bài 4), ammonia và muối ammonium (Bài 5), hợp chất của nitrogen với oxygen (Bài 6), sulfur và sulfur dioxide (Bài 7), sulfuric acid và muối sulfate (Bài 8)."),
    ("aqueousEquilibrium", "HH11", [2], "Tên Bài 2: cân bằng trong dung dịch nước (pH, tích số ion của nước, chất chỉ thị theo Bảng 2.1)."),
    ("electricPotential", "VL11", [19, 20], "Tên Bài 19: thế năng điện; tên Bài 20: điện thế (cảnh điện tích dời từ M đến N giữa hai bản phẳng: V = Eh, U_MN, A = qU_MN)."),
    ("capacitor", "VL11", [21], "Tên Bài 21: tụ điện (một tụ, bộ tụ ghép nối tiếp hoặc song song, năng lượng của tụ)."),
    ("electricCurrent", "VL11", [22], "Tên Bài 22: cường độ dòng điện (I = Δq/Δt, I = Snve trong dây kim loại)."),
    ("cellToDna", "SH10", [8], "Tên Bài 8: tế bào nhân thực (cấp tế bào và nhân của bài phóng to). Không xếp Bài 7 (tế bào nhân sơ): bài chỉ có tế bào nhân thực, dù thang kích thước H 7.1 của Bài 7 là một nguồn số liệu."),
    ("cellToDna", "SH12", [7], "Tên Bài 7: cấu trúc và chức năng của nhiễm sắc thể (cấp NST kép, sợi nhiễm sắc, nucleosome, DNA)."),
    ("crystalStructure", "HH12", [18], "Tên Bài 18: cấu tạo và liên kết trong tinh thể kim loại (cảnh có thêm tinh thể NaCl; Bài 11 Hoá học 10 tên là liên kết ion, không nêu tinh thể nên không xếp)."),
    ("forcedOscillation", "VL11", [6], "Tên Bài 6: dao động tắt dần, dao động cưỡng bức, hiện tượng cộng hưởng (cảnh lò xo nằm ngang có cản và ngoại lực điều hoà)."),
    ("cellElements", "SH10", [4], "Tên Bài 4: các nguyên tố hoá học và nước (cảnh: tỉ lệ khối lượng các nguyên tố trong cơ thể người theo H 4.1, vai trò nguyên tố đa lượng, vi lượng, carbon; nhiệt dung riêng và nhiệt bay hơi của nước)."),
    ("biomolecules", "SH10", [5], "Tên Bài 5: các phân tử sinh học (bốn nhóm carbohydrate, lipid, protein, nucleic acid; đơn phân; mỗi nhóm một phân tử 3D lấy từ PubChem)."),
    ("microbeGrowth", "SH10", [21], "Tên Bài 21: trao đổi chất, sinh trưởng và sinh sản ở vi sinh vật. Chỉ phần II sinh trưởng của quần thể vi khuẩn (Nₜ = N₀ × 2ⁿ, bốn pha nuôi cấy không liên tục); chưa có phần trao đổi chất và sinh sản."),
    ("virusStructure", "SH10", [24], "Tên Bài 24: khái quát về virus (cấu tạo: lõi nucleic acid, vỏ capsid, vỏ ngoài; năm giai đoạn nhân lên)."),
    ("levelsOfLife", "SH10", [3], "Tên Bài 3: các cấp độ tổ chức của thế giới sống (bài học có hướng dẫn: dự đoán, xếp thứ tự, ghép đôi; không có mô phỏng)."),
    ("cellSignalling", "SH10", [12], "Tên Bài 12: truyền tin tế bào (bài học có hướng dẫn: dự đoán, xếp thứ tự, ghép đôi; không có mô phỏng)."),
    ("organismMetabolism", "SH11", [1], "Tên Bài 1: khái quát về trao đổi chất và chuyển hóa năng lượng (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("plantWaterMinerals", "SH11", [2], "Tên Bài 2: trao đổi nước và khoáng ở thực vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("plantPhotosynthesis", "SH11", [4], "Tên Bài 4: quang hợp ở thực vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("plantRespiration", "SH11", [6], "Tên Bài 6: hô hấp ở thực vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("animalNutrition", "SH11", [8], "Tên Bài 8: dinh dưỡng và tiêu hóa ở động vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("animalRespiration", "SH11", [9], "Tên Bài 9: hô hấp ở động vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("animalCirculation", "SH11", [10], "Tên Bài 10: tuần hoàn ở động vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("immunity", "SH11", [12], "Tên Bài 12: miễn dịch ở người và động vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("excretionHomeostasis", "SH11", [13], "Tên Bài 13: bài tiết và cân bằng nội môi (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("responseOverview", "SH11", [14], "Tên Bài 14: khái quát về cảm ứng ở sinh vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("plantResponse", "SH11", [15], "Tên Bài 15: cảm ứng ở thực vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("animalResponse", "SH11", [17], "Tên Bài 17: cảm ứng ở động vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("animalBehaviour", "SH11", [18], "Tên Bài 18: tập tính ở động vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("growthOverview", "SH11", [19], "Tên Bài 19: khái quát về sinh trưởng và phát triển ở sinh vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("plantGrowth", "SH11", [20], "Tên Bài 20: sinh trưởng và phát triển ở thực vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("animalGrowth", "SH11", [22], "Tên Bài 22: sinh trưởng và phát triển ở động vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("reproductionOverview", "SH11", [24], "Tên Bài 24: khái quát về sinh sản ở sinh vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("plantReproduction", "SH11", [25], "Tên Bài 25: sinh sản ở thực vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("animalReproduction", "SH11", [27], "Tên Bài 27: sinh sản ở động vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("bodyIntegration", "SH11", [28], "Tên Bài 28: mối quan hệ giữa các quá trình sinh lí trong cơ thể sinh vật (bài học có hướng dẫn: dự đoán và các hoạt động xếp thứ tự, phân loại, ghép; không có mô phỏng)."),
    ("metabolismEnergy", "SH10", [13], "Tên Bài 13: khái quát về chuyển hoá vật chất và năng lượng (bài học có hướng dẫn: dự đoán, phân loại, xếp thứ tự; không có mô phỏng)."),
    ("breakdownSynthesis", "SH10", [14], "Tên Bài 14: phân giải và tổng hợp các chất trong tế bào (bài học có hướng dẫn: dự đoán, ghép đôi, phân loại; không có mô phỏng)."),
    ("cellTechnology", "SH10", [19], "Tên Bài 19: công nghệ tế bào (bài học có hướng dẫn: dự đoán, xếp thứ tự, ghép đôi; không có mô phỏng)."),
    ("microbeDiversity", "SH10", [20], "Tên Bài 20: sự đa dạng và phương pháp nghiên cứu vi sinh vật (bài học có hướng dẫn: dự đoán, phân loại, ghép đôi; không có mô phỏng)."),
    ("microbeApplications", "SH10", [22], "Tên Bài 22: vai trò và ứng dụng của vi sinh vật (bài học có hướng dẫn: dự đoán, ghép đôi, phân loại; không có mô phỏng)."),
    ("virusDiseases", "SH10", [25], "Tên Bài 25: một số bệnh do virus và các thành tựu nghiên cứu ứng dụng virus (bài học có hướng dẫn: dự đoán, ghép đôi, phân loại; không có mô phỏng)."),
]

# Not placed (title not clear, or no lesson): (topic, subject, candidates, reason).
UNPLACED = [
    ("inclinedPlane", "physics", "VL10 Bài 13, 15, 18", "Không bài nào có tên về mặt phẳng nghiêng; cảnh dùng cùng mô hình với \"Các định luật Newton\" (định luật 2 Newton, lực ma sát)."),
    ("pulley", "physics", "VL10 Bài 17", "Không bài nào có tên về ròng rọc; tên Bài 17 có nêu lực căng (cảnh tính lực căng dây) nhưng không nêu hệ ròng rọc."),
    ("bohrModel", "chemistry", "HH10 Bài 1 hoặc 3", "Không bài nào có tên về mô hình Bohr; chưa rõ thuộc Bài 1 hay Bài 3."),
    ("molecule3d", "chemistry", "—", "Không bài nào trong ba cuốn Hoá học có tên về hình học phân tử 3D."),
    ("vsepr", "chemistry", "—", "Không bài nào trong ba cuốn Hoá học có tên về mô hình VSEPR."),
    ("bondPolarity", "chemistry", "HH10 Bài 11, 12", "Tên Bài 11–12 là liên kết ion và liên kết cộng hoá trị, không nêu độ phân cực."),
    ("reactionLibrary", "chemistry", "—", "Thư viện nhiều phản ứng, không ứng với một bài."),
    ("equationBalancing", "chemistry", "HH10 Bài 15", "Không bài nào có tên về cân bằng phương trình; Bài 15 (phản ứng oxi hoá – khử) chỉ liên quan một phần."),
    ("maxwellBoltzmann", "chemistry", "VL12 Bài 8, 12 (sách Vật lí; trong app chủ đề thuộc Hoá học)", "Không bài nào trong ba cuốn Hoá học có tên về phân bố Maxwell–Boltzmann; hai bài Vật lí 12 nói về mô hình động học phân tử chất khí."),
    ("michaelisMenten", "biology", "SH10 Bài 13–15", "Không bài nào có tên về động học enzyme."),
    ("lotkaVolterra", "biology", "SH12 Bài 26", "Tên Bài 26 là quần xã sinh vật, không nêu quan hệ con mồi – vật ăn thịt."),
    ("acidBaseTitration", "chemistry", "HH11 Bài 2", "Tên Bài 2 là cân bằng trong dung dịch nước, không nêu chuẩn độ acid – base."),
    ("geneticDrift", "biology", "SH12 Bài 18, 21", "Tên Bài 18, 21 là di truyền học quần thể và học thuyết tiến hoá tổng hợp hiện đại, không nêu phiêu bạt di truyền."),
    ("keplerOrbit", "physics", "— (ngoài 9 cuốn; có thể thuộc chuyên đề Vật lí 11 “Trường hấp dẫn”)", "Không bài nào trong ba cuốn Vật lí có tên về định luật Kepler; chuyên đề học tập không thuộc 9 cuốn nên giáo viên kiểm."),
    ("fourierSeries", "physics", "VL11 Bài 13 (mở rộng)", "Không bài nào có tên về hoạ âm hay chuỗi Fourier; hoạ âm của dây chỉ là một phần của Bài 13 (sóng dừng)."),
]

# Lessons of 0.8.0 Part A (plan #37 §4.2): listed in the document before their topics exist.
PART_A = {
    ("VL10", 31): "(a) Chuyển động tròn đều", ("VL10", 32): "(a) Chuyển động tròn đều",
    ("VL11", 13): "(b) Sóng dừng trên dây",
    ("VL11", 16): "(d) Điện trường", ("VL11", 17): "(d) Điện trường", ("VL11", 18): "(d) Điện trường",
    ("VL11", 23): "(e) Mạch điện một chiều, chuyển sang 0.8.1", ("VL11", 24): "(e) Mạch điện một chiều, chuyển sang 0.8.1",
    ("VL11", 25): "(e) Mạch điện một chiều, chuyển sang 0.8.1",
    ("SH10", 7): "Sinh (a) Tế bào nhân sơ và nhân thực", ("SH10", 8): "Sinh (a) Tế bào nhân sơ và nhân thực",
}
SUBJECT_VI = {"physics": "Vật lí", "chemistry": "Hoá học", "biology": "Sinh học"}
KIND_VI = {"theory": "Lí thuyết", "intro": "Mở đầu môn học", "practice": "Thực hành", "review": "Ôn tập", "exercise": "Bài tập", "project": "Dự án", "career": "Ngành nghề"}


def kind_of(book: str, number, title: str) -> str:
    if number is None:
        return "intro"
    if (book, number) in KIND_BY_NUMBER:
        return KIND_BY_NUMBER[(book, number)]
    for prefix, kind in KIND_PREFIXES:
        if title.startswith(prefix):
            return kind
    return "theory"


def topic_titles() -> dict:
    """Vietnamese topic names from the app's own i18n file (the source of truth)."""
    text = VI.read_text(encoding="utf-8")
    block = re.search(r"\n  topics: \{\n(.*?)\n  \},", text, re.S)
    assert block, "topics group not found in vi.ts"
    return dict(re.findall(r"^\s+(\w+): '([^']*)',", block.group(1), re.M))


def build():
    books = []
    for book_id, subject, grade, title, slug, pages in BOOKS:
        chapters = []
        for printed, label, part, lessons in TOC[book_id]:
            chapter = {"label": label, "printed": printed}
            if part:
                chapter["part"] = part
            chapter["lessons"] = [
                {"number": n, "title": t, "page": p, "kind": kind_of(book_id, n, t)} for n, t, p in lessons
            ]
            chapters.append(chapter)
        numbered = [l for c in chapters for l in c["lessons"] if l["number"] is not None]
        assert [l["number"] for l in numbered] == list(range(1, len(numbered) + 1)), book_id
        books.append({
            "id": book_id, "subject": subject, "grade": grade, "title": title, "url": READER + slug,
            "tocPages": pages, "chapters": chapters,
            "counts": {"total": len(numbered), "theory": sum(l["kind"] == "theory" for l in numbered)},
        })
    by_id = {b["id"]: b for b in books}
    items = []
    for topic, book_id, lessons, reason in PLACEMENTS:
        # gradeView orders topics by their first lesson.
        assert lessons == sorted(set(lessons)), (topic, lessons)
        book = by_id[book_id]
        chapters = {c["label"] for c in book["chapters"] for l in c["lessons"] if l["number"] in lessons}
        found = {l["number"] for c in book["chapters"] for l in c["lessons"]}
        assert set(lessons) <= found and len(chapters) == 1, (topic, chapters)
        items.append({
            "topic": topic, "subject": book["subject"], "grade": book["grade"], "book": book_id,
            "chapter": chapters.pop(), "lessons": lessons, "reason": reason, "review_status": "pending",
        })
    placed = {p["topic"] for p in items}
    unplaced = []
    for topic, subject, candidates, reason in UNPLACED:
        assert topic not in placed, topic
        unplaced.append({"topic": topic, "subject": subject, "reason": f"{reason} Bài có thể liên quan: {candidates}.",
                         "review_status": "pending"})
    return {
        "dataset": "curriculum_kntt",
        "version": 1,
        "review_status": "pending",
        "accessed": ACCESSED,
        "source": {
            "id": "nxbgd-kntt-toc",
            "citation": "SGK Vật lí, Hoá học, Sinh học 10–12 \"Kết nối tri thức với cuộc sống\" (NXB Giáo dục Việt Nam), mục lục bản đọc trên trang tập huấn NXBGD (ảnh trang tải lên tháng 4/2026)",
            "url": "https://taphuan.nxbgd.vn/",
        },
        "generated_by": "scripts/data/gen_curriculum_kntt.py",
        "books": books,
        "items": items,
        "unplaced": unplaced,
    }


def markdown(data: dict) -> str:
    names = topic_titles()
    books = data["books"]
    by_lesson, reasons = {}, {}
    for p in data["items"]:
        for n in p["lessons"]:
            by_lesson.setdefault((p["book"], n), []).append(names.get(p["topic"], p["topic"]))
            reasons.setdefault((p["book"], n), []).append((names.get(p["topic"], p["topic"]), p["reason"]))
    out = [
        "# Đối chiếu SimLab với SGK \"Kết nối tri thức với cuộc sống\"",
        "",
        "> **Tệp sinh tự động** bởi `scripts/data/gen_curriculum_kntt.py` (cùng nguồn với",
        "> `data/curriculum_kntt.json`, dữ liệu cho thanh chia lớp của thư viện, việc (g2) của #37). Không sửa tay: sửa script rồi chạy",
        "> `python scripts/data/gen_curriculum_kntt.py`. **Mọi dòng đang chờ giáo viên duyệt** (`review_status: \"pending\"`,",
        "> DATA_REVIEW mục 12 và các dòng `KNTT-*`).",
        "",
        "## Nguồn và cách đọc",
        "",
        "- **Sách:** Vật lí, Hoá học, Sinh học lớp 10, 11, 12 bộ \"Kết nối tri thức với cuộc sống\", NXB Giáo dục Việt Nam.",
        f"- **Nguồn chính thức:** mục lục (trang in số 4, có cuốn sang trang 5) trong sách đọc trực tuyến trên trang tập huấn của NXB Giáo dục, ảnh trang tải lên tháng 4/2026. **Ngày truy cập: {data['accessed']}.**",
        "- **Cách đọc:** `hanhtrangso.nxbgd.vn` là ứng dụng JavaScript nên không đọc được; trang `taphuan.nxbgd.vn` đọc được bằng `curl` thường (có kiểm chứng chỉ, không dùng `-k`): lấy địa chỉ ảnh trang trong trang đọc sách rồi xem ảnh.",
        "- **Chép gì:** chỉ tên chương và tên bài, nguyên văn bản in (mục lục in tên chương bằng chữ hoa; bảng dưới viết lại chữ thường, cùng từ). Không chép nội dung sách. Các trang phụ (vietjack, loigiaihay…) lệch bản in ở vài tên bài nên không dùng.",
        "- **Cần giáo viên xác nhận:** SimLab đối chiếu theo bản in nào (năm, lần tái bản); mỗi chủ đề có thật sự ứng với bài đã ghi không (chủ đề có thể chỉ ứng với một phần của bài).",
        "",
        "| Sách | Địa chỉ đọc |",
        "| --- | --- |",
    ]
    out += [f"| {b['title']} | {b['url']} |" for b in books]
    out += [
        "",
        "## Số bài",
        "",
        "Bài **lí thuyết** = mọi bài trừ mở đầu môn học, thực hành, ôn tập, bài tập (kể cả \"Một số ví dụ về cách giải…\"), dự án, ngành nghề.",
        "",
        "| Sách | Số bài | Lí thuyết | Lí thuyết có chủ đề SimLab |",
        "| --- | --- | --- | --- |",
    ]
    total = theory = covered = 0
    for b in books:
        t = sum(1 for c in b["chapters"] for l in c["lessons"] if l["number"] is not None and l["kind"] == "theory" and (b["id"], l["number"]) in by_lesson)
        out.append(f"| {b['title']} | {b['counts']['total']} | {b['counts']['theory']} | {t} |")
        total += b["counts"]["total"]
        theory += b["counts"]["theory"]
        covered += t
    out += [f"| **Cộng** | **{total}** | **{theory}** | **{covered}** |", "", "Các chỗ đếm có thể khác (giáo viên chọn):", ""]
    out += [f"- {n}" for n in COUNT_NOTES]
    out += [
        "",
        "## Bài SGK ↔ chủ đề SimLab",
        "",
        "Gồm **mọi bài** trong mục lục của 9 cuốn (kể cả bài SimLab chưa có; #54 mục 7). Cột \"Chủ đề SimLab\" là đề xuất, chờ giáo viên duyệt; \"chưa có\" là bài SimLab chưa có chủ đề nào.",
        "",
        "| Sách | Chương | Bài | Tên bài | Trang | Loại | Chủ đề SimLab | Ghi chú | review_status |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for b in books:
        for c in b["chapters"]:
            for l in c["lessons"]:
                key = (b["id"], l["number"])
                planned = PART_A.get(key)
                status = ", ".join(by_lesson.get(key, [])) or (f"chưa có — kế hoạch {planned}" if planned else "chưa có")
                pairs = reasons.get(key, [])
                if len({r for _, r in pairs}) > 1:
                    note = " ".join(f"{name}: {r}" for name, r in pairs)
                else:
                    note = pairs[0][1] if pairs else ("Bài của 0.8.0 Phần A (#37 mục 4.2)." if planned else "")
                number = "" if l["number"] is None else l["number"]
                out.append(f"| {b['title']} | {c['label']} | {number} | {l['title']} | {l['page']} | {KIND_VI[l['kind']]} | {status} | {note} | pending |")
    out += [
        "",
        "## Chủ đề chưa xếp lớp",
        "",
        "Tên bài SGK chưa nói rõ chủ đề, hoặc không có bài nào: để \"Chưa xếp lớp\" cho tới khi giáo viên chọn (khi thư viện có thanh chia lớp, các chủ đề này chỉ hiện ở \"Tất cả\").",
        "",
        "| Môn | Chủ đề SimLab | Lí do | review_status |",
        "| --- | --- | --- | --- |",
    ]
    out += [f"| {SUBJECT_VI[u['subject']]} | {names.get(u['topic'], u['topic'])} | {u['reason']} | pending |" for u in data["unplaced"]]
    return "\n".join(out) + "\n"


def main() -> None:
    data = build()
    OUT_JSON.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    OUT_MD.write_text(markdown(data), encoding="utf-8", newline="\n")
    counts = ", ".join(f"{b['id']} {b['counts']['total']}/{b['counts']['theory']}" for b in data["books"])
    print(f"wrote {len(data['items'])} placements, {len(data['unplaced'])} unplaced; books (total/theory): {counts}")


if __name__ == "__main__":
    main()
