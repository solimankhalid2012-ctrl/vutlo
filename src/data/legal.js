/**
 * المحتوى القانوني — مصدر واحد لصفحات الخصوصية/الشروط/الكوكيز/DMCA.
 *
 * التطبيق يعمل بالضيوف فقط: لا حساب، لا بريد، لا كلمة مرور، ولا سجل مركزي.
 * تنبيه: هذه نصوص تشغيلية مطابقة للكود، وليست استشارة قانونية. لا تحتوي
 * على هوية قانونية مُخترَعة؛ يجب أن يراجعها مختص ويضيف بيانات المشغّل
 * الحقيقية في المستندات القانونية الرسمية قبل النشر (انظر LEGAL.md).
 */
export const OPERATOR = {
  name: "Vutlo",
  // لا يُعرض عنوان مُخترَع ولا عنصر نائب في الواجهة. يُضاف في المستند
  // الرسمي فقط بعد معرفة هوية المشغّل الحقيقية.
  address: "",
  email: "نموذج التواصل في الموقع (/contact)",
  privacy: "نموذج التواصل في الموقع (/contact)",
  dmca: "نموذج التواصل في الموقع (/contact)",
  dpo: "إن وُجد مطلوباً: نموذج التواصل في الموقع (/contact)",
  updated: "2026-11-27",
};

const ar = {
  privacy: {
    title: "سياسة الخصوصية",
    intro: `توضّح هذه السياسة البيانات التي يعالجها مشغّل Vutlo عند استخدام الموقع أو واجهته البرمجية. المشغّل: ${OPERATOR.name}. للخصوصية: ${OPERATOR.privacy}. آخر تحديث: ${OPERATOR.updated}.`,
    sections: [
      {
        h: "1. لا توجد حسابات",
        p: "الخدمة مفتوحة للضيوف: لا نموذج تسجيل، لا بريد إلكتروني، لا كلمة مرور، ولا تحقق من العمر. لا ننشئ ملفاً شخصياً لك، ولا نربط نشاطك بهوية دائمة.",
      },
      {
        h: "2. البيانات التي نعالجها",
        items: [
          "معرّف التبويب: قيمة عشوائية (vv-guest) تُخزَّن في sessionStorage وتُمسح بإغلاق التبويب. الغرض الوحيد منع زائر من رؤية أو إلغاء مهمة بدأها زائر آخر.",
          "مهام التحميل والجدولة: الرابط والخيارات ووقت الإنشاء تُحفظ في قاعدة بيانات الخدمة لمدة محدودة (أقصاها 30 يوماً للجدولات)، وترتبط بمعرّف التبويب لا بحساب. تُحذف تلقائياً بعد انتهاء مدد الاستبقاء.",
          "التقييم: معرّف عشوائي للمتصفح (vv-rater) وعدد النجوم. لا نربطه بالبريد أو الاسم، ويمكن سحبه من صفحة «بياناتي».",
          "رسائل التواصل: الاسم والبريد والنص الذي ترسله، تُحفظ في ذاكرة الخادم فقط (لا قاعدة بيانات) وتختفي عند إعادة التشغيل.",
          "الملفات المرفوعة: البايتات نفسها وبيانات وصفية (الاسم الأصلي، الحجم، النوع، معرّف التبويب، وقت الرفع، نتيجة الفحص). تُحفظ في downloads/uploads لمدة محددة.",
          "سجل التحميلات: محلي في متصفحك (vv-history) فقط؛ لا نحتفظ بنسخة مركزية من روابطك.",
          "بيانات تقنية: عنوان IP يُستخدم كمفتاح لحدود الطلبات في الذاكرة فقط، ولا يُكتب في قاعدة البيانات. تقارير أخطاء المتصفح (رسالة، stack، الرابط الكامل، User-Agent، وقت الحدث) تُرسل إلى خادمنا فقط إذا اخترت «قبول الكل» في شريط الموافقة.",
        ],
      },
      {
        h: "3. الغرض والأساس القانوني",
        rows: [
          ["تنفيذ التحميل والجدولة للضيف", "مصلحة مشروعة — المادة 6(1)(f) من GDPR"],
          ["منع الإساءة وحدود الطلبات", "مصلحة مشروعة — 6(1)(f)"],
          ["الخطوط والتقارير الاختيارية", "موافقة — 6(1)(a)"],
          ["الاستجابة لطلبات حقوق النشر والسلطات", "التزام قانوني — 6(1)(c)"],
        ],
      },
      {
        h: "4. التخزين المحلي وملفات تعريف الارتباط",
        p: "لا نضع إعلانات ولا أدوات تحليل. التخزين التالي ضروري لتشغيل الخدمة؛ أما الخطوط وتقارير الأخطاء فاختيارية ولا تُفعَّل إلا بموافقتك.",
        rows: [
          ["vv-guest", "معرّف التبويب لملكية المهام — ضروري", "SessionStorage"],
          ["vv-lang", "اللغة — ضروري للواجهة", "LocalStorage + كوكيز اختياري"],
          ["vv-theme", "الوضع الليلي/النهاري — تفضيل", "LocalStorage"],
          ["vv-rater / vv-rating", "منع التصويت المكرر", "LocalStorage"],
          ["vv-history", "سجل محلي (100 عنصر) — لا يُرسل للخادم", "LocalStorage"],
          ["vv-consent", "تذكّر اختيارك في شريط الموافقة", "LocalStorage"],
        ],
      },
      {
        h: "5. من يستلم بياناتك",
        items: [
          "مضيفو الخدمة: Vercel للواجهة وRender للخادم (وفق إعداد النشر)، وأي مزوّد تستبدله بهما.",
          "Google Fonts: تُحمَّل الخطوط فقط بعد الموافقة؛ قد يصل إلى Google عنوان IP الخاص بك.",
          "خدمة QR (api.qrserver.com): عند طلب رمز QR يُرسل رابط الفيديو إلى هذه الخدمة؛ استخدمها فقط إن وافقت على ذلك.",
          "منصات الفيديو نفسها: خادمنا يرسل الرابط المطلوب إلى yt-dlp، فتظهر عناوين الخادم للمصدر.",
          "بوت Telegram / WhatsApp: إن فعّلتهما في الإنتاج، تُرسل المعرّفات المقابلة (chat ID أو رقم الهاتف) إلى Telegram / Meta.",
          "لا نبيع البيانات، ولا نستخدم شبكات إعلانية أو تتبّع طرف ثالث.",
        ],
      },
      {
        h: "6. النقل الدولي",
        p: "قد تُعالج البيانات خارج بلدك لدى مزوّدي الاستضافة والخدمات أعلاه. حيث يلزم ذلك بموجب GDPR، تُستخدم آليات نقل معتمدة مثل البنود التعاقدية القياسية (SCCs). تفاصيل المزوّدين وعقودهم مسؤولية المشغّل قبل الإطلاق.",
      },
      {
        h: "7. مدة الاحتفاظ",
        rows: [
          ["سجل التحميلات", "محلي في متصفحك حتى تمسحه أنت؛ لا نسخة لدينا"],
          ["مهام التحميل المؤقتة", "6 ساعات قابلة للضبط عبر FILE_TTL_HOURS"],
          ["المهام المجدولة المنتهية", "30 يوماً"],
          ["التقييمات", "365 يوماً، أو حتى سحب التقييم"],
          ["الملفات المرفوعة", "7 أيام قابلة للضبط عبر UPLOAD_TTL_HOURS"],
          ["رسائل التواصل", "في ذاكرة الخادم حتى إعادة التشغيل، بسقف 500 رسالة"],
          ["سجلات الخادم", "تُدار حسب إعداد الاستضافة؛ يُنصح بتدوير 30 يوماً"],
        ],
      },
      {
        h: "8. حقوقك",
        p: "لك بموجب GDPR (مع مراعاة القانون المحلي) الحق في الوصول إلى بياناتك، وتصحيحها، وحذفها، وتقييد معالجتها، ونقلها بصيغة مقروءة آلياً، والاعتراض على المعالجات القائمة على المصلحة المشروعة، وسحب الموافقة في أي وقت، وتقديم شكوى إلى سلطة حماية البيانات المختصة.",
        items: [
          "نفّذ معظم ذلك بنفسك من صفحة «بياناتي»: /my-data — تصدير JSON لبيانات المتصفح، حذف السجل المحلي، وسحب التقييم وإعادة شريط الموافقة.",
          "أو اكتب إلى " + OPERATOR.privacy + ". نرد دون تأخير غير مبرر، وخلال شهر كحد أقصى وفق المادة 12(3) من GDPR.",
        ],
      },
      {
        h: "9. الأطفال",
        p: "الخدمة أداة تقنية عامة وليست موجّهة للأطفال، ولا نطلب العمر ولا نتحقق منه. لا نوجّه إعلانات للأطفال ولا نجمع بياناتهم عن قصد. إن اعتقدت أن طفلاً زوّدنا ببيانات، راسل " + OPERATOR.privacy + ".",
      },
      {
        h: "10. الأمان",
        p: "لا توجد كلمات مرور ولا رموز دخول للجمهور: معرّف التبويب عشوائي ومؤقت، وصلاحية المهمة محصورة بصاحب التبويب. نستخدم HSTS وCSP وترويسات منع التضمين وحدوداً للطلبات. توكن لوحة الإدارة منفصل تماماً ويصلح 12 ساعة فقط.",
      },
      {
        h: "11. التغييرات",
        p: "نحدّث هذه السياسة عند تغيّر المعالجات أو مدة الاحتفاظ، ويُسجَّل تاريخ آخر تحديث في أعلى الصفحة.",
      },
    ],
  },

  terms: {
    title: "الشروط والأحكام",
    intro: `تُطبَّق هذه الشروط على استخدام موقع Vutlo وواجهته البرمجية. المشغّل: ${OPERATOR.name}. آخر تحديث: ${OPERATOR.updated}.`,
    sections: [
      { h: "1. قبول الشروط", p: "باستخدامك الخدمة فإنك تقرّ بهذه الشروط وسياسة الخصوصية وسياسة الكوكيز. لا يوجد تسجيل، فالاستخدام نفسه هو القبول." },
      { h: "2. الأهلية", p: "يجب أن تملك الأهلية القانونية لاستخدام الخدمة وفق قانون بلدك. لا نطلب العمر ولا نتحقق منه." },
      {
        h: "3. استخدام مسموح",
        items: [
          "حمّل فقط المحتوى الذي تملكه أو لديك إذن واضح من صاحبه، وراجع شروط المنصة المصدرية.",
          "يُمنع تجاوز حدود الطلبات، أو أتمتة إساءة الاستخدام، أو محاولة الوصول إلى بيانات الآخرين أو تعطيل الخدمة.",
          "لا تُستخدم الخدمة لأي غرض غير قانوني أو لتوزيع مواد محمية دون إذن.",
        ],
      },
      { h: "4. حقوق النشر وDMCA", p: "نحترم حقوق النشر. لإرسال إشعار إزالة، اتبع الإجراء المفصّل في صفحة DMCA أو راسل " + OPERATOR.dmca + "." },
      {
        h: "5. حدود الخدمة",
        items: [
          "الخدمة أداة تقنية تُقدَّم كما هي، دون ضمانات صريحة أو ضمنية.",
          "لا نزيل العلامات المائية ولا نضمن تجاوز قيود المنصات؛ الجودة والصيغة المتاحتان هما ما يوفّره المصدر فقط.",
          "قد تتغير الجودات أو تتوقف منصة مصدرية دون إشعار مسبق.",
        ],
      },
      { h: "6. لا نقاط ولا حسابات", p: "لا توجد نقاط أو مكافآت أو مزايا مرتبطة بحساب؛ الجميع يستخدم الخدمة بالشروط نفسها." },
      { h: "7. الملفات والروابط", p: "ملفات التحميل مؤقتة وتُحذف تلقائياً خلال ساعات. الروابط التي ترفعها بنفسك تنتهي بعد 7 أيام قابلة للضبط. أنت مسؤول عن محتوى ما ترفعه." },
      { h: "8. إنهاء الاستخدام", p: "يمكنك مسح بيانات متصفحك من صفحة «بياناتي» في أي وقت. يجوز للمشغّل تقييد الاستخدام المخالف أو إيقاف الخدمة للصيانة." },
      { h: "9. تغيير الشروط", p: "نحدّث الصفحة عند التغيير، ويسري التحديث من تاريخه. الاستمرار في الاستخدام بعد التحديث يعني قبولك للنسخة الجديدة." },
      { h: "10. القانون المعمول به", p: "لا تُحدَّد هذه النسخة قانوناً أو محكمة بعينها لأن هوية المشغّل القانونية غير مؤكدة. تُراجَع هذه الفقرة مع مختص ويُضاف نصها النهائي قبل النشر العام." },
      { h: "11. التواصل", p: "للاستفسارات: " + OPERATOR.email + " وللخصوصية: " + OPERATOR.privacy + "." },
    ],
  },

  cookies: {
    title: "سياسة الكوكيز والتخزين المحلي",
    intro: "لا نستخدم إعلانات ولا أدوات تحليل طرف ثالث. بعض التخزين ضروري لتعمل الصفحة، وبعضه اختياري ولا يُفعَّل إلا بعد موافقتك.",
    sections: [
      { h: "1. ضروري للعمل", rows: [
        ["vv-guest", "معرّف التبويب — يمسح بإغلاق التبويب", "SessionStorage"],
        ["vv-lang", "تذكّر اللغة واتجاه الصفحة", "LocalStorage"],
        ["vv-consent", "تذكّر قرار الموافقة", "LocalStorage"],
      ] },
      { h: "2. تفضيلات ورابط اختيارية", rows: [
        ["vv-theme", "الوضع الليلي/النهاري", "LocalStorage"],
        ["vv-history", "سجل محلي محدود بـ100 عنصر", "LocalStorage"],
        ["vv-rater / vv-rating", "تقييم واحد لكل متصفح", "LocalStorage"],
        ["Google Fonts", "تحميل الخطوط — قد يصل IP إلى Google", "بعد الموافقة فقط"],
        ["تقارير أخطاء المتصفح", "إرسال الرابط والـUser-Agent إلى خادمنا", "بعد الموافقة فقط"],
        ["كوكيز لغة vv-lang", "نسخة الكوكيز من اللغة", "بعد الموافقة فقط"],
      ] },
      { h: "3. كيف تغيّر رأيك", p: "امسح «vv-consent» من تخزين الموقع في أدوات المطوّر، ثم أعد تحميل الصفحة ليظهر شريط الموافقة من جديد. حذف بيانات الموقع من المتصفح يزيل كل التخزين المحلي." },
      { h: "4. أطراف ثالثة", p: "خدمة QR وروابط المنصات وبوتات Telegram/WhatsApp موضّحة في سياسة الخصوصية. لا توجد شبكة إعلانية أو تتبّع إعلاني." },
    ],
  },

  dmca: {
    title: "إشعار حقوق النشر (DMCA)",
    intro: "إذا كنت صاحب حق أو وكيلاً عنه وترى أن مادة متاحة عبر الخدمة تنتهك حقوقك، أرسل إشعاراً مكتوباً إلى " + OPERATOR.dmca + ".",
    sections: [
      { h: "1. ما يجب أن يحتويه الإشعار", items: [
        "اسمك وتوقيعك الإلكتروني أو المادي، وصفتك (صاحب الحق أو الوكيل).",
        "تعريفاً دقيقاً بالمادة المزعومة والرابط الذي تظهر فيه.",
        "بيانات اتصال كافية: البريد الإلكتروني والهاتف والعنوان.",
        "بياناً بحسن النية بأن الاستخدام غير مرخّص من صاحب الحق أو وكيله أو القانون.",
        "بياناً بأن المعلومات دقيقة، وبتوقيعك تتحمل مسؤولية تزويرها.",
      ] },
      { h: "2. ماذا يحدث بعد الإشعار", p: "نراجع الإشعار ونتحقق منه، ثم نزيل المادة أو نعطّل الرابط عند ثبوت الطلب. نهدف للرد خلال 48 ساعة عمل؛ لا يُعدّ ذلك ضماناً تعاقدياً." },
      { h: "3. إشعار مضاد", p: "إن أزيلت مادة بخطأ، يمكنك إرسال إشعار مضاد يتضمن بياناً تحت طائلة الكذب بأنك صاحب الحق أو مرخّص لك، وبيانات الاتصال والتوقيع. لا يُحدَّد في هذه النسخة أي قانون أو محكمة؛ تُراجَع الفقرة مع مختص قبل النشر." },
      { h: "4. سياسة المخالفين المتكررين", p: "قد نقيّد عناوين IP أو معرّفات التبويب التي تقدّم إشعارات كاذبة أو تنتهك حقوق النشر بشكل متكرر، وفق ما يسمح به القانون المعمول به." },
      { h: "5. تنبيه", p: "هذا الإجراء إداري وليس قراراً قضائياً؛ لك ولبقية الأطراف اللجوء إلى القضاء المختص." },
    ],
  },
};

const en = {
  privacy: {
    title: "Privacy Policy",
    intro: `This policy explains how the operator of Vutlo processes data when you use the site or its API. Operator: ${OPERATOR.name}. Privacy contact: ${OPERATOR.privacy}. Last updated: ${OPERATOR.updated}.`,
    sections: [
      { h: "1. No accounts", p: "The service is open to guests: no signup form, no email address, no password and no age check. We do not create a personal profile for you and do not tie activity to a permanent identity." },
      {
        h: "2. Data we process",
        items: [
          "Tab ID: a random value (vv-guest) stored in sessionStorage and erased when the tab closes. Its only purpose is to stop one visitor from viewing or cancelling another visitor's job.",
          "Download and scheduled jobs: URL, options and timestamps are kept in the service database for a limited period (at most 30 days for schedules), tied to the tab ID, not to an account. They are deleted automatically after the retention windows below.",
          "Rating: a random browser identifier (vv-rater) and star count. It is not linked to email or name and can be withdrawn on the My data page.",
          "Contact messages: name, email and text you send, kept in server memory only (not the database) and lost on restart.",
          "Uploaded files: the bytes plus metadata (original name, size, type, tab ID, time, scan result) in downloads/uploads for a limited period.",
          "Download history: local in your browser (vv-history) only; we keep no central copy of your URLs.",
          "Technical data: IP is used as an in-memory rate-limit key and is not written to the database. Browser error reports (message, stack, full URL, user agent, time) are sent to our server only if you choose 'Accept all' in the consent bar.",
        ],
      },
      { h: "3. Purpose and legal basis", rows: [
        ["Deliver guest downloads and schedules", "Legitimate interests - GDPR Art. 6(1)(f)"],
        ["Abuse prevention and rate limits", "Legitimate interests - 6(1)(f)"],
        ["Fonts and optional error reports", "Consent - 6(1)(a)"],
        ["Copyright and authority requests", "Legal obligation - 6(1)(c)"],
      ] },
      { h: "4. Local storage and cookies", p: "No ads and no analytics. The storage below is needed to run the service; fonts and error reports are optional and stay off until you consent.", rows: [
        ["vv-guest", "Tab ID for job ownership - necessary", "sessionStorage"],
        ["vv-lang", "Language - necessary for UI", "localStorage + optional cookie"],
        ["vv-theme", "Dark/light preference", "localStorage"],
        ["vv-rater / vv-rating", "One vote per browser", "localStorage"],
        ["vv-history", "Local history (100 items) - never sent to server", "localStorage"],
        ["vv-consent", "Remember your choice", "localStorage"],
      ] },
      { h: "5. Who receives data", items: [
        "Hosting providers: Vercel for the frontend and Render for the API (or any replacement you configure).",
        "Google Fonts: loaded only after consent; your IP may reach Google.",
        "QR service (api.qrserver.com): the video URL is sent there when you request a QR image.",
        "Video platforms: our server sends the requested URL through yt-dlp, so the source sees the server IP.",
        "Telegram / WhatsApp bots: if enabled in production, the chat ID or phone number is sent to Telegram / Meta.",
        "We do not sell data and run no advertising or third-party tracking network.",
      ] },
      { h: "6. International transfers", p: "Data may be processed outside your country by the providers above. Where GDPR requires it, recognised transfer mechanisms such as Standard Contractual Clauses (SCCs) should be in place. The operator must verify provider contracts before launch." },
      { h: "7. Retention", rows: [
        ["Download history", "Local in your browser until you clear it; we keep no copy"],
        ["Temporary job files", "6 hours, configurable via FILE_TTL_HOURS"],
        ["Finished scheduled tasks", "30 days"],
        ["Ratings", "365 days, or until withdrawn"],
        ["Uploaded files", "7 days, configurable via UPLOAD_TTL_HOURS"],
        ["Contact messages", "Server memory until restart, capped at 500"],
        ["Server logs", "Per hosting configuration; 30-day rotation recommended"],
      ] },
      { h: "8. Your rights", p: "Subject to local law, GDPR gives you rights of access, rectification, erasure, restriction, portability, objection to legitimate-interest processing, withdrawal of consent, and complaint to a supervisory authority.", items: [
        "Do most of it yourself at /my-data: JSON export of browser data, clear local history, withdraw your rating and reset the consent bar.",
        "Or write to " + OPERATOR.privacy + ". We respond without undue delay and within one month under Art. 12(3) GDPR.",
      ] },
      { h: "9. Children", p: "This is a general technical utility not directed at children. We do not ask for or verify age, do not target ads at children and do not knowingly collect their data. Contact " + OPERATOR.privacy + " if you believe a child provided data." },
      { h: "10. Security", p: "There are no passwords or public login tokens: the tab ID is random and short-lived, and job access is limited to that tab. We use HSTS, CSP, frame protection and rate limits. The admin token is fully separate and valid for 12 hours only." },
      { h: "11. Changes", p: "We update this policy when processing or retention changes, and record the latest date at the top." },
    ],
  },

  terms: {
    title: "Terms of Service",
    intro: `These terms apply to the Vutlo site and API. Operator: ${OPERATOR.name}. Last updated: ${OPERATOR.updated}.`,
    sections: [
      { h: "1. Acceptance", p: "Using the service means you accept these terms, the privacy policy and the cookie policy. There is no signup, so continued use is acceptance." },
      { h: "2. Eligibility", p: "You must be legally able to use the service under the law of your country. We do not ask for or verify age." },
      { h: "3. Acceptable use", items: [
        "Only download content you own or are clearly licensed to use, and respect the source platform's terms.",
        "Do not bypass rate limits, abuse automation, access others' data, or disrupt the service.",
        "Do not use the service for unlawful purposes or to distribute protected material without permission.",
      ] },
      { h: "4. Copyright & DMCA", p: "We respect copyright. Send a takedown notice as described on the DMCA page or to " + OPERATOR.dmca + "." },
      { h: "5. Service limits", items: [
        "The service is a technical utility provided as-is, without express or implied warranties.",
        "We do not remove watermarks and cannot bypass platform restrictions; quality and formats are whatever the source provides.",
        "Qualities may change or a source platform may stop working without notice.",
      ] },
      { h: "6. No accounts or points", p: "There are no points, rewards or account-based privileges; everyone uses the service under the same terms." },
      { h: "7. Files and links", p: "Download files are temporary and removed automatically within hours. Uploaded links expire after 7 days, configurable by the operator. You are responsible for what you upload." },
      { h: "8. Termination", p: "You can clear your browser data on the My data page at any time. The operator may restrict abusive use or suspend the service for maintenance." },
      { h: "9. Changes", p: "We update this page when terms change; the update takes effect from its date. Continued use means acceptance of the new version." },
      { h: "10. Governing law", p: "This version does not name a governing law or court because the operator's legal identity is not confirmed. Counsel must finalise this clause before public launch." },
      { h: "11. Contact", p: "General: " + OPERATOR.email + " - Privacy: " + OPERATOR.privacy + "." },
    ],
  },

  cookies: {
    title: "Cookie & Local Storage Policy",
    intro: "No ads and no third-party analytics. Some storage is necessary for the site to work; the rest is off until you consent.",
    sections: [
      { h: "1. Necessary", rows: [
        ["vv-guest", "Tab ID - erased when the tab closes", "sessionStorage"],
        ["vv-lang", "Remember language and direction", "localStorage"],
        ["vv-consent", "Remember your choice", "localStorage"],
      ] },
      { h: "2. Preferences and optional", rows: [
        ["vv-theme", "Dark/light mode", "localStorage"],
        ["vv-history", "Local history capped at 100 items", "localStorage"],
        ["vv-rater / vv-rating", "One vote per browser", "localStorage"],
        ["Google Fonts", "Font loading - IP may reach Google", "Consent only"],
        ["Browser error reports", "URL and user agent sent to our server", "Consent only"],
        ["vv-lang cookie", "Cookie copy of language choice", "Consent only"],
      ] },
      { h: "3. Change your mind", p: "Remove 'vv-consent' from this site's storage in developer tools and reload to see the consent bar again. Clearing site data removes all local storage." },
      { h: "4. Third parties", p: "The QR service, source platforms and Telegram/WhatsApp bots are described in the privacy policy. There is no ad network or ad tracking." },
    ],
  },

  dmca: {
    title: "Copyright Notice (DMCA)",
    intro: "If you own a right or represent its owner and believe material available through the service infringes it, send a written notice to " + OPERATOR.dmca + ".",
    sections: [
      { h: "1. What the notice must contain", items: [
        "Your name and physical or electronic signature, and your role (owner or agent).",
        "A precise identification of the material and the URL where it appears.",
        "Sufficient contact details: email, phone and address.",
        "A statement of good faith that the use is not authorised by the owner, its agent or the law.",
        "A statement that the information is accurate and that you accept liability for misrepresentation.",
      ] },
      { h: "2. What happens next", p: "We review and verify the notice, then remove the material or disable the link when the claim is established. We aim to respond within 48 business hours; this is a target, not a contractual guarantee." },
      { h: "3. Counter-notice", p: "If material was removed by mistake, send a counter-notice stating under penalty of perjury that you are the owner or authorised, plus contact details and a signature. No specific law or court is named in this version; counsel must finalise this clause before launch." },
      { h: "4. Repeat infringers", p: "We may restrict IP addresses or tab identifiers that submit false notices or repeatedly infringe copyright, as permitted by applicable law." },
      { h: "5. Note", p: "This is an administrative process, not a court decision. All parties may go to the competent court." },
    ],
  },
};

const DICTS = { ar, en };

/** English is the fallback for the other supported UI languages. */
export function legalContent(name, lang) {
  const dict = DICTS[lang] || en;
  return dict[name] || en[name];
}
