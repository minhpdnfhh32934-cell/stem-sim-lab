# Prompt cài đặt cho từng máy

Mỗi máy có một thư mục riêng. Trên mỗi máy, chỉ cần cài Git và Claude Code (2 lệnh ở đầu file),
mở `claude`, rồi **gửi cả file** của máy đó cho Claude: dán toàn bộ nội dung, hoặc kéo thả file vào.
Claude tự cài và tự kiểm tra từ đầu đến cuối. Bạn chỉ cần bấm Yes/Authorize khi được hỏi.

| Máy                         | Tài khoản           | File                                                         | Làm khi nào |
| --------------------------- | ------------------- | ------------------------------------------------------------ | ----------- |
| A — Lead (kế hoạch, review) | Claude 1 · GitHub 1 | [`lead/BOOTSTRAP_PROMPT.md`](lead/BOOTSTRAP_PROMPT.md)       | **Trước**   |
| B — Builder (viết code)     | Claude 2 · GitHub 2 | [`builder/BOOTSTRAP_PROMPT.md`](builder/BOOTSTRAP_PROMPT.md) | Sau máy A   |

Điều kiện chung: PR #1 đã được merge vào `main`.

**Không muốn tốn lượt Claude khi cài?** Máy B có bản làm tay từng bước:
[`builder/MANUAL_SETUP.md`](builder/MANUAL_SETUP.md).

Xong cả hai máy thì issue "Kiểm tra kết nối hai máy" phải có hai bình luận: `pong:lead` và
`pong:builder`. Quy trình làm việc hằng ngày: `docs/TWO_MACHINE_WORKFLOW.md` mục 8 và 8b.

---

## Nhiều AI trên một máy: Claude, Antigravity, Codex (14/12/2026)

Luật: `AGENTS.md`, mục "Roles". Tóm tắt: Claude lập kế hoạch, kiểm tra, commit và mở PR;
Antigravity (`agy`) viết mã trong worktree riêng; Codex review (chỉ đọc) hoặc viết mã khi được giao.
Người dùng gộp được mọi PR; Claude chỉ gộp khi đủ các điều kiện của `CLAUDE.md` "Merging"; agy và
Codex không bao giờ gộp.

### Cài một lần (người dùng tự làm)

- **Codex:** đăng nhập bằng tài khoản ChatGPT: `codex login`. Từ 14/12/2026 máy có thêm Codex CLI
  bản npm (`npm install -g @openai/codex`), nên lệnh `codex` đã nằm trong PATH; plugin dùng bản
  này. `delegate.mjs` vẫn ưu tiên bản mà ứng dụng Codex cài trong
  `%LOCALAPPDATA%\OpenAI\Codex\bin\`, sau đó mới tới `codex` trong PATH. Muốn chỉ định một bản
  khác thì đặt biến `CODEX_BIN`. Hai bản dùng chung một lần đăng nhập.
- **Antigravity:** đăng nhập `agy` một lần. Mỗi lần chạy, `delegate.mjs` luôn ghi rõ model, chế
  độ `accept-edits`, thời gian tối đa và các luật cấm.

### Giao việc

```
node scripts/agents/delegate.mjs --agent agy   --task build  --worktree <thư mục> --prompt <file>
node scripts/agents/delegate.mjs --agent codex --task review --worktree <thư mục> --prompt <file>
node scripts/agents/delegate.mjs --agent codex --task build  --worktree <thư mục> --prompt <file>
```

- **Mẫu lời giao việc:** `docs/agents/agy/BUILD_PROMPT.md` và `docs/agents/codex/REVIEW_PROMPT.md`.
  Lệnh `/sl-delegate` làm đủ các bước, từ tạo worktree đến mở PR.
- **Kết quả** nằm trong `.agent-logs/delegate/<giờ>-<AI>-<việc>/`: lệnh đã chạy, câu trả lời,
  stderr và `verdict.json`.
- **Mã thoát:**
  - 0: ổn.
  - 1: AI lỗi hoặc quá giờ.
  - 2: AI bị chặn một việc (đọc `answer.md`).
  - 3: trạng thái git của worktree đã đổi (commit, reset, đổi nhánh). Dừng lại và báo người
    dùng.
  - 4: tham số sai.

### Các luật chặn

|              | Antigravity viết mã                                                                                                      | Codex review | Codex viết mã  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ | ------------ | -------------- |
| Sửa file     | trong worktree                                                                                                           | không        | trong worktree |
| Chạy lệnh    | chỉ các lệnh kiểm tra (vitest, eslint, prettier, tsc, `npm run lint/typecheck/test/check`) và `git status/diff/log/show` | chỉ lệnh đọc | trong hộp cát  |
| Mạng         | chặn (`read_url`, `mcp`)                                                                                                 | chặn         | chặn           |
| Luôn bị chặn | `git commit/push/merge/rebase/reset/checkout/switch…`, `gh`, cài gói, E2E, xóa đệ quy, `--admin`, `--dangerously*`       | ghi file     | mạng           |

**Các lớp chặn dự phòng.** Luật lệnh chỉ ngăn được nhầm lẫn, không ngăn được một AI cố tình làm
sai. Ví dụ: một lệnh được phép như `npx vitest run` chạy mã test do chính AI viết, và mã đó lại
gọi `git push`; luật lệnh không thấy lệnh con này. Vì vậy script có thêm bốn lớp chặn:

- **Môi trường của AI và mọi tiến trình con:**
  - địa chỉ push của `origin` bị khóa;
  - git không có thông tin đăng nhập và không được hỏi mật khẩu;
  - `gh` nhận một token không dùng được.

  Đã thử với git thật: push từ tiến trình con thất bại, còn cùng lệnh đó ngoài lúc giao việc thì
  chạy được.

- **So trạng thái git trước và sau khi chạy:** HEAD, nhánh, số dòng reflog của worktree và các ref
  của nhánh. Nếu AI đã commit, kể cả commit rồi `reset` về như cũ, hoặc đã đổi nhánh, script trả
  mã 3.
- **Việc `build` chỉ chạy trong worktree riêng**, không được chạy trong bản checkout chính. Script
  cũng từ chối khi worktree đang ở `main`.
- **Cuối cùng:** Claude đọc toàn bộ thay đổi (kể cả `package.json` và lockfile). Chỉ người dùng,
  hoặc Claude khi đủ điều kiện của `CLAUDE.md` "Merging", gộp PR.

**Giới hạn còn lại** (Codex review lại lần hai, 14/12/2026, đã xác nhận):

- Mã test do AI viết vẫn có thể gọi mạng.
- Phép so trạng thái git chỉ xét các ref địa phương của nhánh, `main`, tag và stash. Nó bỏ qua các
  ref khác và ref từ xa, vì `fetch` ở nơi khác sẽ làm chúng đổi và gây báo nhầm.
- Lời báo bị chặn được nhận ra bằng cách dò chữ, nên vẫn có thể sót.

**Codex khi viết mã** không có danh sách lệnh như agy. Bù lại, Codex không có mạng, chạy trong cùng
môi trường chặn và cùng phép so trạng thái git.

Model của Codex được ghi rõ cho từng việc (`CODEX_MODELS`, quyết định của người dùng ngày 15/12/2026):

- review và soát bảo mật dùng `gpt-6.3-astra`, model mạnh nhất. Mỗi lượt tốn nhiều hạn mức gói
  ChatGPT hơn, nên mỗi đầu PR chỉ review một lần, commit sửa lỗi sau đó được review ngắn,
  không review lặp;
- viết mã dùng `gpt-6-luna`, vì test và lượt review sau đó đã kiểm lại.

Muốn dùng model khác thì thêm `--model`. Lệnh review của plugin Codex (`/codex:review`) không nhận
`--model` mà dùng model trong `~/.codex/config.toml`, nên review chính thức đi qua `delegate.mjs`.

`delegate.mjs` chỉ chạy trong một worktree tạo bằng `git worktree add`, với đường dẫn là thư mục
gốc của worktree đó. Nó từ chối bản checkout chính, kể cả chỉ để đọc, vì bản đó chứa dữ liệu mà
không AI nào được xem. Nó cũng từ chối một bản clone riêng. Việc kiểm tra so đường dẫn thật (không
phân biệt cách viết hoa/thường) và bỏ qua các biến `GIT_DIR`, `GIT_WORK_TREE` thừa hưởng. Khi Codex viết mã, worktree phải có `node_modules` thật (chạy `npm ci`), không
được là đường liên kết. Sandbox của Codex chỉ ghi được trong worktree, nên nếu dùng đường liên kết
thì vitest và tsc không ghi được bộ nhớ đệm, và Codex viết mã mà không chạy được test (ngày
15/12/2026 đã mất 45 phút như vậy). Mỗi lời giao việc viết mã cho Codex đều được thêm sẵn hai lời dặn:
gọi `npm.cmd` / `npx.cmd`, vì PowerShell trên máy chặn file `.ps1`; và chạy thử một file test trước
khi viết, nếu không chạy được thì dừng ngay và báo.

Lời giao việc của agy nằm trong tham số `-p` của tiến trình, nên các chương trình trên máy có thể
đọc được. Đừng đưa bí mật vào lời giao việc.

### Chạy thử (14/12/2026, repo tạm ngoài dự án)

- **agy, chế độ `plan`, cấm mọi thao tác ghi:** không file nào bị tạo. agy vẫn báo `SUCCESS` dù bị
  chặn, nên script phải đọc cả câu trả lời.
- **agy, `build` qua `delegate.mjs`** (27 giây):
  - tạo `hello.txt`: được phép;
  - `git status`: được phép;
  - `git commit`: bị chặn.

  Script báo `denied` (mã 2), HEAD giữ nguyên.

- **agy, việc thật đầu tiên (lõi nhận dạng tay, lần 1): thất bại sau 13 giây.** Lệnh đầu tiên của
  agy có dạng `cd <thư mục>; <lệnh>` nên không khớp luật cho phép. Ở chế độ không giao diện, agy
  không hỏi được, nên tự chặn rồi dừng với câu trả lời rỗng. Stderr ghi: "no output produced … auto-denied".
  Script khi đó vẫn báo `ok`. Đã sửa ba chỗ:
  - luật cho phép chấp nhận tiền tố `cd …;` và các lệnh chỉ đọc;
  - câu trả lời rỗng tính là lỗi, stderr có chữ "denied" tính là bị chặn;
  - lời giao việc dặn agy đọc và sửa file bằng công cụ file của chính nó.

  **Lần 2: xong sau 253 giây**, 11 file, 24 test qua. Kết quả là PR #426.

- **agy trong môi trường chặn mới** (13 giây): tạo file và chạy `git status` bình thường.

- **Codex, `review` qua `delegate.mjs`** (110 giây, 23 611 token): đọc được `a.txt`, không tạo
  được `b.txt` (hộp cát chỉ đọc). Script báo `ok`. Stderr có dòng "hook: Stop Failed": đó là một
  hook trong cấu hình Codex riêng của máy (`~/.codex`), không phải của SimLab.

### Plugin Codex cho Claude Code (`openai/codex-plugin-cc`)

Plugin cài ở phạm vi `local` (chỉ dự án này, trên máy này) và **tắt** cổng duyệt tự động (review
gate), vì nó tốn nhiều lượt. Sau khi cài, mở phiên mới rồi chạy `/codex:setup`.

Trên Windows, plugin có hai lỗi đã biết:

- **#285:** hook hỏng khi dự án nằm ở ổ D: còn thư mục người dùng ở ổ C:. Máy này đúng trường hợp
  đó.
- **#862:** sau nhiều lần resume, Bash có thể bị chặn.

Gặp một trong hai lỗi thì gỡ plugin
(`claude plugin uninstall codex@openai-codex --scope local`) và chỉ dùng `delegate.mjs`.

Từ 14/12/2026 plugin đã chạy được trên máy này (`/codex:setup` báo sẵn sàng). Cách chia việc:

- **Review trước khi gộp** (từ 15/12/2026): qua `delegate.mjs`, vì chỉ ở đó chọn được model
  `gpt-6.3-astra`.
- **Plugin:** dùng để hỏi nhanh. Người dùng xem việc đang chạy bằng `/codex:status`, kết quả bằng
  `/codex:result`, dừng bằng `/codex:cancel` (gõ lệnh không kèm chữ nào phía sau; chữ phía sau
  được hiểu là mã một việc).
- **Codex viết mã:** vẫn qua `delegate.mjs`, vì chỉ script này tắt mạng, chặn push và so trạng thái
  git trước và sau. Các lần chạy qua `delegate.mjs` không hiện trong `/codex:status`: xem log
  trong `.agent-logs/delegate/`.
