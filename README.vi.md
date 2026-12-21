<div align="center">

# ✅ TickDone

**Ứng dụng lập kế hoạch tất cả trong một: nhanh, riêng tư và chạy hoàn toàn trên máy của bạn.**

Công việc, lịch, kanban, timeline, ma trận Eisenhower, thói quen, hẹn giờ tập trung, đếm ngược và ghi chú:
một ứng dụng, một file SQLite, không cần tài khoản, không cần đám mây.

[Trang giới thiệu](https://tickdone.vercel.app/vi/) · [English](README.md) · Tiếng Việt

[![CI](https://github.com/buihuynhhung/TickDone/actions/workflows/ci.yml/badge.svg)](https://github.com/buihuynhhung/TickDone/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522.13-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-ready-8A2BE2)

</div>

<p align="center">
  <img src="docs/screenshots/today.png" alt="Bảng Today với công việc và thói quen" width="100%">
</p>

<table>
  <tr>
    <td><img src="docs/screenshots/calendar.png" alt="Lịch"></td>
    <td><img src="docs/screenshots/timeline.png" alt="Timeline"></td>
  </tr>
  <tr>
    <td align="center"><sub>Lịch</sub></td>
    <td align="center"><sub>Timeline</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/habits.png" alt="Thói quen"></td>
    <td><img src="docs/screenshots/focus.png" alt="Hẹn giờ tập trung"></td>
  </tr>
  <tr>
    <td align="center"><sub>Thói quen</sub></td>
    <td align="center"><sub>Hẹn giờ tập trung</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/countdown.png" alt="Đếm ngược"></td>
    <td><img src="docs/screenshots/statistics.png" alt="Thống kê"></td>
  </tr>
  <tr>
    <td align="center"><sub>Đếm ngược</sub></td>
    <td align="center"><sub>Thống kê</sub></td>
  </tr>
</table>

<p align="center"><sub>Ảnh chụp dùng dữ liệu mẫu.</sub></p>

---

## Vì sao chọn TickDone?

- **Dữ liệu ở máy bạn.** Toàn bộ dữ liệu nằm trong một file SQLite trên ổ đĩa. Không đồng bộ, không theo dõi, không gửi đi đâu cả.
- **Mọi thứ ở một chỗ.** Những công cụ năng suất thường phải dùng tới năm ứng dụng, gói gọn trong một giao diện gọn gàng lấy cảm hứng từ TickTick.
- **Chạy offline.** Không đăng nhập, không máy chủ phải trả tiền. Lịch đã đăng ký vẫn hiển thị từ bộ nhớ đệm khi mất mạng.
- **Sẵn sàng cho AI.** Máy chủ [MCP](https://modelcontextprotocol.io) tích hợp sẵn cho phép trợ lý như Claude Code hay Cursor đọc lịch trong ngày, tạo hoặc hoàn thành công việc giúp bạn.
- **An toàn mặc định.** API chỉ trả lời các host nội bộ, từ chối origin lạ của trình duyệt và chỉ nhận lệnh ghi dạng JSON, nên các trang web khác không thể chạm tới dữ liệu của bạn.

## Tính năng

| | Tính năng | Điểm nổi bật |
|---|---|---|
| 📋 | **Công việc** | Danh sách và thẻ, việc con, độ ưu tiên, lặp lại, nhiều lời nhắc, thùng rác có khôi phục |
| 📅 | **Lịch** | Công việc hiển thị cạnh Google Calendar hoặc bất kỳ nguồn `.ics` / `webcal://` nào |
| 🗂️ | **Kanban** | Cột riêng cho từng danh sách (To do / Doing / Done), đổi tên hoặc thêm cột, kéo thả |
| 📊 | **Timeline** | Dạng Gantt theo tuần và tháng; kéo để dời, kéo mép để đổi thời lượng |
| 🎯 | **Ma trận Eisenhower** | Sắp xếp việc theo mức khẩn cấp và quan trọng |
| 🔁 | **Thói quen** | Bảng theo tuần, chuỗi ngày, lịch tháng, ghi cảm nghĩ khi check-in |
| ⏱️ | **Tập trung** | Pomodoro và bấm giờ, gắn công việc, ghi chú phiên, dòng thời gian trong ngày |
| ⏳ | **Đếm ngược** | Còn bao nhiêu ngày hoặc đã qua bao lâu, lặp hằng năm, nền gradient hoặc ảnh |
| 📝 | **Danh sách ghi chú** | Ghi chú Markdown tự lưu, ghim và mẫu có sẵn |
| 📈 | **Thống kê** | Xu hướng hoàn thành, tập trung và thói quen, điểm thành tích |
| 👤 | **Hồ sơ** | Ảnh đại diện, màu chủ đạo, giảm chuyển động, xuất JSON một chạm |
| 🤖 | **Máy chủ MCP** | Cho trợ lý AI đọc và quản lý công việc, ghi chú của bạn |

## Bắt đầu nhanh

**Yêu cầu:** Node.js **22.13 trở lên** (TickDone dùng `node:sqlite` có sẵn trong Node). Chạy được trên Windows, macOS và Linux.

```bash
git clone https://github.com/buihuynhhung/TickDone.git
cd TickDone
npm install
npm run dev
```

Sau đó mở **http://127.0.0.1:5173**.

`npm run dev` khởi động cùng lúc API (cổng `8797`) và máy chủ dev của Vite. Vite chuyển tiếp `/api` sang API, nên trình duyệt chỉ làm việc với cổng `5173`.

### Bản build chạy thật

```bash
npm run build   # kiểm tra kiểu + build web vào web/dist
npm start       # API phục vụ web/dist tại http://127.0.0.1:8797
```

API chỉ phục vụ bản build khi có file `web/dist/index.html`, nên hãy chạy `npm run build` một lần trước `npm start`.

## Các lệnh

| Lệnh | Tác dụng |
|---|---|
| `npm run dev` | Chạy API và web, tự tải lại khi sửa mã |
| `npm run build` | Kiểm tra kiểu và build ứng dụng web |
| `npm start` | Phục vụ bản build và API trên cùng một cổng |
| `npm run mcp` | Chạy máy chủ MCP qua stdio |
| `npm run check` | Chạy self-test cho ngày giờ, lặp lại, đếm ngược, thói quen, công việc, ghi chú và MCP |
| `npm run typecheck` | Kiểm tra kiểu phần web (thêm `-w server` cho phần server) |

## Cấu hình

Mọi thiết lập đều là biến môi trường tùy chọn.

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `8797` | Cổng của API. Vite chuyển tiếp tới cùng cổng này. |
| `TICKDONE_DB` | `data/tickdone.db` | Đường dẫn file cơ sở dữ liệu SQLite |
| `TICKDONE_HOSTS` | `127.0.0.1`, `localhost`, `::1` | Thêm tên Host mà API chấp nhận |
| `TICKDONE_ORIGIN` | `http://127.0.0.1:5173`, `http://localhost:5173` | Danh sách origin (cách nhau bởi dấu phẩy) được phép gọi API |
| `TICKDONE_API` | `http://127.0.0.1:8797` | API mà máy chủ MCP gọi tới khi API đang chạy |
| `TICKDONE_TEST_TZ` | `Asia/Ho_Chi_Minh` | Múi giờ cố định khi chạy `npm run check` |

## Dữ liệu của bạn

- Mọi thứ được lưu trong `data/tickdone.db` (SQLite chế độ WAL, nên ứng dụng và máy chủ MCP dùng chung file cùng lúc được).
- **Sao lưu** bằng cách chép `tickdone.db`, `tickdone.db-wal` và `tickdone.db-shm` khi máy chủ đã dừng. Hai file `-wal` và `-shm` không có khi không có kết nối nào.
- **Xuất** toàn bộ dữ liệu thành một file JSON tại **Hồ sơ → Data → Export** (`GET /api/profile/export`).
- Cơ sở dữ liệu cũ được nâng cấp tại chỗ khi phiên bản mới thêm cột.

## Tích hợp trợ lý AI (MCP)

TickDone có sẵn máy chủ MCP để trợ lý chạy trên máy đọc công việc hôm nay, trả lời dựa trên danh sách và ghi chú, tạo hoặc hoàn thành công việc.

Máy chủ dùng stdio. Khi API đang chạy, nó đi qua API để chỉ có một nơi ghi dữ liệu; khi API dừng, nó mở trực tiếp cơ sở dữ liệu.

Đăng ký trong ứng dụng hỗ trợ MCP (Claude Code, Cursor và các ứng dụng khác) dưới dạng máy chủ stdio tên `tickdone`:

```json
{
  "mcpServers": {
    "tickdone": {
      "command": "npx",
      "args": ["tsx", "server/src/mcp.ts"],
      "cwd": "/duong/dan/toi/TickDone"
    }
  }
}
```

Hoặc chạy từ thư mục gốc bằng `npm run mcp`. Tiến trình sẽ chờ ứng dụng chủ qua stdin, nên khi chạy tay nó chỉ in `tickdone MCP server on stdio`.

**Công cụ:** `overview`, `list_tasks`, `get_task`, `create_task`, `update_task`, `complete_task`, `delete_task`, `restore_task`, `create_list`, `list_notes`, `create_note`, `update_note`
**Prompt:** `briefing` yêu cầu bản tóm tắt trong ngày.
Ngày giờ theo giờ địa phương, dạng `YYYY-MM-DD` hoặc `YYYY-MM-DDTHH:mm`.

## Công nghệ

- **Web:** React 19, TypeScript, Vite 7, date-fns
- **API:** Hono trên Node.js, kiểm tra dữ liệu bằng Zod
- **Lưu trữ:** SQLite qua `node:sqlite` có sẵn trong Node
- **AI:** SDK máy chủ và client của Model Context Protocol

```
TickDone/
├── server/src/   API, cơ sở dữ liệu, máy chủ MCP và self-test
├── web/src/      Ứng dụng React: khung, các màn hình và component
├── web/public/   Tài nguyên tĩnh (ảnh mẫu cho đếm ngược)
└── data/         Cơ sở dữ liệu SQLite trên máy (git bỏ qua)
```

## Hướng dẫn tính năng

<details>
<summary><b>📅 Lịch đăng ký</b></summary>

Màn hình lịch có thể hiển thị sự kiện Google Calendar bên cạnh công việc. TickDone đọc địa chỉ iCal của lịch, nên không lưu thông tin đăng nhập Google nào.

1. Google Calendar → **Cài đặt** → chọn lịch → **Địa chỉ bí mật ở định dạng iCal** → sao chép.
2. TickDone → **Calendar** → **+ Add** trong mục Calendars → dán địa chỉ, chọn màu, thêm.

Lịch được làm mới tối đa 15 phút một lần (hoặc ngay lập tức với nút ⟳). Sự kiện chỉ xem được, vẽ với viền nét đứt; bỏ chọn để ẩn lịch, bấm chấm màu để đổi màu. Mọi địa chỉ `.ics` hoặc `webcal://` đều dùng được, kể cả lịch ngày lễ công khai.

> "Địa chỉ bí mật" của Google giống một chìa khóa: ai có nó đều đọc được lịch đó. TickDone chỉ giữ nó trong cơ sở dữ liệu trên máy và không gửi đi nơi nào khác.

</details>

<details>
<summary><b>📊 Timeline</b></summary>

Mỗi công việc có ngày là một thanh ngang, một dòng cho mỗi việc, gom theo danh sách.

- **Week** và **Month** đổi khoảng thời gian; **‹ / Today / ›** để di chuyển. Khoảng thời gian luôn vừa khung, không phải cuộn ngang.
- Kéo thanh để dời công việc, kéo mép để đổi thời lượng. Việc có giờ cụ thể giữ nguyên giờ trong ngày.
- Bấm vào thanh để mở công việc. Bấm vào một ngày ở dòng **＋ Add task** để tạo việc vào ngày đó.
- Việc chưa có ngày nằm ở **Schedule Tasks** bên phải; kéo vào lưới để lên lịch.
- Bộ chọn danh sách thu hẹp mọi thứ về một danh sách. Việc đã xong vẫn hiện, mờ và gạch ngang.

</details>

<details>
<summary><b>⏱️ Tập trung</b></summary>

- **Pomo** đếm ngược, **Stopwatch** đếm lên. Không đổi chế độ được khi phiên đang chạy.
- Phiên dưới một phút bị bỏ qua. Phiên đang mở sẽ tiếp tục sau khi tải lại trang; phiên để quá thời gian được lưu đủ thời lượng.
- Khi hết một pomo: **Relax** bắt đầu nghỉ, **Skip** sang pomo tiếp theo, **Exit** quay về đồng hồ. Cứ sau số pomo đặt ở *Long break after* thì được nghỉ dài.
- Gắn một công việc trong Today để dòng thời gian và thống kê hiện tên việc.
- **Focus Note** tự lưu; **⋯ → Edit Focus Duration** sửa một bản ghi. Độ dài và tự động bắt đầu nằm trong **⋯ → Focus Settings** (lưu theo từng trình duyệt).

</details>

<details>
<summary><b>⏳ Đếm ngược</b></summary>

- Bấm vào con số để đổi ngày → tuần → tháng.
- Ngày đã qua sẽ đếm lên màu xanh ("Days since …"), hoặc tự chuyển sang năm sau với **Every year**.
- Rê chuột lên thẻ để **Pin** hoặc mở **⋯** (Edit, Style, Archive, Delete).
- **Style** có chín gradient, màu tùy chọn, màu số, chín ảnh mẫu hoặc ảnh của bạn (thu nhỏ còn 1600 px và lưu trên máy).
- Bấm vào thẻ để mở toàn màn hình kèm ghi chú. Thẻ đã lưu trữ nằm ở **⋯ → Archived countdowns**.

</details>

<details>
<summary><b>🔁 Thói quen</b></summary>

- Các dòng được gom theo Morning, Afternoon, Evening và Others, mỗi dòng có tổng số lần check-in, chuỗi hiện tại và bảy ngày gần nhất.
- Khung chi tiết hiển thị check-in trong tháng và từ trước tới nay, tỷ lệ tháng và chuỗi ngày (bấm để xem chuỗi dài nhất), cùng lịch tháng và Habit Log.
- Bấm vào ngày bất kỳ trong quá khứ để bật/tắt check-in và ghi cảm nghĩ cho ngày đó.
- Chuỗi ngày tính tới hôm nay, hoặc tới hôm qua nếu hôm nay chưa check-in, nên không bị về 0 mỗi sáng.

</details>

<details>
<summary><b>📈 Thống kê</b></summary>

Mở từ menu ảnh đại diện ở đầu thanh bên.

- **Overview:** số liệu tổng, đường năng suất, điểm thành tích, bốn biểu đồ xu hướng (Day / Week / Month) và vòng thói quen trong tuần.
- **Task:** số việc hoàn thành và tỷ lệ hoàn thành theo ngày, tuần hoặc tháng, chia theo danh sách, độ ưu tiên và thẻ.
- **Focus:** tổng quan, biểu đồ tròn chi tiết, các phiên tập trung, xu hướng và lưới nhiệt theo tuần.

Mọi con số đều lấy từ cơ sở dữ liệu trên máy. Dòng "more productive than N%" so 30 ngày gần nhất của bạn với một đường chuẩn cố định, còn điểm thành tích là `hoàn thành × 3 + pomo × 2 + số khối 10 phút tập trung + số lần check-in` trong bảy ngày qua.

</details>

<details>
<summary><b>📝 Danh sách ghi chú</b></summary>

- Chọn **Task List** hoặc **Note List** khi tạo danh sách; sau đó không đổi được.
- Danh sách ghi chú mở thành trang ghi chú. Ghi chú không hoàn thành hay lên lịch được, và không thêm công việc vào danh sách này được.
- Bắt đầu từ mẫu Meeting note, Reading note hoặc Weekly review. Trình soạn thảo tự lưu, ghi chú được ghim luôn nằm trên cùng.

</details>

<details>
<summary><b>💡 Ghi chú về cách hoạt động</b></summary>

- Lời nhắc là khoảng cách so với giờ bắt đầu ("15 phút trước") hoặc một thời điểm cố định. Lời nhắc dạng khoảng cách đi theo công việc lặp sang lần kế tiếp.
- Lời nhắc trễ quá 12 giờ sẽ được đánh dấu là đã lỡ thay vì bật lên khi mở ứng dụng.
- Tên danh sách có thể bắt đầu bằng emoji; emoji đó trở thành biểu tượng của danh sách ("🏡 Family").
- Mỗi danh sách, kể cả Inbox, có cột kanban riêng. All / Today / Tomorrow / Next 7 Days thì nhóm theo ngày.

</details>

## Kiểm thử

```bash
npm run check                 # self-test (dùng cơ sở dữ liệu tạm)
npm run typecheck             # phần web
npm run typecheck -w server   # phần server
```

`npm run check` đặt `TICKDONE_DB` thành một file tạm, nên không bao giờ đụng tới dữ liệu thật của bạn.

## Đóng góp

Mọi báo lỗi, ý tưởng và pull request đều được hoan nghênh. Xem [hướng dẫn đóng góp](CONTRIBUTING.md) (tiếng Anh) để bắt đầu, và [changelog](CHANGELOG.md) để biết những thay đổi.

## Giấy phép

TickDone được phát hành theo [giấy phép MIT](LICENSE).

---

<div align="center">
Dành cho những ai muốn kế hoạch của mình nằm trên chính máy tính của mình.
</div>
