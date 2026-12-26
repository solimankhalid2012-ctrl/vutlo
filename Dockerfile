# ─────────────────────────────────────────────
# Dockerfile — صورة النشر على Render (وأي مضيف حاويات)
# محتوى الصورة: ملفات الواجهة المبنية + السيرفر + أدوات التشغيل
#   • yt-dlp          (محرك التحميل الأساسي)
#   • ffmpeg/aria2    (دمج المقاطع + التحميل المتوازي)
#   • python3         (محرك فحص المختبر — يحسّن الفحص عبر scanner.py)
# مرحلتان: بناء الواجهة، ثم نسخ الاعتماديات الإنتاجية فقط (صورة أخف).
# ─────────────────────────────────────────────

# ── المرحلة 1: بناء الواجهة (Vite) ──
FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Prisma CLI هو devDependency: يُولَّد العميل هنا ويُنسخ إلى صورة التشغيل،
# وإلا فشل @prisma/client في الإنتاج وعمل السيرفر في وضع الذاكرة رغم وجود قاعدة.
RUN DATABASE_URL='postgresql://build:build@localhost:5432/build' npx prisma generate --schema prisma/schema.postgres.prisma
RUN npm run build

# ── المرحلة 2: التشغيل ──
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

# أدوات التحميل + فحص المختبر + HTTPS
# yt-dlp يُركَّب عبر pip (مستقل عن المعمارية: يعمل على amd64 وarm64
# على خلاف الملف المبنّي المنزّل من GitHub الذي يفشل بنِمط ENOEXEC).
# [default] يضيف yt-dlp-ejs: سكربتات فك تحدي يوتيوب التي يشغّلها Node؛
# بدونها يفشل استخراج كثير من فيديوهات يوتيوب رغم وجود محرّك JS.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
       ffmpeg aria2 python3 python3-pip ca-certificates curl \
  && pip3 install --break-system-packages --no-cache-dir -U "yt-dlp[default]" \
  && rm -rf /var/lib/apt/lists/*

# الاعتماديات الإنتاجية فقط
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
# أداة Prisma تُنسخ أيضاً لتطبيق المخطط على PostgreSQL عند بدء الحاوية
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma/engines ./node_modules/@prisma/engines
COPY --from=builder /app/node_modules/.bin/prisma ./node_modules/.bin/prisma

# التطبيق (خدمة الملفات + الواجهة المبنية)
COPY --from=builder /app/dist ./dist
COPY server ./server
COPY shared ./shared
COPY public ./public
COPY prisma ./prisma

EXPOSE 4001

# فحص حي لـ Render: 200 من /api/health يعني أن الحاوية بخير
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4001)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# القاعدة اختيارية: إن ضُبط DATABASE_URL نجهّز الجداول أولاً، وأي فشل أو تأخر
# فيها لا يمنع إقلاع الخادم — التنزيل لا يحتاجها (server/services/db.js).
CMD ["sh", "-c", "if [ -n \"$DATABASE_URL\" ]; then timeout 40 npx prisma db push --skip-generate --schema prisma/schema.postgres.prisma || echo '[db] prisma db push failed - starting without database'; fi; exec node server/server.js"]