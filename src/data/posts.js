// ── مدونة Vutlo — مقالات حقيقية (ar/en + fallback en) ──
export const POSTS = [
  {
    slug: "tiktok-no-watermark", icon: "•", date: "2026-09-20",
    ar: {
      title: "فيديوهات TikTok: ما الجودة التي يمكن تحميلها فعلاً؟",
      excerpt: "لماذا تظهر العلامة المائية، وما الذي يوفّره المصدر فعلاً لتحميل مقاطعك.",
      body: [
        "تضيف TikTok علامة مائية متحركة (اسم المستخدم + الشعار) لحماية صنّاع المحتوى، لكنها تفسد إعادة الاستخدام المشروع لمقاطعك الخاصة.",
        "الصق رابط الفيديو في Vutlo وسيكتشف المنصة خلال أجزاء من الثانية، ثم يجلب الجودة والصيغة التي يوفرها المصدر. لا نزيل العلامات المائية ولا نتجاوز قيود المنصة.",
        "تذكير قانوني: حمّل فقط مقاطعك الخاصة أو المحتوى المرخّص لك، واحترم حقوق صنّاع المحتوى دائماً.",
      ],
    },
    en: {
      title: "TikTok Videos: What Quality Can You Actually Download?",
      excerpt: "Why the watermark exists, and what the source really provides for your own clips.",
      body: [
        "TikTok adds a moving watermark (username + logo) to protect creators, but it ruins legitimate reuse of your own clips.",
        "Paste the link into Vutlo: it detects the platform in milliseconds, then fetches the quality and format the source provides. We do not remove watermarks or bypass platform restrictions.",
        "Legal reminder: only download your own clips or licensed content, and always respect creators' rights.",
      ],
    },
  },
  {
    slug: "youtube-8k-guide", icon: "•", date: "2026-09-18",
    ar: {
      title: "تحميل فيديوهات YouTube حتى 8K: كل ما تحتاج معرفته",
      excerpt: "الفرق بين 720p و4K و8K، وكيف تختار الجودة المناسبة لجهازك ومساحتك.",
      body: [
        "يرفع صنّاع المحتوى نسخاً بجودات متعددة؛ فيديو 8K قد يتجاوز 500MB للدقائق بينما 720p يكفي للهاتف ويوفّر 80% من الحجم.",
        "اختر الجودة يدوياً من القائمة المتاحة (قد تصل إلى 4320p إن وفّرها المصدر)؛ لا يوجد مساعد AI في الإصدار الحالي.",
        "نصيحة: للأرشفة اختر MKV، وللمشاركة السريعة MP4 بجودة 1080p — أفضل توازن حجم/جودة.",
      ],
    },
    en: {
      title: "Downloading YouTube Videos up to 8K: Everything to Know",
      excerpt: "720p vs 4K vs 8K, and how to pick the right quality for your device and storage.",
      body: [
        "Creators upload multiple renditions; an 8K video can exceed 500MB for minutes while 720p is enough for phones and saves 80% of size.",
        "Choose the quality manually from the available list (up to 4320p when the source provides it); there is no AI assistant in the current version.",
        "Tip: MKV for archiving, 1080p MP4 for quick sharing — the best size/quality balance.",
      ],
    },
  },
  {
    slug: "mp3-320kbps", icon: "•", date: "2026-09-15",
    ar: {
      title: "استخراج الصوت MP3 بجودة 320kbps من أي فيديو",
      excerpt: "حوّل المحاضرات والبودكاست والأغاني إلى صوت نقي بخطوة واحدة.",
      body: [
        "اختر صيغة MP3 وسيستخرج السيرفر المسار الصوتي عبر FFmpeg بأعلى جودة 320kbps مع الحفاظ على البيانات الوصفية.",
        "مثالي للمحاضرات الطويلة: ملف ساعة كاملة بحجم ~140MB فقط بدل غيغابايتات الفيديو.",
        "يعمل مع YouTube وSoundCloud وأي رابط آخر يدعمه محرك yt-dlp بنفس الزر.",
      ],
    },
    en: {
      title: "Extract 320kbps MP3 Audio From Any Video",
      excerpt: "Turn lectures, podcasts and songs into crisp audio in one step.",
      body: [
        "Pick MP3 and the server extracts the audio track via FFmpeg at top 320kbps quality, preserving metadata.",
        "Perfect for long lectures: a full hour is only ~140MB instead of gigabytes of video.",
        "Works with YouTube, SoundCloud and any other URL supported by the yt-dlp engine with the same button.",
      ],
    },
  },
  {
    slug: "playlist-downloader", icon: "•", date: "2026-09-12",
    ar: {
      title: "تحميل قوائم التشغيل بضغطة واحدة",
      excerpt: "أرشف كورساً كاملاً دون تكرار اللصق لكل فيديو.",
      body: [
        "الصق رابط القائمة في تبويب Playlist وستُعرض الفيديوهات مع تحديد جماعي وخيار إلغاء عناصر.",
        "يُحمّل النظام الفيديوهات بالتتابع مع تقدّم حي لكل عنصر، ويمكنك ترك المتصفح يعمل في الخلفية.",
        "للقوائم الضخمة (100+ فيديو) استخدم جودة 720p لتسريع الأرشفة وتوفير المساحة.",
      ],
    },
    en: {
      title: "Download Full Playlists in One Click",
      excerpt: "Archive an entire course without pasting every link.",
      body: [
        "Paste the playlist URL in the Playlist tab: videos appear with bulk select and per-item skip.",
        "The system downloads sequentially with live per-item progress — leave the tab running in the background.",
        "For huge lists (100+ videos) use 720p to archive faster and save space.",
      ],
    },
  },
  {
    slug: "is-downloading-legal", icon: "•", date: "2026-09-10",
    ar: {
      title: "هل تحميل الفيديوهات قانوني؟ شرح DMCA ببساطة",
      excerpt: "متى يكون التحميل مسموحاً ومتى يعرضك للمساءلة — القواعد الذهبية.",
      body: [
        "القاعدة الذهبية: حمّل ما تملكه (مقاطعك، مشترياتك) أو ما رُخّص علناً (Creative Commons، الملكية العامة).",
        "نظام DMCA يتيح لأصحاب الحقوق طلب إزالة المحتوى؛ موقعنا أداة تقنية نحتفظ بملفات مؤقتة ومرفوعات لمدد محددة (انظر سياسة الخصوصية)، والمستخدم مسؤول عن استخدامه.",
        "للاستخدام العادل (تعليم، نقد، بحث) قواعد تختلف بين الدول — استشر مختصاً عند الشك.",
      ],
    },
    en: {
      title: "Is Downloading Videos Legal? DMCA Explained Simply",
      excerpt: "When downloading is fine and when it isn't — the golden rules.",
      body: [
        "Golden rule: download what you own (your clips, purchases) or what's publicly licensed (Creative Commons, public domain).",
        "DMCA lets rights holders request takedowns; our site is a utility that keeps temporary files and uploads for limited periods (see the privacy policy) — users are responsible for their use.",
        "Fair use (education, critique, research) varies by country — consult a professional when in doubt.",
      ],
    },
  },
  {
    slug: "compress-video", icon: "•", date: "2026-09-08",
    ar: {
      title: "ضغط الفيديو بدون فقدان ملحوظ: ما هو CRF؟",
      excerpt: "قلّص حجم ملفاتك 50-70% بإعداد واحد عبر أداة الضغط المدمجة.",
      body: [
        "CRF مقياس جودة من 18 (ممتاز) إلى 40 (صغير جداً)؛ القيمة 28 توازن مثالياً لمعظم المقاطع.",
        "بعد اكتمال تحميلك استخدم POST /api/compress مع قيمة CRF وستحصل على نسبة التوفير فوراً.",
        "ترميز H.264 يعطي أفضل توافق مع الهواتف، بينما H.265 أصغر حجماً لكن أبطأ.",
      ],
    },
    en: {
      title: "Compress Video Without Visible Loss: What Is CRF?",
      excerpt: "Shrink files 50-70% with one setting via the built-in compressor.",
      body: [
        "CRF is a quality scale from 18 (superb) to 40 (tiny); 28 is the sweet spot for most clips.",
        "After your download finishes, call POST /api/compress with a CRF value and get the savings ratio instantly.",
        "H.264 gives the best phone compatibility, while H.265 is smaller but slower.",
      ],
    },
  },
  {
    slug: "gif-from-video", icon: "•", date: "2026-09-05",
    ar: {
      title: "تحويل أي مقطع إلى GIF متحرك عالي الجودة",
      excerpt: "لوحة ألوان مزدوجة و12 إطاراً بالثانية — GIFs نظيفة للمشاركة.",
      body: [
        "اختر نقطة البداية والمدة (3 ثوانٍ مثالية) وسيولّد FFmpeg لوحة الألوان أولاً ثم الصورة المتحركة.",
        "عرض 480px كافٍ لمعظم المنصات ويُبقي الملف خفيفاً للمشاركة السريعة.",
        "تجنب المقاطع الطويلة: كل ثانية إضافية تضيف مئات الكيلوبايتات.",
      ],
    },
    en: {
      title: "Turn Any Clip Into a High-Quality Animated GIF",
      excerpt: "Dual-pass palette at 12fps — clean GIFs ready to share.",
      body: [
        "Pick a start point and duration (3 seconds is ideal): FFmpeg generates the color palette first, then the animation.",
        "480px width fits most platforms and keeps files light for fast sharing.",
        "Avoid long clips: every extra second adds hundreds of kilobytes.",
      ],
    },
  },
  {
    slug: "schedule-downloads", icon: "•", date: "2026-09-02",
    ar: {
      title: "جدولة التحميلات: حمّل ليلاً ووفّر باقتك",
      excerpt: "اضبط الوقت وسيبدأ السيرفر تلقائياً — مع إلغاء في أي لحظة.",
      body: [
        "مثالي لباقات الليل غير المحدودة: جدولة قوائم التشغيل الكبيرة للساعات الرخيصة.",
        "من صفحة Download أدخل الرابط ووقت التنفيذ وستظهر المهمة في القائمة مع حالتها.",
        "يمكن إلغاء أي مهمة قبل موعدها بضغطة واحدة من نفس البطاقة.",
      ],
    },
    en: {
      title: "Schedule Downloads: Fetch at Night, Save Your Data",
      excerpt: "Set the time and the server starts automatically — cancel anytime.",
      body: [
        "Perfect for unlimited night plans: schedule big playlists for cheap hours.",
        "From the Download page enter the URL and run time; the task appears with its status.",
        "Any task can be cancelled in one click from the same card.",
      ],
    },
  },
];
