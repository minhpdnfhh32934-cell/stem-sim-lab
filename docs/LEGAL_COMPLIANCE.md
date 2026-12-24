# Tuân thủ pháp lý và điều khoản (PROMPT_PHAN_2 A3)

> **Cập nhật 12/10/2026:** bản thử nghiệm THPT (dưới 18 tuổi) đã bỏ theo quyết định của người dùng.
> Các mục nói về "bản THPT" bên dưới chỉ còn giá trị tham khảo. Người dưới 18 vẫn có thể mở app
> và trả lời "Tôi chưa đủ 18 tuổi" (AI tắt, mô phỏng dùng được); người dùng tự quyết định có cho
> học sinh dưới 18 thử app hay không.

> **Đây không phải tư vấn pháp lý.** Tài liệu chỉ liệt kê những gì đã tra được (có nguồn và ngày
> tra) và những điểm **người dùng / nhà trường / phụ huynh phải tự xác nhận**. Không có kết luận
> "đã hợp pháp" nào ở đây. Điều khoản và luật có thể thay đổi: tra lại trước mỗi đợt thử nghiệm.
>
> Ngày tra cứu: **2026-10-05** (mục 2c: **2026-10-06**). Mục ghi **CHƯA KIỂM CHỨNG** là chưa tìm
> được nguồn gốc rõ ràng.

## 1. Điều khoản Google Gemini API (bản chính)

Nguồn: Gemini API Additional Terms of Service — https://ai.google.dev/gemini-api/terms (sửa đổi
gần nhất 2026-04-28, tra 2026-10-05).

| Nội dung tra được                                                                                                                                                                        | Ứng dụng đã làm                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Người dùng API phải **từ 18 tuổi**; không dùng API trong ứng dụng "hướng tới hoặc có khả năng được dùng bởi" người dưới 18 tuổi.                                                         | Bản chính hỏi "Tôi đủ 18 tuổi" ngay lần đầu; chưa xác nhận thì Rust **từ chối lưu khóa** và từ chối mọi lời gọi AI.                  |
| Gói **miễn phí**: nội dung gửi lên có thể được dùng để cải thiện sản phẩm của Google và có thể được người thật đọc. Gói **trả phí**: không dùng để cải thiện, chỉ lưu để chống lạm dụng. | Trang "Quyền riêng tư & dùng AI an toàn" nói rõ điều này; ứng dụng chặn đề bài có số điện thoại, email, số căn cước, họ tên/địa chỉ. |
| Việt Nam nằm trong danh sách khu vực được dùng.                                                                                                                                          | —                                                                                                                                    |
| Bản thử nghiệm THPT (người dưới 18 tuổi): **không được có Gemini**.                                                                                                                      | Mã Gemini không được biên dịch vào bản pilot (test Rust `pilot_edition_has_no_gemini` + `scripts/edition-bundle.mjs`).               |

## 2. Điều khoản Anthropic (Claude API)

Nguồn: Commercial Terms of Service (2025-06-17) — https://www.anthropic.com/legal/commercial-terms;
Usage Policy (2025-09-15) — https://www.anthropic.com/legal/aup; bài hướng dẫn về sản phẩm có
người dùng dưới 18 tuổi — https://support.claude.com/en/articles/9307344.

| Nội dung tra được                                                                                                                                                                                       | Ứng dụng đã làm                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Khách hàng API có thể là cá nhân; Commercial Terms ghi là dịch vụ cho doanh nghiệp/nhà phát triển ("not for consumer use"). **CHƯA KIỂM CHỨNG** có điều khoản độ tuổi riêng cho người mở tài khoản API. | Khóa Claude do **người lớn trả phí** tạo: sinh viên từ 18 tuổi hoặc phụ huynh (quyết định của người dùng, 2026-10-05). Người đó là khách hàng của Anthropic.                                                           |
| Sản phẩm phục vụ người dưới 18 tuổi nên có: xác minh tuổi, lọc/kiểm duyệt nội dung, giám sát và báo cáo, tài liệu hướng dẫn, system prompt an toàn cho trẻ em.                                          | Cổng năm sinh + đồng ý của phụ huynh + PIN người giám sát; kiểm duyệt hai chiều; nhật ký sự cố + nút báo cáo; trang hướng dẫn dùng AI an toàn; dòng an toàn trong system prompt (`SAFETY_RULES`, `src/ai/prompts.ts`). |
| **Bắt buộc** cho người dùng biết họ đang tương tác với AI; nên công bố việc tuân thủ luật bảo vệ trẻ em.                                                                                                | Nhãn "Nội dung do AI hỗ trợ" trên bảng đọc đề và đoạn diễn giải. Việc công bố tuân thủ: **cần người dùng quyết định** (xem mục 6).                                                                                     |
| Anthropic có thể kiểm tra và đình chỉ tài khoản vi phạm.                                                                                                                                                | —                                                                                                                                                                                                                      |
| Dữ liệu API mặc định không dùng để huấn luyện, xóa sau 30 ngày; nội dung bị gắn cờ vi phạm có thể giữ tới 2 năm.                                                                                        | Nêu trong trang Quyền riêng tư.                                                                                                                                                                                        |
| Việt Nam là quốc gia được hỗ trợ.                                                                                                                                                                       | —                                                                                                                                                                                                                      |

## 2b. Nhà cung cấp AI miễn phí dự phòng (tra 2026-10-05)

Người dùng quyết định (2026-10-05) cho phép thêm nhà cung cấp miễn phí khi hết lượt trả phí, kể cả
cho bản thử nghiệm THPT. Điều khoản tra được (nguồn chính; trích dẫn ngắn):

| Nhà cung cấp              | Độ tuổi chủ tài khoản                             | Ứng dụng có người dưới 18 dùng                                                                        | Dữ liệu (gói miễn phí)                                                                                                                        | Nguồn                                                                                                                                                   |
| ------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Groq**                  | "You must be 18 years of age or older"            | Được; "Customer will be solely responsible" cho việc tuân thủ luật về người dưới tuổi trưởng thành    | "Groq is not permitted to use Inputs or Outputs for training"; lưu tối đa 30 ngày để vận hành/chống lạm dụng, có tùy chọn Zero Data Retention | console.groq.com/docs/legal/services-agreement (Last Modified 2026-06-22); console.groq.com/docs/your-data; giới hạn: console.groq.com/docs/rate-limits |
| **Cloudflare Workers AI** | Không nêu                                         | Không nêu (im lặng — **không** phải cho phép rõ ràng)                                                 | "Cloudflare does not use any Customer Content to train generative AI tools"; mô hình bên thứ ba có thể kèm giấy phép riêng                    | cloudflare.com/service-specific-terms-developer-platform (hiệu lực 2026-09-28)                                                                          |
| **Mistral** (Experiment)  | Từ 13 tuổi, trẻ vị thành niên cần phép của cha mẹ | Không được để trẻ vị thành niên dùng "without legally adequate consent from their parent or guardian" | **Mặc định dùng để huấn luyện**, tắt được trong Admin > Privacy                                                                               | legal.mistral.ai/terms/commercial-terms-of-service (2026-09-25); help.mistral.ai bài 455206, 455207                                                     |
| Alibaba Model Studio      | 18+                                               | "Minors must not use…"                                                                                | —                                                                                                                                             | Chính sách quyền riêng tư quốc tế (2026-09-04)                                                                                                          |
| GitHub Models             | —                                                 | —                                                                                                     | Đã ngừng 2026-07-30                                                                                                                           | docs.github.com                                                                                                                                         |

Giới hạn Groq gói miễn phí (2026-10-05): `openai/gpt-oss-120b`, `openai/gpt-oss-20b`,
`qwen/qwen3.8-27b`: 30 yêu cầu/phút, 1 000/ngày, 8 000 token/phút, 200 000 token/ngày. Có cần thẻ
ngân hàng không: **CHƯA KIỂM CHỨNG**. Danh sách quốc gia của Groq: không tìm thấy (chỉ có điều khoản
kiểm soát xuất khẩu Mỹ) — **CHƯA KIỂM CHỨNG** Việt Nam có được dùng hay không.

Điểm cần xác nhận thêm (bổ sung vào mục 6):

- Người lớn tạo khóa Groq (18+) chấp nhận điều khoản Groq và trách nhiệm tuân thủ luật khi học
  sinh dưới 18 tuổi dùng ứng dụng qua khóa đó.
- Phiếu đồng ý phải liệt kê thêm nhà cung cấp dự phòng (Groq) là nơi nhận nội dung đề bài.
- Với Cloudflare: điều khoản không nói về độ tuổi — cần xác nhận trước khi dùng cho học sinh.

## 2c. Dịch vụ giọng nói cho "Dạy học bằng AI" (tra 2026-10-06, giai đoạn T0)

So sánh đầy đủ và đề xuất: `docs/VOICE_BENCHMARK.md`. Chỉ ghi điều khoản ở đây.

| Dịch vụ                        | Điều tra được (trích ngắn)                                                                                                                                                                                                                                                                                                                                                                  | Nguồn                                                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gemini TTS / Live / Transcribe | Cùng điều khoản Gemini API (mục 1): từ 18 tuổi, không dùng cho dịch vụ có khả năng được người dưới 18 dùng. Gói miễn phí: nội dung (kể cả âm thanh) dùng để cải thiện sản phẩm, có thể có người đọc. Nội dung lưu 55 ngày để chống lạm dụng. Âm thanh tạo ra có thủy vân SynthID. Chính sách cấm mạo danh người thật để lừa dối.                                                            | ai.google.dev/gemini-api/terms; …/docs/usage-policies (2026-06-09); policies.google.com/terms/generative-ai/use-policy; blog.google (TTS 3.8, 2026-09-23)                 |
| Microsoft Azure AI Speech      | Product Terms và trang quyền riêng tư của Speech **không nói** về người dưới 18 (im lặng). Code of Conduct (2026-05-01) yêu cầu cho người dùng biết giọng là giọng tổng hợp; có quy tắc riêng cho "Voice Features" — **chưa rõ** có áp dụng cho giọng có sẵn không. Nhận dạng thời gian thực: không lưu dữ liệu; TTS: không ghi văn bản/âm thanh vào log. Dùng để huấn luyện: **chưa nêu**. | microsoft.com/licensing/terms (Product Terms); learn.microsoft.com/en-us/legal/ai-code-of-conduct; trang "data, privacy and security" của Speech (2026-02-27, 2026-08-26) |
| Google Cloud TTS / STT         | Bản lưu Service Specific Terms (2026-02-18) §20(d): dịch vụ AI tạo sinh không dùng cho dịch vụ "likely to be accessed by individuals under the age of 18". TTS/STT xếp vào "Pre-Trained APIs"; **chưa rõ** Chirp 3 có bị coi là AI tạo sinh, và §20(d) còn trong bản hiện hành không (**CHƯA KIỂM CHỨNG**). Không dùng dữ liệu khách hàng để huấn luyện.                                    | cloud.google.com/legal/archive/terms/service-terms/index-20260218; cloud.google.com/terms/services (2026-09-30)                                                           |
| ElevenLabs                     | Điều khoản: người dưới 18 "may not use our Services"; chính sách quyền riêng tư cấm gửi dữ liệu giọng nói của người dưới 18; chính sách sử dụng lại cho phép 13–18 có phụ huynh đồng ý — **mâu thuẫn**.                                                                                                                                                                                     | elevenlabs.io/terms-of-use (2026-03-31); /privacy-policy (2026-05-20); /use-policy (2026-08-17)                                                                           |
| Vbee                           | Người dùng từ đủ 16 tuổi; dưới 16 cần cha mẹ đồng ý. Dữ liệu vào/ra được dùng để "cải tiến, phát triển sản phẩm".                                                                                                                                                                                                                                                                           | policy.vbee.vn (sửa đổi 2026-07-01)                                                                                                                                       |
| Viettel AI                     | Chính sách dữ liệu (tiếng Việt): không cung cấp cho cá nhân dưới 16; dữ liệu có thể dùng để huấn luyện AI. Bản tiếng Anh khác bản tiếng Việt.                                                                                                                                                                                                                                               | viettelai.vn/privacy/policy (không ghi ngày)                                                                                                                              |

Điểm cần xác nhận (bổ sung vào mục 6, số 9–12):

- Bản THPT dùng Azure: người lớn chủ tài khoản Azure và nhà trường xác nhận rằng điều khoản Microsoft
  (im lặng về người dưới 18) phù hợp; có cần thỏa thuận riêng với Microsoft không.
- Giọng nói học sinh được gửi tới dịch vụ nhận dạng cloud: phiếu đồng ý phải ghi rõ điều này và tên
  dịch vụ; phụ huynh/người giám sát đồng ý bật micro (B1.5).
- Google Cloud chỉ dùng cho học sinh khi Google xác nhận bằng văn bản về §20(d).

## 3. Luật Việt Nam liên quan

| Văn bản                                                           | Điểm liên quan (theo kết quả tra)                                                                                                                                                                                                                                                                 | Ghi chú                                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 (hiệu lực 2026-01-01) | Điều 24 khoản 2: người đại diện theo pháp luật thay mặt trẻ em thực hiện các quyền của chủ thể dữ liệu; xử lý dữ liệu của trẻ từ đủ 7 tuổi **nhằm công bố, tiết lộ** thông tin về đời sống riêng tư, bí mật cá nhân cần đồng ý của trẻ **và** người đại diện (đọc nguyên văn 2026-12-14, mục 2l). | Nghị định 13/2023 được thay bằng Nghị định 356/2025 từ 2026-01-01. |
| Luật Trẻ em số 102/2016/QH13                                      | Trẻ em là người dưới 16 tuổi; Điều 21 quyền bí mật đời sống riêng tư; trẻ từ 7 tuổi cần được hỏi ý kiến.                                                                                                                                                                                          | —                                                                  |
| Nghị định 56/2017/NĐ-CP, Điều 33 và 36                            | Bảo vệ thông tin bí mật đời sống riêng tư của trẻ em trên môi trường mạng.                                                                                                                                                                                                                        | **CHƯA KIỂM CHỨNG** còn hiệu lực đầy đủ.                           |
| Luật Trí tuệ nhân tạo số 134/2025/QH15 (hiệu lực 2026-03-01)      | Điều 11: người dùng phải biết mình đang tương tác với AI, nội dung do AI tạo phải được gắn nhãn. Điều 7: cấm lợi dụng trẻ em. Hệ thống giáo dục có thời gian chuyển tiếp 18 tháng.                                                                                                                | Nhãn AI đã có.                                                     |
| Luật Công nghiệp công nghệ số số 71/2025/QH15, Điều 44            | Đánh dấu sản phẩm do AI tạo ra.                                                                                                                                                                                                                                                                   | —                                                                  |

Nên đối chiếu nguyên văn trên Cơ sở dữ liệu quốc gia về văn bản pháp luật (vbpl.vn) trước khi
thử nghiệm.

## 4. Đường dây hỗ trợ (dùng trong thẻ hỗ trợ khủng hoảng)

| Số               | Thông tin tra được                                                                                                             | Dùng ở đâu                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| **111**          | Tổng đài quốc gia bảo vệ trẻ em, miễn phí, 24/7 (nay do Cục Bà mẹ – Trẻ em, Bộ Y tế vận hành).                                 | Chat phòng LAN của SimLab 3D, câu hỏi cho AI Teacher |
| **096 306 1414** | Đường dây Ngày Mai (tổ chức phi lợi nhuận), 13:00–20:30, thứ Tư – Chủ nhật.                                                    | Cả hai bản                                           |
| **115**          | Cấp cứu y tế. **CHƯA KIỂM CHỨNG** là đường dây hỗ trợ khủng hoảng tâm lý — chỉ ghi "đang gặp nguy hiểm ngay: gọi cấp cứu 115". | Cả hai bản                                           |
| 0984 104 115     | Viện Sức khỏe Tâm thần, BV Bạch Mai — giờ hành chính. **CHƯA KIỂM CHỨNG** là đường dây khủng hoảng.                            | Không dùng                                           |

Chưa tìm được đường dây khủng hoảng cho người lớn hoạt động 24/7 toàn quốc đã kiểm chứng.

## 2d. Bản fork Thầy AI: Gemma trên máy, HuggingFace, Wikipedia (ghi 2026-10-12)

Đây là **ngoại lệ do người dùng quyết định cho bản fork** (CLAUDE.md gốc cấm AI cục bộ). Vòng này
**chưa tra cứu lại** điều khoản; chỉ ghi sự thật kỹ thuật và điều cần xác nhận:

- Mô hình Gemma có điều khoản riêng của Google ("Gemma Terms of Use" và chính sách cấm sử dụng,
  ai.google.dev/gemma/terms). App hiện liên kết tới trang này phía trên danh sách mô hình.
- Tệp mô hình tải từ các kho công khai `onnx-community/*` trên HuggingFace (không cần tài khoản,
  không gửi câu hỏi). Điều khoản dịch vụ HuggingFace với người dưới 18 **chưa kiểm tra**.
- Khi dùng Gemma (không bật Think, không bật tra Wikipedia), câu hỏi và câu trả lời ở lại trên máy.
- Tra Wikipedia là tùy chọn, mặc định tắt, chỉ có ở bản chính (bản THPT luôn tắt); khi bật, câu hỏi
  được gửi tới vi/en.wikipedia.org. Nội dung Wikipedia là nội dung cộng đồng (giấy phép CC BY-SA) —
  app ghi rõ nguồn và lời nhắc đối chiếu.

## 2e. Giọng nói của AI Teacher (tra 2026-10-12)

Người dùng chọn ba nguồn giọng (12/10/2026): giọng Windows, giọng Gemini, giọng tiếng Việt chạy trên
máy (kiểm tra giấy phép trước). Kết quả tra:

- **Giọng Windows** (ví dụ "Microsoft An", tiếng Việt): cài miễn phí trong Settings → Time & language
  → Speech; chạy trên máy, không gửi gì đi. App không cài giúp, chỉ hướng dẫn và mở trang cài đặt.
- **Gemini TTS** (`gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts`, ai.google.dev, trang
  speech-generation, tra 2026-10-12): có tiếng Việt; gửi **chữ của câu trả lời** tới Google; gói miễn
  phí: Google có thể dùng nội dung để cải thiện sản phẩm; âm thanh có thủy vân SynthID. Dùng chung
  khóa Gemini và cổng 18+ như phần AI khác.
- **Giọng trên máy: MMS-TTS tiếng Việt của Meta** (`facebook/mms-tts-vie`, bản ONNX
  `Xenova/mms-tts-vie`): giấy phép **CC BY-NC 4.0** (trang mô hình trên HuggingFace) — chỉ dùng
  **phi thương mại**, phải ghi nguồn. App ghi nguồn và giấy phép ngay cạnh nút tải.
- **Không dùng Piper tiếng Việt** (`vi_VN-vais1000` …): MODEL_CARD ghi dữ liệu VAIS-1000 là CC BY 4.0
  nhưng giọng được tinh chỉnh từ giọng `lessac` mà dữ liệu gốc (Blizzard 2013) chỉ cho phép dùng
  **nghiên cứu**; Piper còn cần bộ phiên âm espeak-ng (GPL-3). Nguồn: thảo luận
  github.com/rhasspy/piper/discussions/271 và huggingface.co/vnhellboy/vietnamese-piper-voices.

## 2f. AI chạy bằng chương trình khác trên máy: Ollama, LM Studio, llama.cpp (tra 2026-10-19)

**Quyết định của người dùng ngày 2026-10-14** (bản yêu cầu G8, mục 4) bỏ quy tắc cũ "không AI cục bộ
nào" cho các chương trình người dùng **tự cài**. Sự thật kỹ thuật (theo mã `src-tauri/src/ai/local/`):

- SimLab **không kèm, không cài, không khởi động** các chương trình này và không tải mô hình cho
  chúng; người dùng tự cài, tự tải mô hình, tự chạy. SimLab chỉ gửi yêu cầu tới địa chỉ trên chính
  máy (`127.0.0.1`, `[::1]`, `localhost`; kiểm tra trong Rust ở mỗi lần gọi), không qua proxy, không
  theo chuyển hướng. Nút "Tìm trên máy này" chỉ hỏi ba cổng quen thuộc (11434, 1234, 8080) và các địa chỉ trên máy mà người dùng tự thêm, khi người dùng bấm; không quét ổ đĩa, không đọc danh sách tiến trình.
- Câu hỏi gửi tới chương trình đó ở lại trên máy **trừ khi chính chương trình đó chuyển đi** (ví dụ
  tính năng cloud của nó). SimLab từ chối các mô hình "cloud" của Ollama (chạy trên ollama.com)
  trước khi gửi. Không tính vào giới hạn lượt/ngày, không thử lại, không bao giờ tự chuyển sang API
  trên mạng. Ảnh chỉ gửi cho mô hình mà chương trình đó báo là đọc được ảnh.
- **Ollama**: mã nguồn giấy phép **MIT** (github.com/ollama/ollama, tệp LICENSE). Chính sách quyền
  riêng tư (ollama.com/privacy, cập nhật 03/2026) nói khi chạy trên máy, Ollama không thu thập câu
  hỏi/câu trả lời; mô hình cloud thì có xử lý trên máy chủ của họ. Điều khoản (ollama.com/terms, cập
  nhật 05/2026) yêu cầu **từ 18 tuổi** và định nghĩa "Service" gồm cả phần mềm; riêng trang quyền
  riêng tư vừa ghi dành cho người 18+ vừa có câu về người từ 13 tuổi — **hai câu này mâu thuẫn**.
- **LM Studio**: phần mềm **độc quyền** (không phải mã nguồn mở). Điều khoản (lmstudio.ai/app-terms,
  bản 23/08/2026): giấy phép dùng cho mục đích cá nhân và/hoặc nội bộ doanh nghiệp; người dùng tự
  chịu trách nhiệm tuân thủ giấy phép của mô hình bên thứ ba; không thấy điều khoản về độ tuổi.
  Chính sách quyền riêng tư (lmstudio.ai/app-privacy, hiệu lực 06/2026): khi chạy trên máy, tin nhắn
  và tài liệu không được gửi đi; kiểm tra cập nhật gửi phiên bản app, hệ điều hành, địa chỉ IP; tìm
  và tải mô hình gửi từ khóa tìm kiếm (ẩn danh).
- **llama.cpp** (`llama-server`): mã nguồn giấy phép **MIT** (github.com/ggml-org/llama.cpp, tệp
  LICENSE, "The ggml authors"); là phần mềm, không có điều khoản dịch vụ hay chính sách quyền riêng tư
  riêng.
- Mỗi **mô hình** (Llama, Qwen, Gemma, Mistral…) có giấy phép riêng, khác với giấy phép của chương
  trình chạy nó. SimLab không kiểm tra giấy phép mô hình người dùng tải.

## 2g. Tên bài và chương của SGK "Kết nối tri thức với cuộc sống" (ghi 2026-10-26)

**Xác nhận của người dùng ngày 2026-10-23** (kế hoạch #37, câu 3), ghi lại ở đây là xác nhận của
người dùng, **không phải kết luận pháp lí** của Máy A:

- `docs/CURRICULUM_KNTT.md` và `data/curriculum_kntt.json` (sinh bởi
  `scripts/data/gen_curriculum_kntt.py`) chép **nguyên văn tên chương và tên bài** trong mục lục 9
  cuốn SGK Vật lí, Hoá học, Sinh học 10–12 bộ "Kết nối tri thức với cuộc sống" (NXB Giáo dục Việt
  Nam), đọc trên trang tập huấn `taphuan.nxbgd.vn` ngày 26/10/2026, có ghi nguồn. **Không chép nội
  dung sách.**
- Chức năng bào quan (bài Sinh (a), nếu làm) chỉ **diễn đạt lại ngắn**, có trích nguồn SGK Sinh học 10;
  đề mẫu của các bài mới **tự viết**, không chép bài tập SGK.

Người dùng / giáo viên cần xác nhận:

- SimLab đối chiếu theo **bản in nào** (năm, lần tái bản); mục lục đọc từ ảnh trang tải lên tháng 4/2026.
- Việc dùng tên bài/chương và đưa nhãn "Theo SGK Kết nối tri thức" vào app có cần NXB Giáo dục cho
  phép hay không (Máy A không kết luận).

## 2h. Huấn luyện model riêng cho AI Teacher (ghi 2026-11-09)

Quyết định của người dùng ngày 2026-11-09 (#128). Mục này chỉ liệt kê việc cần xác nhận, **không
phải kết luận pháp lí**.

Cách làm: script lấy số liệu, công thức, tên đại lượng và phạm vi áp dụng của công thức từ bộ máy
của app; Qwen3.5 9B chạy trên máy viết lời; giáo viên duyệt một mẫu; huấn luyện trên Google Colab
hoặc máy của người dùng. Model nền từ tối 2026-11-09 là Qwen3.5 9B (thay cho Gemma 4 E2B); cách đưa
model vào app chưa quyết định. Không dùng sách giáo khoa và dữ liệu học sinh. Gemini và Claude không viết dữ
liệu huấn luyện. Phần câu lệnh của mỗi dòng dữ liệu (lời dặn, ghi chú thư viện) là chữ có sẵn trong
app, đúng như khi app gửi cho model.

Người dùng cần tự đọc và xác nhận trước khi phát hành model:

1. Điều khoản của Anthropic ([thương mại](https://www.anthropic.com/legal/commercial-terms),
   [người dùng](https://www.anthropic.com/legal/consumer-terms)). Phần lớn câu chữ và mã của SimLab
   được viết cùng Claude. Lời trong dữ liệu do Qwen viết, nhưng tên đại lượng và công thức vẫn lấy từ
   app, và script sinh dữ liệu cũng được viết cùng Claude.
2. Giấy phép của model nền: trang
   [Gemma 4 E2B](https://huggingface.co/google/gemma-4-e2b-it) và
   [Qwen3.5 9B](https://huggingface.co/Qwen/Qwen3.5-9B) ghi Apache-2.0 khi tra ngày 2026-11-09. Cần
   đối chiếu lại lúc phát hành và ghi vào `docs/THIRD_PARTY.md`. Gemma 3 12B (đã đo so sánh, chưa
   huấn luyện) dùng điều khoản riêng của Gemma, không phải Apache-2.0.
3. Đăng model đã huấn luyện lên HuggingFace: tài khoản của người dùng, điều khoản của HuggingFace,
   và trách nhiệm với model do mình phát hành cho người học.
4. Điều khoản của Google Colab khi dùng GPU miễn phí để huấn luyện.

## 2i. Qwen 3.5 9B chạy ngay trong app: đóng gói bộ chạy, cho tải model (ghi 2026-11-18)

Quyết định của người dùng ngày 2026-11-10 ("đưa Qwen 9B bản gốc vào app ngay", #190). Mục này chỉ
liệt kê, **không phải kết luận pháp lí**.

**Xác nhận của người dùng ngày 2026-11-11** (trả lời "Đồng ý cả 5" cho câu hỏi của kế hoạch #190,
ghi ở bình luận của issue; câu 4 nguyên văn): "Pháp lý: người dùng tự xác nhận mục LEGAL 2i (Qwen 3.5
9B ghi Apache-2.0, llama.cpp dùng MIT; được đóng gói, phân phối và cho người học tải về để học tập, kể
cả bản Store)."

Cách làm trong app:

- **Bộ chạy đóng gói trong bộ cài và gói Store:** `llama-server` của llama.cpp bản b12246 (Vulkan,
  Windows x64), giấy phép MIT. Bản giấy phép MIT của llama.cpp (`LICENSE-llama.cpp.txt`) đi cùng các
  tệp chạy trong thư mục `llama-server/` cạnh app. Thư viện `libomp.dll` trong cùng gói thuộc dự án
  LLVM (Apache-2.0 với ngoại lệ LLVM), tệp `LICENSE-LLVM-OpenMP` đi kèm.
- **Model không nằm trong bộ cài:** người học bấm "Tải về" thì app tải tệp
  `Qwen3.5-9B-Q4_K_M.gguf` (bản lượng tử của `lmstudio-community`, model nền `Qwen/Qwen3.5-9B`) trực
  tiếp từ HuggingFace về máy, đúng một tệp đã ghim (SHA-256). Thẻ Qwen có nút mở trang model, giấy phép
  Apache-2.0 và giấy phép llama.cpp.
- Chỉ người đã xác nhận 18+ dùng được (mọi lệnh đều qua cổng an toàn). Câu hỏi không rời máy.

Người dùng cần tự đối chiếu lại trước khi phát hành (máy bàn chỉ tra, không kết luận):

1. Thẻ model của `Qwen/Qwen3.5-9B` và của `lmstudio-community/Qwen3.5-9B-GGUF` vẫn ghi Apache-2.0
   (API HuggingFace ngày 2026-11-18 trả `license: apache-2.0`, `base_model: Qwen/Qwen3.5-9B` cho repo
   GGUF). Apache-2.0 yêu cầu giữ bản giấy phép và thông báo (NOTICE, nếu có) khi phân phối lại; app
   không phân phối lại tệp model, chỉ tải từ HuggingFace theo yêu cầu của người học.
2. Điều khoản của HuggingFace cho việc app tải tệp thay người học.
3. Bản Store: Microsoft Store có chấp nhận gói chứa một chương trình phụ (`llama-server.exe`) và việc
   tải model khoảng 5,6 GB sau khi cài không.
4. Phần mềm diệt virus có thể chặn `llama-server.exe` (chưa ký số): trên máy bàn ngày 2026-11-18 tệp
   này đã biến mất sau khi chạy thử khi Norton 360 đang bật. App khi đó báo "thiếu bộ chạy" và không
   gửi gì đi. Có ký số bộ cài hay không là quyết định của người dùng.

## 2j. Chơi chung SimLab 3D qua mạng LAN và nhắn tin giữa người chơi (ghi 2026-11-19)

Quyết định của người dùng ngày 2026-11-19 (#339): chơi chung **qua mạng LAN trước**; chỉ bật **thấy
nhau di chuyển và tên** và **trò chuyện bằng chữ**, **không** giọng nói; **mọi người trong phòng** đều
nhắn được (không chỉ người đã xác nhận 18+). Mục này chỉ liệt kê, **không phải kết luận pháp lí**.

Cách làm trong app:

- Không có máy chủ trên Internet và không có tài khoản. Máy tạo phòng chạy máy chủ phòng ngay trong
  SimLab; các máy SimLab khác trong cùng mạng riêng (Wi-Fi, phòng máy) vào phòng đó. Máy chủ chỉ mở
  ra mạng khi người học tạo phòng, chỉ nhận địa chỉ mạng riêng, và tắt khi đóng game.
- Tin nhắn không được lưu ở đâu cả: chỉ hiện trên màn hình người trong phòng rồi mất khi rời phòng.
- Mỗi tin gửi đi qua cùng bộ lọc với câu hỏi cho AI (`src/safety/moderation.ts`: số điện thoại, email,
  số giấy tờ, tên và địa chỉ nhà, nội dung không phù hợp, dấu hiệu khủng hoảng); tin bị chặn không được
  gửi và người học được báo lý do. Tin của người khác cũng được kiểm trước khi hiện. Mỗi tin có nút
  **Báo cáo**. Nhật ký sự cố chỉ ghi loại và thời gian, không ghi nội dung.
- Tên người chơi do người học tự đặt (tối đa 20 kí tự) và hiện cho người cùng phòng. Từ bản 0.13.0 tên
  người chơi và tên phòng cũng qua bộ lọc của tin nhắn; tin có dấu hiệu khủng hoảng không được gửi và người
  viết thấy các đường dây hỗ trợ ở mục 4 trong 2 phút.
- Lần đầu tạo phòng, Windows có thể hỏi cho phép SimLab qua tường lửa; SimLab không tự đổi cài đặt
  tường lửa.

Người dùng / nhà trường cần tự xác nhận trước khi dùng với học sinh:

1. Cho học sinh dưới 18 tuổi (kể cả dưới 16, là trẻ em theo Luật Trẻ em 2016) nhắn tin với người khác
   trong phòng có cần đồng ý của cha mẹ, hay cần giáo viên giám sát buổi chơi không (Luật Trẻ em số
   102/2016/QH13; Nghị định 56/2017/NĐ-CP; Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15, ở mục 3).
2. Tên người chơi có thể là tên thật: có nên nhắc học sinh dùng biệt danh không.
3. Các quy định về cung cấp, sử dụng dịch vụ Internet và thông tin trên mạng (Nghị định số
   147/2024/NĐ-CP) có áp dụng cho trò chuyện chỉ trong mạng LAN, không có máy chủ của nhà phát hành
   hay không: cần tra nguyên văn trên vbpl.vn, chưa tra.
4. Bộ lọc dựa trên danh sách từ và mẫu; nó không bắt được mọi lời không phù hợp. Có cần thêm quy định
   lớp học (ví dụ chỉ chơi chung trong giờ có giáo viên) không.

## 2k. Phát hành bản Android trên APKPure (tra 2026-12-08)

Quyết định của người dùng ngày 2026-12-08 ("sau khi fix xong lỗi giao diện điện thoại thì up bản
điện thoại lên apkpure"): đăng bản Android lên APKPure, như bản Windows lên Microsoft Store. Người dùng tự tạo, giữ và sao lưu khóa ký bản phát hành
cùng mật khẩu (`docs/ANDROID.md`, mục "Release APK for APKPure"); tài khoản APKPure, việc chấp nhận
thỏa thuận và nút Publish là của người dùng. Mục này chỉ liệt kê, **không phải kết luận pháp lí**.

Cách tra: mọi trang `apkpure.com` trả lỗi 403, nên điều khoản được đọc từ bản trên `apkpure.net`
(trang này tự gọi là "APKPure Lite"; trang About của nó đặt Developer Platform ở APKPure.com:
https://apkpure.net/about.html). Chữ trong bảng điều khiển nhà phát triển được đọc từ các tệp
JavaScript của `developer.apkpure.com`; tên các tệp này đổi mỗi lần APKPure cập nhật trang. Bản trên
`apkpure.com` có giống bản trên `apkpure.net` không: **CHƯA KIỂM CHỨNG**.

Điều tra được:

- **Hai văn bản cho nhà phát triển, không khớp nhau:** (a) "APKPure Developer Agreement" trong bảng
  điều khiển (developer.apkpure.com/terms-service, đọc từ
  https://developer.apkpure.com/static/js/17.3c2e8ef073fa7133de84.js), là văn bản nút Register dẫn
  tới (https://developer.apkpure.com/static/js/app.96c475478ffc09d4c2f2.js); (b) "APKPure Developer
  Distribution Agreement", cập nhật 27/06/2023 (https://apkpure.net/developer-distribution-agreement).
  Đăng ký không thu phí (https://developer.apkpure.com/static/js/11.306866ea19f64cb1ff33.js).
- **Bên ký với nhà phát triển:** theo (b) là ELECYBER INTERNATIONAL PTE. LTD., đăng ký ở Singapore
  (ACRA 202133575M, 77 Robinson Road, #20-01). Thông cáo báo chí tháng 1/2026 của APKPure ghi một địa
  chỉ Singapore khác (10 Anson Road) và không nêu tên công ty
  (https://finance.yahoo.com/news/apkpure-strengthens-multi-layer-security-130000757.html).
- **Luật áp dụng, tranh chấp:** (a) luật Singapore, trọng tài SIAC, trách nhiệm của APKPure tối đa
  1 USD; (b) luật Singapore, tòa án Singapore có thẩm quyền riêng, trách nhiệm tối đa 100 USD
  (§13.1). (b) không nêu Việt Nam, Phụ lục 1 (điều khoản theo nước) không liệt kê nước nào, và
  APKPure có thể chấm dứt thỏa thuận nếu ngừng phục vụ nơi nhà phát triển ở (§15.3.3).
- **Tuổi nhà phát triển:** (b) §1.1: nền tảng không dành cho nhà phát triển dưới 18 tuổi; nhà phát
  triển cá nhân cam kết mình từ 18 tuổi trở lên.
- **Quyền APKPure nhận đối với app:** (a) giấy phép toàn cầu, không độc quyền, được cấp phép lại;
  được **sửa đổi app "as necessary"** để đưa lên nền tảng (điều 2(ii)); APKPure cố gắng gỡ app trong 7 ngày sau yêu cầu chấm dứt. (b) §3.1: giấy phép miễn phí bản quyền,
  toàn cầu, không độc quyền, chuyển nhượng và cấp phép lại được; được sao chép, phân phối, quảng bá
  app (§3.1.1); được **sửa đổi app "as necessary"** để đưa lên nền tảng (§3.1.2); cho bên thứ ba lưu
  trữ (§3.1.4); được **hiển thị quảng cáo "in connection with" app**, kể cả banner, pop-up, chuyển
  hướng (§3.1.6); giấy phép **vĩnh viễn** cấp lại cho người dùng cuối, còn hiệu lực sau khi chấm dứt
  (§3.2, §15.5.1). Nhà phát triển vẫn giữ quyền sở hữu (§2). Không thấy phí hay chia doanh thu trong
  (b).
- **App không được:** nhận thanh toán hay hiển thị quảng cáo phục vụ động ((a)); là app giúp phân
  phối app Android ngoài APKPure ((b) §6.3).
- **Nghĩa vụ nhà phát triển ((b)):** tự lo hỗ trợ và khiếu nại; giữ thông tin liên hệ hợp lệ, được
  hiện công khai; khai đúng các quyền app cần (§6.2; SimLab khai quyền Internet); có thông báo quyền
  riêng tư "legally adequate" khi app dùng đăng nhập hoặc dữ liệu cá nhân (§6.4); cung cấp xếp loại
  độ tuổi khi luật yêu cầu hoặc APKPure hỏi (§6.6), xếp loại phải đúng (§8.1.6); tự chịu trách nhiệm
  tuân thủ luật trên toàn thế giới (§8.1.5).
- **Duyệt:** mọi APK được người của APKPure duyệt tay
  (https://developer.apkpure.com/static/js/1.afee15e128a21e79248e.js); phản hồi trong 7 ngày làm
  việc; tiêu chí: không mã độc, không từ nhạy cảm, không vi phạm bản quyền, tuân thủ luật địa
  phương, thông tin đầy đủ và đúng, cài và chạy được trên điện thoại
  (https://developer.apkpure.com/static/js/11.306866ea19f64cb1ff33.js). Trang app bắt buộc có URL
  chính sách quyền riêng tư và xếp loại nội dung (chọn nhãn, không có bảng hỏi IARC) (tệp `1.…js` ở
  trên).
- **Chữ ký:** APKPure từ chối APK ký bằng chứng chỉ "debug"; phiên bản mới phải cùng chữ ký với bản
  gốc; APKPure nói tệp tải về là bản gốc, không bị sửa (https://apkpure.net/faq-safe.html). (a)
  điều 2(ii) và (b) §3.1.2 lại đều cho phép sửa đổi; chỉ kiểm tra được bằng cách so chữ ký (`apksigner`) sau khi đăng.
- **Người dùng APKPure:** Điều khoản sử dụng đặt tuổi tối thiểu **13**, không nói về đồng ý của cha
  mẹ cho tuổi 13–17, và ghi việc dùng app tải về do điều khoản của chính app đó điều chỉnh
  (https://apkpure.net/terms.html). (b) viết cho người dùng đủ tuổi giao kết hợp đồng, không nhắc
  tới trẻ vị thành niên.
- **Chính sách quyền riêng tư của APKPure:** thu vị trí, loại thiết bị, hệ điều hành, mã định danh
  thiết bị (MAC, IMEI), địa chỉ IP, dữ liệu sử dụng; dùng công ty quảng cáo bên thứ ba; không "cố ý"
  thu dữ liệu của người dưới 16; không nêu pháp nhân hay nước lưu dữ liệu
  (https://apkpure.net/privacy-policy.html). Điều khoản dịch vụ riêng cấp cho APKPure giấy phép vĩnh
  viễn với nội dung người dùng đăng; có áp dụng cho APK tải lên không: **CHƯA KIỂM CHỨNG**
  (https://apkpure.net/terms-service.html).
- **Gỡ app, đổi điều khoản:** muốn rời đi thì báo trước 30 ngày và gỡ app trước (§15.2); gỡ không
  ảnh hưởng người đã tải, bản sao có thể còn ở nơi khác (§10.1.1, §15.6, §15.8); APKPure có thể từ
  chối, gỡ hay hạn chế app (§10.2); tiếp tục dùng sau khi điều khoản đổi là chấp nhận bản mới (§14).
  Yêu cầu gỡ vì bản quyền chỉ qua biểu mẫu của APKPure, theo Luật Bản quyền 2021 của Singapore
  (https://apkpure.net/copyright-policy.html).
- **Ghi thêm (không phải điều khoản):** tháng 4/2021 app khách của chính APKPure, bản 3.17.18, chứa
  trojan; bản 3.17.19 đã bỏ phần đó
  (https://securelist.com/apkpure-android-app-store-infected/101845/,
  https://www.kaspersky.com/blog/infected-apkpure/). Điều khoản sử dụng nói APKPure không bảo đảm
  trang không có virus (https://apkpure.net/terms.html).

Người dùng cần tự xác nhận trước khi đăng (bổ sung vào mục 6, số 23–26):

1. Văn bản nào thực sự ràng buộc tài khoản, (a) hay (b): khác nhau về mức trách nhiệm (1 USD / 100
   USD), cách giải quyết tranh chấp (trọng tài SIAC / tòa án Singapore) và quảng cáo. Nên tự mở bản
   trên `apkpure.com` bằng trình duyệt để đối chiếu.
2. Việc APKPure được hiển thị quảng cáo "in connection with" app (kể cả banner, pop-up, quảng cáo
   chuyển hướng sang trang khác; (b) §3.1.6) và được sửa đổi app ((a) điều 2(ii), (b) §3.1.2) có
   chấp nhận được với một app học tập không quảng cáo không.
3. Có giới thiệu app trên APKPure cho người dưới 18 tuổi không, khi APKPure đặt tuổi tối thiểu 13,
   chỉ "không cố ý" thu dữ liệu người dưới 16, có quảng cáo bên thứ ba và thu mã thiết bị, vị trí;
   trang app mô tả người dùng là ai (CLAUDE.md: sinh viên 18+; người dưới 18 vẫn dùng mô phỏng, AI
   tắt) và chọn xếp loại nội dung nào.
4. Chủ tài khoản từ 18 tuổi trở lên; tên và email nào sẽ hiện công khai trên trang app.
5. Quy định của Việt Nam về phân phối ứng dụng có áp dụng cho một APK học tập miễn phí không: chưa
   tra.
6. Nhóm chấp nhận luật Singapore, giấy phép vĩnh viễn cho người dùng cuối và việc bản sao còn lại
   sau khi gỡ.
7. Có đăng ký gói và khóa ký với Google (Android developer verification) không: Google áp dụng từ
   30/09/2026 ở Brazil, Indonesia, Singapore, Thái Lan cho bảy cửa hàng được nêu (không có APKPure,
   không có Việt Nam), mở rộng toàn cầu năm 2027; tài khoản phân phối đầy đủ 25 USD; mất khóa ký thì
   không đăng ký được gói (https://developer.android.com/developer-verification,
   https://developer.android.com/developer-verification/guides,
   https://developer.android.com/developer-verification/guides/faq).
8. Trang `site/privacy.html` (đường dẫn trong trang app) mô tả đúng bản APK được đăng. Trang đó là mô
   tả kỹ thuật theo mã hiện tại, **không phải ý kiến pháp lý**.

## 2l. Camera: tay và cánh tay (tra 2026-12-14)

Quyết định của người dùng ngày 14/12/2026 (Q5–Q8, CLAUDE.md "Hand control by camera"): người học
điều khiển SimLab bằng tay và cánh tay trước camera, trước hết để kéo vật trong các bài vật lý. Hai
mô hình MediaPipe (Hand Landmarker, Pose Landmarker lite) được đóng gói và chạy ngay trên máy. Tính
năng mở cho **mọi người dùng, không có cổng 18+**; người dùng hoặc nhà trường tự xác nhận phần thông
báo và đồng ý. Dữ liệu để train bộ nhận cử chỉ do 4 thành viên nhóm tự ghi, có phiếu đồng ý của
học sinh và phụ huynh; ngày 14/12/2026 người dùng quyết định thêm người lớn tình nguyện (giáo
viên, người thân), tự ký phiếu đồng ý, để giảm phần dữ liệu của người dưới 18 tuổi; ngày 15/12/2026
chốt **1 người lớn** (tổng 5 người). Cũng ngày 15/12/2026: mô hình học từ dữ liệu này **được phép
công khai** trên GitHub và trong bản phát hành nếu đạt ngưỡng đã chốt trước; **chỉ công khai kết quả
gộp của cả 5 người**, không có kết quả của từng người, kể cả dưới dạng chữ cái (thay cho quyết định
trước đó trong ngày là bảng A–E). Làm cho Windows trước, không có trên Android. Mục này chỉ liệt kê, **không
phải kết luận pháp lí**.

Thiết kế đã chốt (mã làm ở các PR sau; mã khác thiết kế này thì sửa mục này):

- Camera chỉ bật khi người học bấm nút "Dùng tay", và Windows hỏi quyền trước. Khi đang bật có dấu
  "camera đang bật" và nút tắt. Camera tắt khi bấm tắt, khi rời bài và khi trang bị ẩn.
- Khung hình chỉ nằm trong bộ nhớ. MediaPipe đọc nó ngay trên máy thành tọa độ khớp: 21 điểm mỗi
  bàn tay, vai, khuỷu, cổ tay. Không lưu ảnh hay video, không gửi khung hình đi đâu. Tọa độ chỉ để
  điều khiển con trỏ (nắm hoặc chụm là nhấn, di là kéo, xòe là thả) và không được lưu, trừ trang ghi dữ liệu
  train ở bản dev (bên dưới).
- **SimLab 3D (người dùng quyết 17/12/2026):** trò chơi cũng điều khiển được bằng tay, với nút bật riêng
  trong bảng tạm dừng của game, cùng dấu "camera đang bật" và nút tắt. SimLab đọc camera và chỉ đưa cho
  khung game các lệnh (đi, rẽ, nhìn, dùng, ném, nhảy, đổi ô đồ); game không nhận hình hay tọa độ (khung game là mã của SimLab,
  cùng nguồn: đây là quy định cho mã, có kiểm thử phần lệnh). Đóng game thì camera tắt.
- Chuột và cảm ứng vẫn dùng được. Kéo vật bằng tay cũng làm Thẻ Khoa học hiện "Đã có can thiệp".
- Chỉ tay của người gần camera nhất điều khiển (18/12/2026, `src/input/hand/nearest.ts`): MediaPipe đọc khớp của
  tối đa 3 người và 4 bàn tay trong hình, trong bộ nhớ, để biết ai gần nhất; tay và vai mà app nhận ra là của
  người khác bị bỏ ngay trong worker, không đưa lên trang, không lưu, không gửi.
- Không phải AI trò chuyện, không gửi gì cho nhà cung cấp AI, không tính vào lượt dùng AI trong
  ngày.
- Dữ liệu train (Q7): trang ghi chỉ có ở bản dev; chỉ ghi tọa độ (không ảnh), lưu trên máy, trong
  thư mục không đưa lên git (`scripts/data/gesture_training/`), ở tài khoản Windows hằng ngày (người
  dùng chốt 16/12/2026; các AI lập trình chạy cùng tài khoản, chỉ có quy định cấm mở); người ghi dùng mã P1–P9 bốc thăm
  trên giấy thay tên; có ô "đã có phiếu đồng ý". Mẫu phiếu (bản nháp chờ duyệt):
  `docs/GESTURE_DATA_CONSENT.md`.

Điều tra được:

- **Giấy phép.** `@mediapipe/tasks-vision` 1.2.3: Apache-2.0 (trường `license` trong `package.json`
  của gói; kho https://github.com/google-ai-edge/mediapipe có tệp `LICENSE` Apache-2.0). Gói npm
  không kèm tệp giấy phép. Hai thẻ mô hình mà trang hướng dẫn chính thức của Google dẫn tới
  (https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker,
  https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker; thẻ nằm ở
  https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full và
  https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite) đều ghi "Licensed under
  Apache License, Version 2.0". Chi tiết: `docs/THIRD_PARTY.md`.
- **Dữ liệu train dáng tay trong SimLab 3D (tra 2026-12-17).** `data/hand_sign_model.json` được train từ
  tọa độ khớp tay của HaGRIDv2 (github.com/hukenovs/hagrid; dùng tệp nhãn, không tải ảnh). README ghi
  "a variant of" CC BY-SA 4.0; toàn văn (`license/en_us.pdf`) là giấy phép riêng theo bộ luật dân sự Nga:
  Section 2(a)(1) cho dùng, sao chép, tạo "Adapted Material"; Section 3(a) đòi ghi nguồn và nói rõ thay đổi;
  Section 3(b) đòi bản chuyển thể dùng giấy phép cùng loại; Section 2(b)(1) ghi quyền riêng tư và quyền về
  hình ảnh của người trong ảnh **không** được cấp. Tệp nhãn còn có tuổi, giới tính, chủng tộc do máy
  đoán: script không dùng, không giữ lại. Từ 18/12/2026 mô hình còn học từ tọa độ khớp bàn tay trong video
  webcam của IPN Hand (mục dưới; 36 người trong danh sách train của bộ đó, 12 người trong danh sách test chỉ để
  chấm): cùng giấy phép CC BY 4.0, cùng cách đọc ngay trên máy; nguồn và giấy phép của cả hai bộ ghi trong tệp.
  Chi tiết: `docs/HAND_SIGNS.md`.
- **Dữ liệu train cú vung của nắm tay (tra 2026-12-17).** `data/hand_swing_model.json` được train từ cánh tay
  mô phỏng và từ tọa độ bàn tay trong video công khai của IPN Hand (github.com/GibranBenitez/IPN-hand): đọc cả
  200 video, học từ 132 video của 36 người, 41 video của 12 người khác chỉ để chấm, 27 video bị bỏ ra.
  README ghi: "the data and annotations of the IPN Hand dataset are licensed under a Creative Commons
  Attribution 4.0 License"; README không nhắc riêng tới video. CC BY 4.0 đòi ghi nguồn, đường dẫn tới giấy phép
  và nói rõ đã thay đổi gì (ghi ở `docs/THIRD_PARTY.md` và trong chính tệp); không cấp quyền về hình ảnh hay riêng
  tư của người trong video. Đã tải ngày 17 và 18/12/2026, khi người dùng đồng ý: danh sách cử chỉ, các video (có
  **khuôn mặt** người quay), và tệp tọa độ của IPN HandS (nay không dùng). Bộ đọc tay của SimLab đọc video ngay
  trên máy phát triển, chỉ giữ lại tọa độ khớp bàn tay; hình không gửi đi đâu, không nằm trong kho mã hay bản cài.
  Tên tệp video là mã, không phải tên người. Chi tiết: `docs/HAND_SIGNS.md`.
- **Thẻ mô hình nói về nhận diện người.** Cả hai thẻ ghi: "Any form of surveillance or identity
  recognition is explicitly out of scope and not enabled by this technology". Thẻ Hand Tracking
  (10/2021) ghi thêm: "The model has been trained on limited datasets and is meant for experimental
  usage"; ứng dụng được nêu gồm "Gesture recognition", "Hand control". Thẻ BlazePose GHUM 3D
  (16/04/2021) xếp ngoài phạm vi: nhiều người trong ảnh, "Head is not visible", người đứng xa hơn
  4 m.
- **MediaPipe gửi số đo về Google.** Ghi chú quyền riêng tư của MediaPipe (sửa 05/06/2026,
  https://github.com/google-ai-edge/mediapipe, mục "Privacy Notice"; https://goo.gle/mediapipe-privacy
  dẫn tới https://developers.google.com/edge/mediapipe/solutions/tasks): "processing of the input
  data (e.g. images, video, text) takes place on device, and MediaPipe does not send that input data
  to Google servers"; nhưng "MediaPipe Tasks APIs send metrics about the performance and utilization
  of the APIs in your app to Google", và "You are responsible for obtaining informed consent from
  your app users about Google's processing of MediaPipe metrics data as required by applicable
  law." Mã của gói 1.2.3 (`vision_bundle.mjs`, đọc ngày 2026-12-14): mỗi tác vụ tạo một bộ ghi, cứ
  60 giây gửi POST tới `https://odml.pa.googleapis.com/v1/log` (thấy mã loại tác vụ, chế độ chạy và
  các số đếm, thời gian; chưa giải mã hết nội dung, chưa bắt gói mạng để kiểm); gửi lỗi một lần thì
  bộ ghi dừng. CSP của SimLab (bản phát hành và `tauri dev`) không có địa chỉ này nên lần gửi bị
  chặn; `tests/tauri-config.test.ts` giữ đúng danh sách địa chỉ. Chạy giao diện trong trình duyệt
  thường (`npm run dev`, E2E) thì không có CSP của Tauri, nên worker nhận dạng cũng chặn địa chỉ
  này ngay trong mã; PR làm phần chạy (runtime) thêm một test trong trình duyệt để chắc không có
  yêu cầu nào tới đó.
- **Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15** (Công báo số 971 + 972 ngày 24/7/2025,
  https://congbaocdn.chinhphu.vn/CongBaoCP/VanBan/2025/6/45578/57730-1-2025971-97291-2025-qh15.pdf;
  thông qua 26/6/2025, hiệu lực 01/01/2026 theo Điều 38 khoản 1), nguyên văn:
  - Điều 2 khoản 1: "Dữ liệu cá nhân là dữ liệu số hoặc thông tin dưới dạng khác xác định hoặc giúp
    xác định một con người cụ thể"; "Dữ liệu cá nhân sau khi khử nhận dạng không còn là dữ liệu cá
    nhân." Khoản 6: xử lý gồm "thu thập, phân tích, tổng hợp, … và hoạt động khác tác động đến dữ
    liệu cá nhân". Khoản 7: "Bên kiểm soát dữ liệu cá nhân là cơ quan, tổ chức, cá nhân quyết định
    mục đích và phương tiện xử lý dữ liệu cá nhân."
  - Điều 1 (phạm vi): không thấy câu nào loại trừ việc xử lý cho mục đích cá nhân hay gia đình.
  - Điều 9 khoản 2: sự đồng ý "chỉ có hiệu lực khi dựa trên sự tự nguyện và biết rõ" loại dữ liệu,
    mục đích; bên kiểm soát; quyền và nghĩa vụ của chủ thể. Khoản 3: thể hiện "rõ ràng, cụ thể, có
    thể in, sao chép bằng văn bản". Khoản 4 điểm d: "Sự im lặng hoặc không phản hồi không được coi
    là sự đồng ý."
  - Điều 24 khoản 2: với trẻ em, "người đại diện theo pháp luật thay mặt thực hiện các quyền của chủ
    thể dữ liệu cá nhân"; "Việc xử lý dữ liệu cá nhân của trẻ em nhằm công bố, tiết lộ thông tin về
    đời sống riêng tư, bí mật cá nhân của trẻ em từ đủ 07 tuổi trở lên thì phải có sự đồng ý của trẻ
    em và người đại diện theo pháp luật." Trẻ em là người dưới 16 tuổi (Luật Trẻ em, mục 3).
  - Điều 30 khoản 4: "Việc xử lý dữ liệu cá nhân bằng trí tuệ nhân tạo phải thực hiện phân loại theo
    mức độ rủi ro để có biện pháp bảo vệ dữ liệu cá nhân phù hợp."
  - Điều 31 khoản 2: "Dữ liệu sinh trắc học là dữ liệu về thuộc tính vật lý, đặc điểm sinh học cá
    biệt và ổn định của một người để xác định người đó." Khoản 4 điểm a: bên thu thập, xử lý dữ liệu
    sinh trắc học phải bảo mật vật lý thiết bị lưu trữ và truyền tải, hạn chế quyền truy cập, có hệ
    thống theo dõi để phòng ngừa, phát hiện xâm phạm.
  - Điều 21: bên kiểm soát lập hồ sơ đánh giá tác động và gửi cơ quan chuyên trách trong 60 ngày.
    Điều 38 khoản 2–3: doanh nghiệp nhỏ, khởi nghiệp được chọn làm hay không trong 5 năm; hộ kinh
    doanh, doanh nghiệp siêu nhỏ không phải làm; trừ bên kinh doanh dịch vụ xử lý dữ liệu, bên "trực
    tiếp xử lý dữ liệu cá nhân nhạy cảm" và bên xử lý dữ liệu của số lượng lớn chủ thể.
- **Nghị định 356/2025/NĐ-CP** (ký 31/12/2025; Công báo số 18 ngày 18/01/2026,
  https://congbaocdn.chinhphu.vn/180507251028987904/2026/1/17/356signed-1768638052103952849513.pdf;
  trang văn bản https://vanban.chinhphu.vn/?pageid=27160&docid=216387; hiệu lực 01/01/2026 theo Điều
  42), nguyên văn:
  - Điều 3 khoản 6: "Hình ảnh của cá nhân" là dữ liệu cá nhân cơ bản.
  - Điều 4 khoản 1 điểm đ: "Dữ liệu sinh trắc học, đặc điểm di truyền" là dữ liệu cá nhân nhạy cảm.
    Nghị định không định nghĩa thêm dữ liệu sinh trắc học (chỉ có định nghĩa ở Điều 31 của Luật).
  - Điều 6 khoản 1: cách xin đồng ý phải "bảo đảm khả năng kiểm chứng được" người đồng ý, thời điểm
    và nội dung; khoản 2: bên kiểm soát lưu sự đồng ý; khoản 3: không được "thiết lập phương thức mặc
    định đồng ý"; khoản 4: "Đối với việc xin sự đồng ý xử lý dữ liệu cá nhân nhạy cảm, chủ thể dữ
    liệu phải được thông báo rằng dữ liệu cần xử lý là dữ liệu cá nhân nhạy cảm."
  - Điều 10 khoản 1: được dùng dữ liệu cá nhân "để nghiên cứu, phát triển các thuật toán tự học, hệ
    thống trí tuệ nhân tạo" nhưng phải tuân thủ quy định bảo vệ dữ liệu. Khoản 3: bên kiểm soát
    thông báo việc xử lý tự động, "giải thích nguyên tắc hoạt động của thuật toán" và cho chủ thể
    quyền không tham gia.
  - Điều 29 khoản 1: sự cố với dữ liệu sinh trắc học thì báo chủ thể trong 72 giờ.
- **CHƯA KIỂM CHỨNG** (không tìm thấy văn bản chính thức nào nói rõ):
  - Tọa độ khớp tay, cánh tay chỉ ở trong bộ nhớ, không lưu và không gắn tên có phải là dữ liệu cá
    nhân hay dữ liệu sinh trắc học không. Định nghĩa ở Điều 31 khoản 2 nói tới dữ liệu "để xác định
    người đó"; thẻ mô hình nói công nghệ này không nhận diện người; nhưng không có hướng dẫn nào của
    cơ quan có thẩm quyền về tọa độ khớp.
  - Khung hình camera chỉ ở trong bộ nhớ trong lúc được đọc có tính là "hình ảnh của cá nhân" đang
    được "thu thập" không.
  - Ai là bên kiểm soát khi mọi việc xử lý chỉ diễn ra trên máy của người học và nhóm phát hành
    SimLab không nhận dữ liệu nào: người học, nhà trường (chủ máy), hay nhóm.
  - Luật Trí tuệ nhân tạo số 134/2025/QH15 (mục 3) có áp dụng cho bộ nhận cử chỉ này không: chưa
    tra.

Người dùng / nhà trường cần tự xác nhận (bổ sung vào mục 6, số 27–31 và 36):

1. Thông báo hay đồng ý cho người dùng **mọi lứa tuổi**: chỉ cần một thông báo trước khi bật camera,
   hay cần sự đồng ý theo Điều 9 Luật 91/2025 và Điều 6 Nghị định 356/2025; với học sinh dưới 16
   tuổi, cha mẹ có cần đồng ý không (Điều 24 khoản 2); ai là bên kiểm soát.
2. Tọa độ khớp giữ trong bộ nhớ có phải là dữ liệu sinh trắc học (dữ liệu nhạy cảm) không. Nếu có:
   phải báo người dùng đó là dữ liệu nhạy cảm (Điều 6 khoản 4 Nghị định 356/2025), có các biện pháp
   ở Điều 31 khoản 4 Luật 91/2025, và có thể phải lập hồ sơ đánh giá tác động (Điều 21).
3. Phiếu đồng ý kép khi ghi dữ liệu train (học sinh **và** phụ huynh cùng ký) có đủ không: nội dung
   phiếu theo Điều 9 khoản 2 (loại dữ liệu, mục đích, ai giữ, quyền rút lại); cách ký kiểm chứng
   được và ai lưu phiếu (Điều 6 Nghị định 356/2025); lưu tọa độ bao lâu, xóa thế nào; có cần nói
   đây là dữ liệu nhạy cảm không (điểm 2); dùng để train AI theo Điều 10 Nghị định 356/2025.
4. Có cần thông báo và giải thích cách bộ nhận cử chỉ hoạt động, cho quyền không dùng (Điều 10
   khoản 3 Nghị định 356/2025; Điều 30 khoản 4 Luật 91/2025) không. Chuột và cảm ứng luôn dùng được.
5. `site/privacy.html` nói camera không gửi gì đi. Điều đó đúng nhờ CSP chặn số đo MediaPipe; trước
   mỗi bản phát hành có tính năng này, kiểm tra lại (ví dụ bằng công cụ xem mạng) rằng không có yêu
   cầu nào tới `odml.pa.googleapis.com`.

## 5. Ứng dụng xử lý dữ liệu thế nào (tóm tắt kỹ thuật)

- Không tài khoản, không quảng cáo, không thống kê sử dụng. Mạng chỉ dùng khi: gọi AI (người dùng
  bấm), kiểm tra cập nhật trên GitHub, tải mô hình Gemma (người dùng bấm "Tải mô hình", chỉ tải
  xuống) và tra Wikipedia (chỉ khi người dùng bật). Cài đặt → AI Teacher có ô "Dữ liệu của em đi
  đâu?" liệt kê theo cài đặt hiện tại.
- Bản Android (mục 2k, `docs/ANDROID.md`, `site/privacy.html` mục "Trên Android"): SimLab không tự
  gửi gì khi mở app (không kiểm tra cập nhật; Android System WebView có cài đặt riêng); không lưu được khóa API nên không gọi AI trực tuyến hay
  giọng Gemini. Mạng chỉ dùng sau thao tác của người dùng: tải mô hình từ HuggingFace, tra Wikipedia
  (sau khi xác nhận 18+ và tự bật), phòng chơi chung SimLab 3D trong mạng nội bộ, chương trình AI
  trên chính điện thoại (địa chỉ loopback), liên kết mở trong trình duyệt. App không xin quyền
  camera hay micro. Tệp khai báo của app không đặt quy tắc sao lưu, nên Android dùng cách mặc định
  (có thể sao lưu dữ liệu app vào tài khoản Google nếu người dùng bật sao lưu).
- Chương trình AI trên máy (mục 2f): câu hỏi gửi tới địa chỉ trên chính máy, không qua mạng. Khi bật
  Think, bản nháp của AI trên máy được gửi tới AI trên mạng để xem lại. "Khoanh để hỏi": chữ/công
  thức được khoanh đi kèm câu hỏi tới AI đang chọn (trên mạng nếu chọn API; cả AI rà soát khi bật Think); ảnh vùng khoanh chỉ
  được tạo khi không có chữ, và chỉ gửi cho mô hình đọc ảnh trên máy (Gemma trong app hoặc chương
  trình trên máy), không bao giờ lên mạng.
- Camera điều khiển bằng tay (mục 2l, thiết kế đã chốt 2026-12-14, mã trong `src/input/hand/`): chỉ bật khi
  người học bấm nút, có dấu "camera đang bật" và nút tắt; chỉ trên Windows. Khung hình được hai mô
  hình MediaPipe đọc ngay trên máy thành tọa độ khớp, chỉ dùng để điều khiển con trỏ; không lưu ảnh,
  video hay tọa độ, không gửi đi. Số đo hiệu năng mà MediaPipe tự gửi về Google bị CSP chặn, và worker nhận dạng cũng chặn trong mã. Không
  có cổng 18+. Dữ liệu train (chỉ tọa độ) chỉ ghi ở bản dev, do 4 thành viên nhóm (có phiếu đồng ý
  của học sinh và phụ huynh) và 1–2 người lớn tình nguyện (giáo viên, người thân; có phiếu đồng ý
  của chính họ) ghi.
- Gửi cho nhà cung cấp AI: nội dung đề bài và kết quả đã tính. Đề có dấu hiệu thông tin cá nhân,
  nội dung không phù hợp, hoặc dấu hiệu khủng hoảng **không được gửi** (`src/safety/moderation.ts`).
- Khóa API: kho khóa của hệ điều hành (Rust), trang web không bao giờ thấy khóa.
- Nhật ký sự cố (`incidents.json`): **chỉ loại sự cố và thời gian** (test Rust
  `incident_log_keeps_only_kind_and_time`). Bản pilot: chỉ người giám sát (PIN) xem/xóa được.
- Cổng an toàn nằm trong Rust (`src-tauri/src/safety.rs`): trang web không tự mở được AI.
  Mã PIN được băm (SHA-256 có muối, 100 000 vòng), sai 5 lần thì khóa 60 giây.

## 6. Những điểm người dùng / nhà trường / phụ huynh phải xác nhận

1. Trường hoặc đơn vị tổ chức thử nghiệm có cần xin phép/thông báo theo Luật 91/2025 và Nghị định
   356/2025 không (ví dụ: ai là "bên kiểm soát dữ liệu" khi học sinh dùng máy của trường).
2. Người trả phí khóa Claude (sinh viên 18+ hoặc phụ huynh) đã đọc và chấp nhận Commercial Terms,
   Usage Policy của Anthropic, và đồng ý rằng việc học sinh dưới 18 tuổi dùng sản phẩm qua khóa
   của mình phù hợp với hướng dẫn của Anthropic về sản phẩm có người dùng dưới 18 tuổi.
3. Có cần công bố công khai việc tuân thủ luật bảo vệ trẻ em (theo hướng dẫn của Anthropic) không,
   và công bố ở đâu.
4. Phiếu đồng ý (`docs/PILOT_CONSENT.md`) có đủ cho học sinh từ 7 tuổi trở lên theo Điều 24 Luật
   91/2025 (cả học sinh và phụ huynh cùng ký) không.
5. Thời gian chuyển tiếp 18 tháng của Luật AI 134/2025 cho hệ thống giáo dục có áp dụng cho dự án
   này không.
6. Các số đường dây ở mục 4 vẫn đúng vào thời điểm thử nghiệm (gọi thử hoặc tra trang chính thức).
7. Danh sách từ khóa kiểm duyệt có phù hợp với lứa tuổi học sinh tham gia không (thầy cô xem
   `src/safety/moderation.ts`).
8. Nhà cung cấp dự phòng miễn phí (mục 2b): người tạo khóa chấp nhận điều khoản của họ; phiếu
   đồng ý ghi rõ nhà cung cấp đó; riêng Cloudflare cần xác nhận về độ tuổi.
9. Bản THPT dùng Azure AI Speech: điều khoản Microsoft **không nói** về người dưới 18 — người lớn chủ
   tài khoản và nhà trường xác nhận có phù hợp không (mục 2c).
10. Phiếu đồng ý ghi rõ: giọng nói của học sinh được gửi tới dịch vụ nhận dạng cloud (tên dịch vụ),
    app không lưu bản ghi âm; phụ huynh/người giám sát đồng ý bật micro.
11. Bản chính dùng gói miễn phí Gemini: người dùng biết âm thanh có thể được Google dùng để cải thiện
    sản phẩm và có người nghe.
12. Âm thanh Gemini có thủy vân SynthID; giọng Azure phải được công bố là giọng tổng hợp — nhãn
    "Thầy/cô AI" trên màn hình có đủ không.
13. (Bản fork) Người dùng/nhà trường đã đọc điều khoản Gemma của Google và xác nhận việc học sinh
    dùng mô hình Gemma trên máy phù hợp (mục 2d).
14. (Bản fork) Việc tải tệp mô hình từ HuggingFace trên máy của học sinh có phù hợp với quy định của
    nhà trường không; có cần tải sẵn trên máy của trường thay vì để học sinh tự tải không.
15. (Bản fork) Có cho phép học sinh dưới 18 bật tra Wikipedia không (hiện bản THPT đã tắt hẳn).
16. Giọng MMS-TTS (CC BY-NC 4.0): việc dùng SimLab (miễn phí, cho học tập, dự thi) có được coi là
    **phi thương mại** không — nếu sau này thu phí, bán, hay có tài trợ thương mại thì phải bỏ giọng
    này hoặc xin phép (mục 2e).
17. Giọng Gemini: người dùng biết chữ của câu trả lời được gửi tới Google khi bật giọng này (ô "Dữ
    liệu của em đi đâu?" có ghi), và chấp nhận điều khoản gói miễn phí.
18. Microsoft Store (ghi 2026-10-13, `docs/STORE.md`): người công bố app (chủ tài khoản Partner
    Center) đọc và chấp nhận Microsoft Store App Developer Agreement và Store Policies; tự trả lời
    bảng xếp loại độ tuổi (IARC); và xác nhận trang chính sách quyền riêng tư
    (`site/privacy.html`, đăng trên GitHub Pages) mô tả đúng app. Trang đó là mô tả kỹ thuật theo mã
    hiện tại, **không phải ý kiến pháp lý**. Chưa tìm thấy văn bản chính sách Store nói rõ app trên
    Store có được tự tải phần web không; vì vậy bản Store tắt cập nhật trong app (quyết định
    2026-10-13).
19. AI trên máy (mục 2f): người dùng đã đọc và chấp nhận điều khoản của chương trình mình cài (Ollama
    yêu cầu 18+; LM Studio là phần mềm độc quyền, giấy phép "cá nhân và/hoặc nội bộ doanh nghiệp") và
    xác nhận cách dùng ở trường/lớp có nằm trong giấy phép đó không.
20. Giấy phép của từng mô hình người dùng tải về (Llama, Qwen, Gemma…) có cho phép dùng để học tập
    như trong SimLab không — SimLab không kiểm tra.
21. Câu mâu thuẫn về độ tuổi trong chính sách quyền riêng tư của Ollama (18+ và 13+): người dùng tự
    xác nhận câu nào áp dụng cho mình.
22. Người dùng biết: nếu chính chương trình AI trên máy có tính năng cloud hay chuyển tiếp (ví dụ mô
    hình cloud của Ollama, dịch vụ cloud của LM Studio), dữ liệu có thể rời máy qua chương trình đó —
    SimLab chỉ chặn được mô hình cloud của Ollama mà nó nhận ra.
23. APKPure (mục 2k, ghi 2026-12-08): chủ tài khoản (từ 18 tuổi) đọc và chấp nhận thỏa thuận nhà
    phát triển, tự xác nhận văn bản nào ràng buộc tài khoản ((a) trong bảng điều khiển hay (b) trên
    apkpure.net), và chấp nhận luật Singapore, quyền hiển thị quảng cáo "in connection with" app
    (kể cả banner, pop-up, quảng cáo chuyển hướng sang trang khác), quyền sửa đổi app ((a) điều
    2(ii), (b) §3.1.2), giấy phép vĩnh viễn cho người dùng cuối và bản sao còn lại sau khi gỡ; tên
    và email nào hiện công khai trên trang app.
24. APKPure: có giới thiệu app cho người dưới 18 trên một trang đặt tuổi tối thiểu 13 và có quảng
    cáo bên thứ ba không; chọn xếp loại nội dung nào; xác nhận `site/privacy.html` mô tả đúng bản APK
    được đăng.
25. Khóa ký bản Android: người dùng tự tạo, giữ và sao lưu khóa cùng mật khẩu (mất thì không đăng
    được bản cập nhật cùng chữ ký); có đăng ký gói với Google (Android developer verification, 25
    USD) không.
26. APKPure: quy định của Việt Nam về phân phối ứng dụng có áp dụng cho APK học tập miễn phí này
    không (chưa tra, mục 2k).
27. Camera tay và cánh tay (mục 2l, ghi 2026-12-14): với người dùng **mọi lứa tuổi**, chỉ cần một
    thông báo trước khi bật camera hay cần sự đồng ý theo Điều 9 Luật 91/2025 và Điều 6 Nghị định
    356/2025; với học sinh dưới 16 tuổi, cha mẹ có cần đồng ý không (Điều 24 khoản 2 Luật 91/2025);
    ai là bên kiểm soát khi mọi việc xử lý chỉ diễn ra trên máy của người học (người học, nhà trường
    chủ máy, hay nhóm phát hành SimLab).
28. Tọa độ khớp tay, cánh tay chỉ giữ trong bộ nhớ có phải là dữ liệu cá nhân, hay dữ liệu sinh trắc
    học (dữ liệu nhạy cảm, Điều 4 khoản 1 điểm đ Nghị định 356/2025) không: **chưa tìm thấy văn bản
    chính thức** nói rõ. Nếu có: phải báo người dùng đó là dữ liệu nhạy cảm (Điều 6 khoản 4 Nghị
    định 356/2025), áp dụng Điều 31 khoản 4 Luật 91/2025, và xem có phải lập hồ sơ đánh giá tác động
    không (Điều 21, Điều 38 Luật 91/2025).
29. Dữ liệu train cử chỉ: phiếu đồng ý kép (học sinh **và** phụ huynh cùng ký) có đủ không; phiếu
    nêu loại dữ liệu (chỉ tọa độ), mục đích, ai giữ, giữ bao lâu, cách rút lại (Điều 9 khoản 2 Luật
    91/2025); ký theo cách kiểm chứng được và ai lưu phiếu (Điều 6 Nghị định 356/2025); có cần ghi đó
    là dữ liệu nhạy cảm không (điểm 28); việc dùng để train AI (Điều 10 khoản 1 Nghị định 356/2025).
30. Có cần thông báo, giải thích cách bộ nhận cử chỉ hoạt động và cho quyền không dùng (Điều 10
    khoản 3 Nghị định 356/2025, Điều 30 khoản 4 Luật 91/2025) không; Luật Trí tuệ nhân tạo
    134/2025/QH15 có áp dụng cho bộ nhận cử chỉ chạy trên máy không (chưa tra).
31. `site/privacy.html` nói camera không gửi gì đi: điều này chỉ đúng khi CSP chặn số đo mà
    MediaPipe tự gửi về Google (`odml.pa.googleapis.com`). Kiểm tra lại trên bản phát hành đầu tiên
    có tính năng này. Trang đó là mô tả kỹ thuật, **không phải ý kiến pháp lý**.
32. Mô hình bộ nhận cử chỉ học từ tọa độ tay của học sinh dưới 18 tuổi, **công khai** trên GitHub
    và trong bản phát hành (người dùng cho phép ngày 15/12/2026, nếu đạt ngưỡng): mô hình (vài nghìn
    con số) có phải dữ liệu cá nhân hay "dữ liệu đã khử nhận dạng" (Điều 2 khoản 1 Luật 91/2025)
    không; việc công khai có phải "công bố" cần đồng ý của trẻ **và** người đại diện (Điều 24 khoản 2)
    không. Phiếu mẫu đã hỏi riêng ý này.
33. Rút lại sự đồng ý sau khi mô hình đã công khai: mô hình và bảng kết quả đã đưa lên GitHub còn
    trong lịch sử và trong các bản cài đã tải, không thu hồi được. Phiếu mẫu nói rõ điều này; cách
    ghi như vậy có đủ để sự đồng ý "biết rõ" (Điều 9 khoản 2) không.
34. Đã chọn chỉ công bố số liệu gộp của 5 người (không còn bảng từng người A–E). Số liệu gộp của một
    nhóm nhỏ như vậy có còn được coi là dữ liệu cá nhân không.
35. Ai giữ phiếu đã ký và danh sách "mã ↔ tên" (nhà trường hay người dùng), giữ bao lâu, ai là bên
    kiểm soát dữ liệu ghi trên phiếu (ô `……` trong `docs/GESTURE_DATA_CONSENT.md`).
36. Mô hình dáng tay của SimLab 3D train từ HaGRIDv2 và (từ 18/12/2026) một phần từ IPN Hand, mô hình cú vung
    train một phần từ IPN Hand (mục 2l, ghi 2026-12-17). Với HaGRIDv2: trọng số có phải "Adapted
    Material" (bản chuyển thể) không; nếu có, tệp `data/hand_sign_model.json` phải theo giấy phép cùng loại
    (đã ghi nguồn và giấy phép trong tệp), và điều kiện đó có chạm tới phần còn lại của SimLab không. Nếu đúng là bản
    chuyển thể, tệp trọng số nay chuyển thể từ cả HaGRID (giấy phép riêng, kiểu share-alike) và IPN Hand (CC BY 4.0):
    hai điều kiện đó có dùng chung được trong một tệp không. Việc dùng tọa độ khớp
    tay của người trong hai bộ dữ liệu công khai đó có vướng quy định bảo vệ dữ liệu cá nhân của Việt Nam không:
    **chưa tra**; cũng chưa tra việc tải và xử lý trên máy phát triển các video IPN Hand có khuôn mặt người quay. Giấy
    phép của IPN Hand có gồm cả video không (README chỉ ghi "data and annotations"), và các video đã tải (có khuôn mặt)
    giữ bao lâu hay xóa ngay.
