# Kế hoạch chấm điểm bộ nhận cử chỉ, bản 1

Người dùng chốt ngày 16/12/2026, **trước khi ghi bất kỳ dữ liệu thật nào**. Các mức dưới đây là mức
được chọn trước, không dựa trên số đo nào. Tệp này không được sửa sau khi đã commit: chương trình chấm
điểm từ chối một kế hoạch có hơn một commit. Muốn đổi thì viết `plan-v2.md` **trước** buổi ghi thật
đầu tiên; sau khi đã xem kết quả thì không đổi mức.

## Dữ liệu

- 5 người, mỗi người ít nhất 2 buổi. Buổi thử không được dùng.
- Tư thế tay: chụm, nắm, chỉ, xòe, không làm gì. Chuyển động cánh tay: đẩy tới, kéo về, vuốt trái,
  vuốt phải, giơ tay, không làm gì.
- Danh sách lượt ghi của một buổi: `PROTOCOL_1` trong `src/input/hand/gestureProtocol.ts`.

## Cách chấm

- Mỗi vòng để riêng một người: train và chỉnh ngưỡng trên 4 người kia, chấm trên người để riêng. Đủ 5
  vòng thì mỗi người được chấm đúng một lần bởi mô hình chưa từng thấy họ.
- **Mọi mức phải đạt ở từng người trong cả 5 người.** Một người không đạt là không đạt; không lấy
  trung bình để bù.
- Quyết định chỉ dùng lần train với seed 1. Seed 2 và 3 chỉ để xem kết quả có ổn định không.
- Chỉ công khai kết quả gộp của cả 5 người.
- Phần chữ dưới đây tả lại mã trong `src/input/hand/learn/` ở commit `a798640e`. Chỗ nào chữ và mã khác
  nhau thì theo mã ở commit đó; các mức đạt thì theo khối số ở cuối tệp.

**Điểm tư thế** là macro-F1 (trung bình F1, từ 0 đến 1) của 5 tư thế, gồm cả "không làm gì", tính theo
từng khung hình của các lượt tư thế. 500 ms đầu mỗi lượt vẫn được chạy qua nhưng không tính điểm. Khung hình mất bàn tay tính là máy đoán
"không làm gì". **Bấm nhầm** là mỗi lần bắt đầu bấm trong các lượt ngồi tự nhiên, trừ lượt "dùng tay
như khi điều khiển SimLab" (ở đó người ghi chụm thật), chia cho số phút của chính các lượt được tính.

**Điểm chuyển động** là macro-F1 của 5 chuyển động thật. "Không làm gì" chỉ là một câu trả lời của máy,
không phải nhóm thứ sáu được lấy trung bình. Một lượt chỉ tính là máy nhận ra khi có **đúng một** lần
nhận trong 2 giây sau hiệu lệnh (tính cả lúc có hiệu lệnh, muộn nhất là lúc hết lượt); không có hoặc có hơn một lần thì tính là "không
làm gì". **Nhận nhầm** là mọi lần nhận trong các lượt tư thế và các lượt ngồi tự nhiên, chia cho số phút
của các lượt đó.

**Chỉnh ngưỡng** dùng điểm tính chung trên 4 người train, với giới hạn 1 lần nhầm mỗi phút:

- Luật tư thế, luật chuyển động và mô hình chuyển động: chọn ngưỡng có macro-F1 cao nhất.
- Mô hình tư thế: chọn ngưỡng nhận đúng "chụm" nhiều nhất, với số lần bấm nhầm không quá mức của bộ luật
  đã chỉnh và không quá 1 lần mỗi phút.
- Không ngưỡng nào giữ được giới hạn thì lấy ngưỡng ít nhầm nhất và vẫn đem chấm.
- Hai ngưỡng bằng điểm nhau thì lấy ngưỡng đứng trước trong danh sách của chương trình.

## Mức đạt

**Tư thế tay.** Mô hình (MLP, train bằng TypeScript hoặc PyTorch) phải hơn **cả hai** bộ luật: bộ đang
dùng trong phần mềm và bộ được chỉnh lại trên 4 người:

- macro-F1 cao hơn ít nhất 0,05;
- số lần bấm nhầm mỗi phút không nhiều hơn;
- tỉ lệ nhận đúng "chụm" không thấp hơn quá 0,02;
- người nào cũng phải có khung hình được chấm ở đủ 5 tư thế;
- macro-F1 của hai cách train không lệch nhau quá 0,05; lệch hơn thì không chọn mô hình tư thế nào.

**Chuyển động cánh tay.** Macro-F1 ít nhất 0,70 và nhận nhầm tối đa 1 lần mỗi phút. Mô hình (hồi quy
logistic hoặc GRU) còn phải có macro-F1 hơn cách dùng luật ít nhất 0,05. Không cách nào đạt thì phần mềm
không có cử chỉ chuyển động.

**Chọn cách thắng**, riêng cho tư thế và riêng cho chuyển động: xét các cách đã đạt theo thứ tự
`simplicityOrder`, từ đơn giản đến phức tạp. Cách đầu tiên đạt là cách đang dẫn. Cách sau chỉ thay được
cách **đang dẫn** khi ở từng người đều có macro-F1 hơn nó ít nhất 0,03 và không nhầm nhiều hơn nó.

Vì vậy, khi luật chuyển động đã đạt mức, một mô hình nhận nhầm nhiều hơn luật thì không được chọn, dù
vẫn dưới 1 lần mỗi phút.

## Các con số chương trình đọc

```json
{
  "planVersion": 1,
  "minPeople": 5,
  "minSessionsPerPerson": 2,
  "pose": {
    "f1GainOverTunedRules": 0.05,
    "falsePressesPerMinNotWorse": true,
    "pinchRecallMaxDrop": 0.02
  },
  "motion": { "minMacroF1": 0.7, "maxFalseTriggersPerMin": 1, "modelGainOverRule": 0.05 },
  "trainerSanityMaxF1Gap": 0.05,
  "simplicityOrder": ["rule", "logreg.ts", "mlp.ts", "mlp.torch", "gru.torch"],
  "complexMustBeatSimplerBy": 0.03
}
```
