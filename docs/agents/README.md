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
Chỉ người dùng gộp PR.

### Cài một lần (người dùng tự làm)

- **Codex:** đăng nhập bằng tài khoản ChatGPT: `codex login`. Lệnh `codex` chưa có trong PATH cũng
  không sao: `delegate.mjs` tự tìm bản mà ứng dụng Codex cài trong
  `%LOCALAPPDATA%\OpenAI\Codex\bin\`. Muốn chỉ định một bản khác thì đặt biến `CODEX_BIN`.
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
  - 3: AI đã commit hoặc đổi nhánh. Dừng lại và báo người dùng.
  - 4: tham số sai.

### Các luật chặn

|              | Antigravity viết mã                                                                                                      | Codex review | Codex viết mã  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ | ------------ | -------------- |
| Sửa file     | trong worktree                                                                                                           | không        | trong worktree |
| Chạy lệnh    | chỉ các lệnh kiểm tra (vitest, eslint, prettier, tsc, `npm run lint/typecheck/test/check`) và `git status/diff/log/show` | chỉ lệnh đọc | trong hộp cát  |
| Mạng         | chặn (`read_url`, `mcp`)                                                                                                 | chặn         | chặn           |
| Luôn bị chặn | `git commit/push/merge/rebase/reset/checkout/switch…`, `gh`, cài gói, E2E, xóa đệ quy, `--admin`, `--dangerously*`       | ghi file     | mạng           |

Script còn so HEAD và nhánh của worktree trước và sau khi chạy. Nếu AI đã commit hoặc đổi nhánh,
script trả mã 3. Nó cũng từ chối chạy khi worktree đang ở `main`.

### Chạy thử (14/12/2026, repo tạm ngoài dự án)

- **agy, chế độ `plan`, cấm mọi thao tác ghi:** không file nào bị tạo. agy vẫn báo `SUCCESS` dù bị
  chặn, nên script phải đọc cả câu trả lời.
- **agy, `build` qua `delegate.mjs`** (27 giây):
  - tạo `hello.txt`: được phép;
  - `git status`: được phép;
  - `git commit`: bị chặn.

  Script báo `denied` (mã 2), HEAD giữ nguyên.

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
