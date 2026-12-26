# نشر Vutlo — ضيوف فقط + أدمن منفصل

## التوقيع المختار

**VPS واحد** ← nginx + TLS ← التطبيق على `127.0.0.1:4001`.

| القرار | السبب |
|---|---|
| VPS واحد | SQLite + طابور في الذاكرة ⇒ نسخ واحدة فقط. نسختان تكسران SQLite وتضاعفان المهام. |
| تطبيق على `127.0.0.1` | أي وصول مباشر للمنفذ 4001 يتخطّى TLS وحدود الطلبات وضبط nginx. لا تفتحه. |
| nginx وكيل عكسي | يمرّر `/api` و`/files` وخدم الواجهة المبنية من `dist`. |
| systemd | إعادة تشغيل تلقائية + سجل مركزي + حدود ذاكرة. |
| الجمهور ضيوف | لا تسجيل، لا كلمات مرور، لا JWT عام. الأدمن وحده يدخل بلوحة `/admin`. |

> المسارات المعتمدة الآن: `/opt/vutlo`، المستخدم `vutlo`، الخدمة `vutlo`.
> لا توجد ملفات `prisma/migrations` في المشروع — تجهيز الجداول يتم بـ`prisma db push`.

### نشر Render عبر Blueprint

`render.yaml` يضبط `NODE_ENV=production`، لذلك **يوقف السيرفر إقلاعه عمداً** إن نقص أي سر.
املأ يدوياً في لوحة Render (القيم `sync: false`، لا تُكتب في المستودع ولا في السجلات):

- `JWT_SECRET` — 32+ حرفاً عشوائياً.
- `ADMIN_JWT_SECRET` — سر **مستقل** لتوكن الأدمن بجمهور `vutlo-admin`.
- `ADMIN_PASS_HASH` — هاش scrypt لكلمة مرور الأدمن.
- `ADMIN_EMAIL` — بريد دخول اللوحة؛ بدونه يعمل الموقع وتبقى `/admin` مقفلة.
- `DATABASE_URL` — **اختياري**. يحفظ التقييمات والجدولات فقط. بدونه، أو إن تعطلت القاعدة، يعمل الموقع والتنزيل كاملين من الذاكرة. إن انتهت قاعدتك فاحذف المتغير ليُقلع الخادم أسرع.

بدون `ADMIN_JWT_SECRET` أو `ADMIN_PASS_HASH` سترى خطأ إقلاع واضحاً في سجل Render؛ هذا سلوك مقصود (fail-closed)، وليس مشكلة تحتاج تعطيل التحقق.

---

## 1) الطريقة الموصى بها: سكربت التثبيت

```bash
sudo bash deploy/setup-vutlo.sh <مسار-المشروع-أو-رابط-GitHub> [النطاق.com]
# مثال:
sudo bash deploy/setup-vutlo.sh https://github.com/you/vutlo.git vutlo.example.com
```

السكربت يثبّت Node 22 وffmpeg وaria2 وyt-dlp وnginx، ينشئ المستخدم `vutlo`،
ينسخ الكود إلى `/opt/vutlo`، يولّد `.env` بأسرار عشوائية (منها `ADMIN_JWT_SECRET`
مستقل عن `JWT_SECRET`) وهاش scrypt لكلمة الأدمن، يبني الواجهة، يجهّز SQLite عبر
`prisma generate` + `prisma db push`، ويثبّت `vutlo.service` ووكيل nginx، ثم certbot إن وُجد نطاق.

> يبدأ السكربت بصلاحيات root ويتطلب Debian/Ubuntu. إن نُقل بصيغة CRLF من ويندوز
> فهو يصلح نفسه تلقائياً ويعيد التشغيل.

> لا تستخدم `prisma migrate deploy` هنا: لا توجد هجرات في المستودع.

---

## 2) المتطلبات (إن أردت التثبيت اليدوي)

```bash
# Ubuntu 22.04 / 24.04
sudo apt update
sudo apt install -y nginx curl git ffmpeg aria2
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo curl -fsSL -o /usr/local/bin/yt-dlp \
  https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp
sudo chmod +x /usr/local/bin/yt-dlp

node -v   # v22.12+ (package.json: >=22.12.0)
ffmpeg -version
yt-dlp --version
```

---

## 3) تجهيز التطبيق يدوياً

```bash
sudo adduser --system --group --home /opt/vutlo vutlo
sudo -u vutlo git clone <repo> /opt/vutlo
cd /opt/vutlo

sudo -u vutlo npm ci
sudo -u vutlo npx prisma generate
sudo -u vutlo npx prisma db push --skip-generate   # لا توجد migrations
sudo -u vutlo npm run build
sudo mkdir -p /opt/vutlo/downloads /opt/vutlo/data
sudo chown -R vutlo:vutlo /opt/vutlo
```

نسخة الأسرار: `cp deploy/.env.production.example /opt/vutlo/.env` ثم `chmod 600`.
القيم الإلزامية: `ADMIN_JWT_SECRET` (32+ عشوائي，**مستقل** عن `JWT_SECRET`)،
`ADMIN_PASS_HASH` (scrypt)، `ADMIN_EMAIL`، و`DATABASE_URL=file:/opt/vutlo/prisma/dev.db`.
`JWT_SECRET` مطلوب أيضاً كسر احتياطي، لكن **لا يُصدر به أي توكن للجمهور**.

توليد سرين مختلفين وهاش الأدمن:

```bash
node -e "const c=require('crypto');console.log(c.randomBytes(32).toString('hex'))"  # JWT_SECRET
node -e "const c=require('crypto');console.log(c.randomBytes(32).toString('hex'))"  # ADMIN_JWT_SECRET (قيمة أخرى!)
node -e "const c=require('crypto'),s=c.randomBytes(16),k=c.scryptSync('YOUR_PASSWORD',s,64,{N:16384,r:8,p:1,maxmem:67108864});console.log(['scrypt',16384,8,1,s.toString('base64url'),k.toString('base64url')].join('$'))"
```

الإعدادات الموصى بها للـ`.env`:

```dotenv
NODE_ENV=production
PORT=4001
HOST=127.0.0.1
TRUST_PROXY=1           # وكيل واحد: nginx ⇒ العنصر الأيمن من X-Forwarded-For
FILE_TTL_HOURS=6
UPLOAD_TTL_HOURS=168    # 7 أيام للملفات المرفوعة
UPLOAD_MAX_MB_GUEST=50  # سقف واحد للضيوف؛ لا يوجد سقف "مستخدم" أعلى
LOGIN_IP_MAX_ATTEMPTS=25
DATABASE_URL=file:/opt/vutlo/prisma/dev.db
```

> `TRUST_PROXY=1` آمن مع تصحيح `req.ip` في التطبيق: يقرأ العنصر **الأيمن**
> من `X-Forwarded-For` فقط، فما يرسله المتصفح يُهمل.

---

## 4) الجدار الناري

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ss -tlnp | grep 4001     # يجب أن يظهر 127.0.0.1:4001 فقط
```

---

## 5) systemd

السكربت يولّد الوحدة تلقائياً. للتثبيت اليدوي من الملف الموجود:

```bash
sudo cp deploy/vutlo.service /etc/systemd/system/vutlo.service
sudo systemctl daemon-reload
sudo systemctl enable --now vutlo
sudo systemctl status vutlo
```

الوحدة تقيد الذاكرة بـ1GB وتسمح بالكتابة في `downloads` و`data` و`prisma` فقط.

---

## 6) nginx + TLS

السكربت ينشئ وكيلاً مكافئاً تلقائياً. للنسخة اليدوية:

```bash
sudo cp deploy/vutlo-nginx.conf /etc/nginx/sites-available/vutlo
sudo sed -i 's/DOMAIN_HOST/YOUR_DOMAIN/g' /etc/nginx/sites-available/vutlo
sudo ln -s /etc/nginx/sites-available/vutlo /etc/nginx/sites-enabled/vutlo
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d YOUR_DOMAIN -d www.YOUR_DOMAIN
```

---

## 7) تحقّق بعد النشر

```bash
curl -s localhost:4001/api/health | head -c 300     # من الخادم نفسه: يجب db:"sqlite"
curl -s https://YOUR_DOMAIN/api/health             # من الخارج
curl -s https://YOUR_DOMAIN/api/docs | head -c 300  # فهرس المسارات الحي
curl -s -o /dev/null -w '%{http_code}\n' https://YOUR_DOMAIN/api/history   # 404 (أُزيل)
curl -s -o /dev/null -w '%{http_code}\n' https://YOUR_DOMAIN/api/auth/me     # 404 (أُزيل)
```

ثم يدوياً من المتصفح:

- [ ] تحميل فيديو حقيقي + تحويل MP3 + جلب الملف من `/files`
- [ ] تبويب ثانٍ: لا يرى مهمة التبويب الأول، وإلغاؤها يردّ 403
- [ ] `/my-data`: تصدير JSON، حذف `vv-history`، سحب التقييم، وإعادة شريط الموافقة
- [ ] لوحة الأدمن `/admin/login` ثم `/admin`: الإحصائيات والمهام بلا أخطاء
- [ ] لا تظهر صفحات `/login` أو `/register` (كلاهما 404)
- [ ] `journalctl -u vutlo -n 50` ⇒ لا أخطاء، ولا تحذير `ADMIN_JWT_SECRET مفقود`

---

## الصيانة

```bash
cd /opt/vutlo
sudo -u vutlo git pull
sudo -u vutlo npm ci
sudo -u vutlo npx prisma generate
sudo -u vutlo npx prisma db push --skip-generate
sudo -u vutlo npm run build
sudo systemctl restart vutlo
```

نسخ احتياطي (قاعدة البيانات + الإعدادات):

```bash
sudo -u vutlo sqlite3 /opt/vutlo/prisma/dev.db ".backup '/tmp/backup.db'"
sudo tar czf /tmp/vutlo-$(date +%F).tgz /opt/vutlo/prisma /opt/vutlo/.env
```

---

## ملاحظات قبل الإطلاق العام

- `/files/:name` و`/u/:id` عامان بلا مصادقة (رابط التنزيل يُفتح بالنقر). الاستبقاء
  (`FILE_TTL_HOURS`، `UPLOAD_TTL_HOURS`) يقلّل النافذة فقط؛ اعتبرهما روابط مؤقتة.
- معرّف الضيف `vv-guest` في `sessionStorage` يُرسل كـ`X-Guest-Id`؛ لا بريد ولا كلمة مرور.
  لا CAPTCHA بعد — حدود الطلبات لكل IP هي الحاجز الوحيد ضد الإغراق.
- المهام في الذاكرة: تُفقد عند إعادة التشغيل. لا توسّع أفقياً قبل Redis/BullMQ.
- النصوص القانونية لا تعرض هوية أو بريداً مُخترَعاً؛ يضيف المالك بيانات المشغّل
  الحقيقية إلى المستند الرسمي ويراجع الصياغة مع مختص قبل النشر — راجع `LEGAL.md`.
- لم يُثبَّت PWA (لا service worker)، ولا رفع إلى R2/S3، ولا SSE للتقدّم.
- راقب `/api/health`: إذا ظهر `db:"memory"` فالبيانات مؤقتة — لا تطلق في هذا الوضع.
- راجع `SECURITY.md` للحدود الكاملة وسياسة الإبلاغ.

## عند الحاجة لاحقاً

| الحاجة | الخطوة |
|---|---|
| روابط تنزيل موقّعة | R2/S3 + `/files` يحوّل من static إلى توقيع |
| عدة نسخ | Redis + BullMQ، والانتقال من SQLite |
| ضغط تحت حجم كبير | CDN للواجهة فقط (لا للـAPI) |
