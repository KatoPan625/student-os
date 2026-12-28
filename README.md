# Student OS

Gom môn học, deadline và lịch học của một sinh viên vào một chỗ, và thêm lịch bằng một câu tiếng Việt thay vì điền biểu mẫu.

[![Next.js 16 + TypeScript](https://img.shields.io/badge/Next.js_16-TypeScript-3178c6?style=flat)](package.json)
[![CI](https://github.com/KatoPan625/student-os/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KatoPan625/student-os/actions/workflows/ci.yml)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Fpanstudentos.vercel.app%2Flogin&style=flat&label=website)](https://panstudentos.vercel.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey?style=flat)](LICENSE)

[Mở Student OS](https://panstudentos.vercel.app) · [Kết quả kiểm tra](docs/VERIFICATION.md)

![Trang Tuần của Student OS: lưới bảy ngày với buổi học theo màu môn, hạn nộp dưới chân mỗi ngày và dải đỏ báo bài quá hạn](docs/demo.png)

Ảnh chụp giao diện với dữ liệu mẫu.

## Kiến trúc

Một ứng dụng Next.js duy nhất: trang được render phía server, ghi dữ liệu qua Server Action. Trình duyệt không gọi thẳng database hay Gemini. Postgres tự kiểm tra quyền sở hữu từng dòng.

```mermaid
flowchart TB
  browser["Trình duyệt<br/>tuần, tháng, bài tập, chat"]

  subgraph next["Next.js trên Vercel"]
    proxy["proxy.ts<br/>làm mới phiên"]
    pages["Trang và calendar.ics<br/>đọc dữ liệu"]
    actions["Server Actions<br/>kiểm tra và ghi"]
    assistant["Trợ lý<br/>hạn mức, kiểm tra câu trả lời"]
    reminders["api/reminders<br/>mã hóa và gửi nhắc lịch"]
  end

  subgraph supabase["Supabase"]
    auth["Auth<br/>email, mật khẩu, PKCE"]
    db[("Postgres<br/>RLS theo user_id")]
    cron["pg_cron<br/>mỗi phút tìm lịch sắp tới"]
  end

  gemini["Gemini API<br/>JSON theo schema"]
  push["Dịch vụ đẩy của trình duyệt<br/>Google, Apple, Mozilla, Microsoft"]

  browser --> proxy
  proxy --> pages
  proxy --> actions
  proxy -. "cookie phiên" .-> auth
  pages --> db
  actions --> db
  actions -- "chat, ảnh TKB" --> assistant
  assistant --> gemini
  assistant -- "hạn mức, bản ghi mới" --> db
  db --> cron
  cron -- "lịch cần nhắc, mã bí mật" --> reminders
  reminders --> push
  push -. "thông báo khi app đóng" .-> browser
```

1. [`proxy.ts`](src/proxy.ts) làm mới phiên Supabase ở mỗi request. Mọi trang và Server Action sau đăng nhập gọi lại [`requireUser`](src/lib/auth.ts).
2. [`getStudentData`](src/lib/data.ts) đọc song song môn học, bài tập, buổi học và phiên tập trung, theo từng trang 1.000 dòng.
3. Biểu mẫu đi qua [`parseStudentForm`](src/lib/validation.ts) rồi ghi vào Postgres. RLS và khóa ngoại ghép kiểm tra lại quyền sở hữu.
4. Với trợ lý, server trừ hạn mức, gửi câu hỏi kèm danh sách môn và lịch 14 ngày tới cho Gemini, rồi kiểm tra JSON trả về trước khi ghi.
5. Với trợ lý và phiên học, mã do trình duyệt tạo được dùng làm khóa chính, nên bấm "Thử lại" không tạo bản trùng.
6. Mỗi phút, hàm [`send_due_reminders`](supabase/migrations/202612280001_reminders.sql) trong Postgres chọn lịch cần nhắc và gửi sang [`/api/reminders`](src/app/api/reminders/route.ts). Route này chỉ mã hóa và gửi, rồi trả về trình duyệt nào không còn và lần nào cần gửi lại.

## Quyết định kỹ thuật và đánh đổi

| Quyết định | Lựa chọn | Lý do và đánh đổi |
|---|---|---|
| Phân quyền | RLS trên từng bảng, khóa ngoại ghép `(subject_id, user_id)` | Một lỗi trong code ứng dụng không làm lộ dữ liệu người khác, và không gắn được bài tập vào môn của người khác. Đổi lại, mỗi bảng mới phải có policy riêng. |
| Chống tạo trùng | UUID của yêu cầu là khóa chính; chuỗi buổi học dùng UUID suy ra từ mã yêu cầu | Gửi lại sau khi mất kết nối vẫn an toàn khi chạy nhiều instance. Môn mới và lịch của nó là hai lần ghi, nên lỗi giữa chừng có thể để lại môn chưa có lịch. |
| Hạn mức Gemini | Bộ đếm trong Postgres, hàm `take_assistant_quota`, 10 lần mỗi phút mỗi tài khoản | Đúng cả khi chạy serverless và người dùng không tự đặt lại được. Không kiểm tra được hạn mức thì từ chối gọi. |
| Đầu ra của AI | JSON theo schema, sau đó server kiểm tra lại; chỉ được thêm, không sửa hay xóa | Gemini hiểu sai cũng không phá dữ liệu cũ. Sửa và xóa phải làm bằng biểu mẫu. |
| Nhắc lịch | Database chọn và đẩy dữ liệu cần gửi sang app | App không phải giữ khóa đọc được dữ liệu của mọi người. Đổi lại, kết quả gửi tới phút sau mới được xử lý, và lần gửi không có trả lời thì gửi lại nên hiếm khi có thông báo trùng. |
| Máy nhận nhắc lịch | Gắn với phiên đăng nhập đã bật nó | Đổi mật khẩu hoặc đăng xuất thì máy đó ngừng nhận ngay, kể cả máy bị mất. Đăng xuất chỉ tác động lên máy đang dùng. |
| Lịch lặp | Tạo sẵn từng buổi, tối đa 26 tuần | Truy vấn và sửa từng buổi đơn giản. Khi xóa, chuỗi được nhận ra bằng thời điểm tạo, môn, thứ và khung giờ, nên buổi đã đổi giờ sẽ không còn thuộc chuỗi. |

## Công nghệ và cấu trúc

| Lớp | Công nghệ và vai trò |
|---|---|
| Ứng dụng | Next.js 16 App Router, React 19, TypeScript 6 |
| Dữ liệu | Supabase Postgres, 5 migration SQL; `pg_cron`, `pg_net` và Vault cho nhắc lịch |
| Đăng nhập | Supabase Auth qua `@supabase/ssr`, phiên trong cookie |
| AI | Gemini REST API gọi từ server, không dùng SDK |
| Nhắc lịch | Web Push qua `web-push`, service worker chỉ hiện thông báo |
| Kiểm tra | `node --test`, ESLint, `tsc`, GitHub Actions |
| Triển khai | Vercel |

```text
.
├── src/
│   ├── app/
│   │   ├── (student)/        Trang sau đăng nhập và Server Actions
│   │   ├── api/reminders/    Gửi nhắc lịch do database gọi
│   │   ├── auth/callback/    Đổi mã xác nhận email lấy phiên
│   │   ├── calendar.ics/     Tải lịch
│   │   ├── login/            Đăng nhập, đăng ký, quên mật khẩu
│   │   ├── reset-password/   Đặt mật khẩu mới
│   │   └── styles/           CSS từng màn hình, phần dùng chung ở globals.css
│   ├── components/student/   Tuần, tháng, bài tập, môn học, thêm nhanh, trợ lý
│   ├── lib/                  Nghiệp vụ, kiểm tra dữ liệu, Supabase, Gemini
│   └── proxy.ts              Làm mới phiên ở mỗi request
├── supabase/
│   ├── migrations/           Bảng, RLS, hàm hạn mức, lịch nhắc mỗi phút
│   └── tests/                Kiểm tra RLS và nhắc lịch bằng SQL
├── tests/                    Unit test và fixture giao diện
├── scripts/                  Kiểm tra RLS bằng tài khoản thật, chạy fixture, tạo khóa nhắc lịch
└── next.config.ts            Header bảo mật
```

## Chạy trên máy

Cần Node.js 24 trở lên, npm và một project Supabase.

```powershell
git clone https://github.com/KatoPan625/student-os.git
cd student-os
npm ci
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Điền `.env.local`, chạy migration theo mục **Cấu hình Supabase** bên dưới, rồi:

```powershell
npm run dev
```

Mở http://127.0.0.1:3000. Khi chưa cấu hình Supabase, trang đăng nhập vẫn mở được nhưng khóa nút gửi.

<details>
<summary>Biến môi trường</summary>

| Biến | Bắt buộc | Mặc định | Mô tả |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Có | trống | URL của project Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Có | trống | Publishable key. Không dùng secret key hay service-role key |
| `NEXT_PUBLIC_SITE_URL` | Khi deploy | `http://127.0.0.1:3000` | Origin của trang, dùng cho link trong email |
| `GEMINI_API_KEY` | Không | trống | Chỉ dùng phía server. Thiếu thì trợ lý và nhập ảnh báo chưa cấu hình |
| `GEMINI_MODEL` | Không | `gemini-3.5-flash-lite` | Model phải hỗ trợ đầu ra JSON theo schema |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `REMINDER_SECRET` | Không | trống | Chỉ dùng phía server, để gửi nhắc lịch. Thiếu thì mục nhắc lịch không hiện trong Menu |
| `SUPABASE_TEST_URL`, `SUPABASE_TEST_PUBLISHABLE_KEY` | Không | trống | Project thử cho `npm run test:rls` |
| `TEST_USER_A_EMAIL`, `TEST_USER_A_PASSWORD`, `TEST_USER_B_EMAIL`, `TEST_USER_B_PASSWORD` | Không | trống | Hai tài khoản thử đã xác nhận email |

Khởi động lại server sau khi sửa. Biến `NEXT_PUBLIC_*` được nhúng lúc build, nên đổi trên Vercel thì phải deploy lại.

</details>

<details>
<summary>Cấu hình Supabase (làm một lần)</summary>

1. Tạo project Supabase riêng. Trong SQL Editor, chạy từng file trong [`supabase/migrations/`](supabase/migrations) theo thứ tự tên file, mỗi file một lần.
2. Lấy URL và publishable key trong **Project Settings → API**, điền vào `.env.local`.
3. **Authentication → URL Configuration**: đặt Site URL là `http://127.0.0.1:3000`, thêm hai redirect URL:
   - `http://127.0.0.1:3000/auth/callback`
   - `http://127.0.0.1:3000/auth/callback?next=/reset-password`
4. Bật đăng nhập bằng email và mật khẩu. Giữ link mặc định `{{ .ConfirmationURL }}` trong email xác nhận và email đặt lại mật khẩu.

Dùng đúng `127.0.0.1`, không đổi qua `localhost`, và mở link xác nhận trong cùng trình duyệt đã đăng ký. Nếu không, cookie PKCE sẽ không khớp.

</details>

<details>
<summary>Triển khai lên Vercel</summary>

1. Chạy đủ migration trên project Supabase dùng cho bản production.
2. Tạo project Vercel nối với repo, framework Next.js, Node 24.
3. Thêm các biến môi trường ở trên. Đặt `GEMINI_API_KEY` kiểu Sensitive, và `NEXT_PUBLIC_SITE_URL` là origin HTTPS, không có `/` cuối.
4. Trong Supabase, đặt Site URL và hai redirect URL theo tên miền production.

</details>

<details>
<summary>Bật nhắc lịch (không bắt buộc)</summary>

1. Chạy migration `202612280001_reminders.sql`.
2. Chạy `npm run reminders:keys -- https://ten-mien-cua-ban`. Lệnh in ra ba biến môi trường và một câu SQL, không lưu lại ở đâu.
3. Dán ba biến vào Vercel (môi trường Production, kiểu Sensitive) rồi deploy lại.
4. Chạy câu SQL trong SQL Editor của Supabase. Câu này cất địa chỉ và mã bí mật vào Vault.
5. Mở app, vào **Menu → Bật nhắc lịch** trên từng máy muốn nhận. iPhone và iPad phải thêm app vào Màn hình chính trước.

Đổi khóa VAPID thì mọi máy phải bật lại nhắc lịch.

</details>

## Giao diện lập trình và lệnh

Ứng dụng không có REST API công khai. Các điểm vào chính là đường dẫn, Server Action và lệnh npm.

| Điểm vào | Mục đích | Tham số chính |
|---|---|---|
| `GET /dashboard`, `/subjects`, `/tasks`, `/calendar` | Bốn màn hình sau đăng nhập | |
| [`GET /calendar.ics`](src/app/calendar.ics/route.ts) | Tải buổi học và deadline chưa xong | cookie phiên |
| [`GET /auth/callback`](src/app/auth/callback/route.ts) | Xác nhận email, đặt lại mật khẩu | `code`, `next` |
| [`mutateStudentData`](<src/app/(student)/actions.ts>) | Thêm, sửa, xóa môn, bài tập, buổi học | `entity`, `intent`, `id`, `repeat_until`, `scope` |
| [`logFocusSession`](<src/app/(student)/actions.ts>) | Ghi một phiên học 25 hoặc 50 phút | `id`, `subject_id`, `started_at`, `minutes` |
| [`sendAssistantMessage`](<src/app/(student)/assistant-actions.ts>) | Hỏi lịch hoặc thêm lịch bằng câu chữ | `requestId`, `messages` |
| [`readTimetableImage`, `saveTimetable`](<src/app/(student)/assistant-actions.ts>) | Đọc ảnh thời khóa biểu, lưu sau khi người dùng duyệt | `mimeType`, `data`; `from`, `to`, `rows` |
| [`reminderStatus`, `saveReminderDevice`, `removeReminderDevice`](<src/app/(student)/reminder-actions.ts>) | Xem, bật, tắt nhắc lịch cho trình duyệt đang dùng | `endpoint`, `keys` |
| [`POST /api/reminders`](src/app/api/reminders/route.ts) | Gửi nhắc lịch, chỉ database gọi | `Authorization: Bearer REMINDER_SECRET`, `reminders` |
| `npm run reminders:keys` | Tạo bộ khóa nhắc lịch mới | origin của trang |
| `npm run dev`, `npm run build`, `npm start` | Chạy bản phát triển, build, chạy bản build | |

<details>
<summary>Ví dụ: thêm lịch lặp bằng trợ lý</summary>

Người dùng nhập:

```text
Thêm lịch học Tiếng Anh thứ 4, 6 hàng tuần từ 6h45 đến 8h15
```

Gemini trả JSON theo schema, rút gọn các trường trống:

```json
{
  "type": "class_series",
  "subject_id": null,
  "subject_name": "Tiếng Anh",
  "weekdays": [3, 5],
  "start_time": "06:45",
  "end_time": "08:15",
  "first_date": "2026-11-16",
  "until_date": ""
}
```

Server tạo môn nếu chưa có, trải lịch ra 15 tuần khi không có ngày kết thúc, và ghi tất cả buổi trong một lệnh. Thiếu ngày hoặc giờ thì trợ lý hỏi lại, không tự đoán.

</details>

<details>
<summary>Dữ liệu gửi tới Gemini</summary>

- **Chat:** tối đa 8 tin nhắn gần nhất, mỗi tin 2.000 ký tự; id, tên và mã môn; tối đa 40 mục lịch gồm bài quá hạn và 14 ngày tới.
- **Nhập thời khóa biểu:** ảnh đã thu nhỏ trong trình duyệt và danh sách môn. Ứng dụng không lưu ảnh.
- **Không gửi:** mô tả bài tập, id của bài tập và buổi học, email, token.

Hội thoại chỉ nằm trong bộ nhớ của tab.

</details>

## Kiểm tra, giới hạn và giấy phép

```powershell
npm test
npm run lint
npm run typecheck
npm run build
```

CI chạy bốn lệnh này cho mỗi pull request và mỗi lần push lên `main`.

<details>
<summary>Kiểm tra RLS và giao diện</summary>

- `npm run test:rls`: đăng nhập hai tài khoản thử và kiểm tra quyền sở hữu qua API thật. Thiếu cấu hình thì lệnh báo lỗi, không báo đạt.
- [`supabase/tests/student_os_rls.sql`](supabase/tests/student_os_rls.sql): chạy trong SQL Editor, tự rollback dữ liệu thử.
- [`supabase/tests/reminders.sql`](supabase/tests/reminders.sql): kiểm tra giờ nhắc, gửi lại và quyền truy cập. Chỉ chạy trên database thử.
- `npm run test:ui:serve`: mở component thật với dữ liệu giả tại http://127.0.0.1:3101, không cần Supabase. Các kiểm tra Playwright nằm trong `tests/ui/checks.playwright`.

</details>

Giới hạn đã biết:

- Gemini có thể hiểu sai ngày giờ. Hãy xem lại bản ghi vừa tạo.
- Phiên học đang chạy được giữ trong trình duyệt, qua mọi trang và khi tải lại, nhưng không chuyển sang máy khác. Phiên bắt đầu quá 24 giờ thì không lưu được.
- Ô thêm nhanh đọc ngày giờ bằng quy tắc có sẵn, không qua AI, nên chỉ hiểu các cách ghi thông dụng như “thứ 4 23h” hay “30/12 8h–10h”. Cách ghi mơ hồ (“3 ngày nữa”, “tối mai” mà không có giờ) thì app hỏi lại chứ không đoán, và có nút chuyển nguyên câu cho trợ lý.
- Nhắc lịch: buổi học trước 15 phút; bài tập lúc 19:00 tối trước ngày hết hạn và 1 giờ trước hạn. Giờ nhắc chưa chỉnh được. Lần nào trễ quá 10 phút thì bỏ qua. Trên máy tính, trình duyệt phải đang chạy; trên iPhone, app phải nằm trên Màn hình chính. Supabase gói miễn phí tạm dừng project ít hoạt động suốt 7 ngày (có email báo trước khoảng một tuần); khi project dừng, nhắc lịch cũng dừng.
- `/calendar.ics` là file tải một lần, chưa phải lịch đăng ký tự cập nhật.
- Chưa có Content-Security-Policy; [`next.config.ts`](next.config.ts) mới có các header bảo mật cơ bản.

Chưa làm: ghi chú, nhắc lịch qua email hoặc Zalo, quản lý nhóm.

Giấy phép: [MIT](LICENSE).
