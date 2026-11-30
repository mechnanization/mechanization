/**
 * Bilingual copy for the settings section.
 *
 * Every other admin screen in this portal is written in Arabic inline, which
 * works because every reader of those screens is a municipal clerk in Lebanon.
 * Settings is the one section that does not hold: it is where a vendor, an
 * auditor, or a consultant configures a deployment, and those readers are not
 * reliably Arabic-first. The `[locale]` segment already exists in the route and
 * the header already switches it — until now nothing downstream read it.
 *
 * A plain typed object rather than a translation library. There are two
 * languages, both known at build time, and one section using them; `next-intl`
 * or `i18next` would add a provider, a loader and a message-extraction step to
 * buy pluralisation and interpolation this copy does not need. The type is the
 * enforcement — a key added to `ar` and forgotten in `en` fails the build.
 *
 * Direction is *not* handled here. `TenantLayout` puts `dir="rtl"` on `<html>`
 * for the Arabic locale, so the whole tree already flips; components stay
 * correct by using logical properties (`ps-*`, `text-start`, `border-e`) rather
 * than by asking which language they are in. The one thing that does not flip
 * is data that is always Latin — a phone number, an IBAN, a currency code —
 * and those carry `dir="ltr"` at the input.
 */

export type SettingsLocale = 'ar' | 'en';

/** The shape both bundles must fill. `ar` is the source of truth for keys. */
export interface SettingsCopy {
  page: {
    title: string;
  };
  nav: {
    label: string;
    profile: string;
    finance: string;
    cadastre: string;
    security: string;
  };
  common: {
    save: string;
    saving: string;
    saved: string;
    discard: string;
    cancel: string;
    optional: string;
    required: string;
    loadError: string;
    saveError: string;
    unsavedChanges: string;
    notConnected: string;
    notConnectedHint: string;
    storedLocally: string;
  };
  profile: {
    title: string;
    description: string;
    identityHeading: string;
    identityHint: string;
    nameAr: string;
    nameArHint: string;
    nameEn: string;
    nameEnHint: string;
    contactHeading: string;
    contactHint: string;
    phone: string;
    phoneHint: string;
    whatsapp: string;
    whatsappHint: string;
    email: string;
    website: string;
    regionHeading: string;
    councilDecisionRef: string;
    regionHint: string;
    governorate: string;
    district: string;
    town: string;
    officeHeading: string;
    officeHint: string;
    officeHours: string;
    officeHoursPlaceholder: string;
    officeAddress: string;
    officeAddressPlaceholder: string;
    logoHeading: string;
    logoHint: string;
    logoAlt: string;
    logoEmpty: string;
    logoUpload: string;
    logoReplace: string;
    logoRemove: string;
    logoTooLarge: string;
    logoWrongType: string;
    logoConstraints: string;
    logoDropHint: string;
  };
  finance: {
    title: string;
    description: string;
    defaultsHeading: string;
    defaultsHint: string;
    defaultFrequency: string;
    defaultFrequencyHint: string;
    dueDays: string;
    dueDaysHint: string;
    priceDisplay: string;
    priceDisplayHint: string;
    priceDisplayCompact: string;
    priceDisplayExact: string;
    rateHeading: string;
    rateHint: string;
    defaultRate: string;
    defaultRateHint: string;
    rateAppliesTo: string;
    ratePreview: string;
    ratePreviewBase: string;
    ratePreviewCharge: string;
    ratePreviewTotal: string;
    currencyHeading: string;
    currencyHint: string;
    baseCurrency: string;
    baseCurrencyHint: string;
    secondaryCurrency: string;
    secondaryCurrencyHint: string;
    secondaryNone: string;
    exchangeRate: string;
    exchangeRateHint: string;
    exchangeRateUnit: string;
    exchangeRateUpdated: string;
    exchangeRateNever: string;
    conversionPreview: string;
    whishHeading: string;
    whishHint: string;
    whishNumber: string;
    invalidRate: string;
    invalidDueDays: string;
    invalidExchange: string;
  };
  security: {
    title: string;
    description: string;
    designOnly: string;
    designOnlyHint: string;
    credentialsHeading: string;
    credentialsHint: string;
    currentEmail: string;
    newEmail: string;
    changeEmail: string;
    passwordHeading: string;
    passwordHint: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    changePassword: string;
    passwordMismatch: string;
    strength: string;
    strengthWeak: string;
    strengthFair: string;
    strengthStrong: string;
    verifyHeading: string;
    verifyHint: string;
    stepEdit: string;
    stepEditHint: string;
    stepConfirm: string;
    stepConfirmHint: string;
    stepApply: string;
    stepApplyHint: string;
    statePending: string;
    stateWaiting: string;
    twoFactorHeading: string;
    twoFactorHint: string;
    twoFactorOff: string;
    twoFactorEnable: string;
    twoFactorApp: string;
    twoFactorAppHint: string;
    twoFactorCode: string;
  };
  cadastre: {
    title: string;
    heading: string;
    hint: string;
    replaceWarning: string;
    replaceWarningWhy: string;
    upload: string;
    uploading: string;
    dropHint: string;
    constraints: string;
    wrongFormat: string;
    imported: string;
    failed: string;
    parcelsImported: string;
    linesImported: string;
    parcelsSkipped: string;
    reloadMapHint: string;
  };
}

/** The currencies a Lebanese municipality actually quotes in. */
export const CURRENCIES = ['LBP', 'USD', 'EUR'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export const CURRENCY_NAMES: Record<SettingsLocale, Record<CurrencyCode, string>> = {
  ar: { LBP: 'ليرة لبنانية (ل.ل)', USD: 'دولار أميركي ($)', EUR: 'يورو (€)' },
  en: { LBP: 'Lebanese pound (LBP)', USD: 'US dollar (USD)', EUR: 'Euro (EUR)' },
};

const AR: SettingsCopy = {
  page: {
    title: 'إعدادات البلدية',
  },
  nav: {
    label: 'أقسام الإعدادات',
    profile: 'الملف الشخصي للبلدية',
    finance: 'المالية',
    cadastre: 'السجل العقاري',
    security: 'الأمان',
  },
  common: {
    save: 'حفظ التغييرات',
    saving: 'جارٍ الحفظ…',
    saved: 'تم حفظ الإعدادات.',
    discard: 'تراجع',
    cancel: 'إلغاء',
    optional: 'اختياري',
    required: 'إلزامي',
    loadError: 'تعذّر تحميل الإعدادات.',
    saveError: 'تعذّر حفظ الإعدادات.',
    unsavedChanges: 'لديك تغييرات غير محفوظة.',
    notConnected: 'محفوظ على هذا المتصفح',
    notConnectedHint:
      'سجل النسخ يخصّ هذا الجهاز — الأرشيف نُزّل إليه، فلا يظهر لموظف آخر. باقي الإعدادات محفوظة على الخادم ويراها الجميع.',
    storedLocally: 'محفوظ محلياً',
  },
  profile: {
    title: 'الملف الشخصي للبلدية',
    description: 'الاسم والشعار وبيانات التواصل التي يظهرها البوابة للمواطنين.',
    identityHeading: 'هوية البلدية',
    identityHint: 'الاسم كما يُطبع على الإيصالات والمستندات الرسمية.',
    nameAr: 'اسم البلدية (عربي)',
    nameArHint: 'مثال: بلدية البازورية',
    nameEn: 'اسم البلدية (إنكليزي)',
    nameEnHint: 'يُستخدم في المستندات والمراسلات باللغة الإنكليزية.',
    contactHeading: 'بيانات التواصل',
    contactHint: 'تُطبع على الإيصالات ويراها المواطن في صفحة الدفع.',
    phone: 'الهاتف',
    phoneHint: 'الرقم العام للبلدية، يُطبع على كل إيصال.',
    whatsapp: 'واتساب',
    whatsappHint:
      'حساب المكتب. يُطبع على الإيصال ليردّ عليه المواطن — ولا يجعل رابط wa.me يُرسل من هذا الرقم.',
    email: 'البريد الإلكتروني',
    website: 'الموقع الإلكتروني',
    regionHeading: 'الموقع الإداري',
    councilDecisionRef: 'قرار المجلس البلدي لاعتماد الترقيم',
    regionHint: 'المحافظة والقضاء والبلدة كما ترد في السجلات الرسمية.',
    governorate: 'المحافظة',
    district: 'القضاء',
    town: 'البلدة',
    officeHeading: 'دوام المكتب',
    officeHint: 'يظهر للمواطن الذي يختار الدفع نقداً في البلدية.',
    officeHours: 'ساعات الدوام',
    officeHoursPlaceholder: 'الاثنين–الجمعة، ٨:٠٠–١٤:٠٠',
    officeAddress: 'عنوان المكتب',
    officeAddressPlaceholder: 'الطابق الأول، مبنى البلدية، الساحة العامة',
    logoHeading: 'الشعار الرسمي',
    logoHint: 'يظهر في ترويسة البوابة وعلى المستندات المطبوعة.',
    logoAlt: 'شعار البلدية',
    logoEmpty: 'لا شعار بعد',
    logoUpload: 'رفع شعار',
    logoReplace: 'استبدال',
    logoRemove: 'إزالة',
    logoTooLarge: 'حجم الصورة يتجاوز الحد المسموح.',
    logoWrongType: 'الملف ليس صورة.',
    logoConstraints: 'PNG أو SVG أو JPG — حتى ٥٠٠ كيلوبايت.',
    logoDropHint: 'أو اسحب الملف إلى هنا',
  },
  finance: {
    title: 'المالية',
    description: 'القيم الافتراضية للفواتير الجديدة، ونسبة الرسم، وإدارة العملات.',
    defaultsHeading: 'الإعدادات الافتراضية',
    defaultsHint: 'تُطبَّق على كل فاتورة جديدة، ويمكن تعديلها عند الإصدار.',
    defaultFrequency: 'دورية الرسم الافتراضية',
    defaultFrequencyHint: 'الدورية المقترحة في نافذة إصدار رسم جديد.',
    dueDays: 'مهلة السداد (أيام)',
    dueDaysHint: 'عدد الأيام بين إصدار الفاتورة وتاريخ استحقاقها.',
    priceDisplay: 'عرض المبالغ',
    priceDisplayHint: 'كيف تُعرض المبالغ الكبيرة في الجداول واللوحات.',
    priceDisplayCompact: 'مختصر (١.٢٥ مليون ل.ل)',
    priceDisplayExact: 'كامل (1,250,000 ل.ل)',
    rateHeading: 'نسبة الرسم الافتراضية',
    rateHint: 'النسبة المضافة إلى مبلغ الفاتورة ما لم تُحدَّد نسبة أخرى.',
    defaultRate: 'النسبة (%)',
    defaultRateHint: 'من 0 إلى 100. اتركها صفراً إن كانت الرسوم بمبالغ مقطوعة.',
    rateAppliesTo: 'تُطبَّق على الفواتير الجديدة فقط — الفواتير الصادرة لا تتغيّر.',
    ratePreview: 'مثال',
    ratePreviewBase: 'المبلغ الأساسي',
    ratePreviewCharge: 'الرسم المضاف',
    ratePreviewTotal: 'الإجمالي',
    currencyHeading: 'العملات وسعر الصرف',
    currencyHint: 'العملة الأساسية للسجلات، وعملة ثانوية اختيارية للعرض.',
    baseCurrency: 'العملة الأساسية',
    baseCurrencyHint: 'عملة القيد والإيصالات. تغييرها لا يحوّل الأرصدة القائمة.',
    secondaryCurrency: 'العملة الثانوية',
    secondaryCurrencyHint: 'تُعرض بجانب المبلغ الأساسي عند الاقتضاء.',
    secondaryNone: 'بلا عملة ثانوية',
    exchangeRate: 'سعر الصرف',
    exchangeRateHint: 'كم وحدة من العملة الأساسية تعادل وحدة واحدة من الثانوية.',
    exchangeRateUnit: 'لكل وحدة',
    exchangeRateUpdated: 'آخر تحديث',
    exchangeRateNever: 'لم يُحدَّث بعد',
    conversionPreview: 'المعادلة',
    whishHeading: 'الدفع عبر Whish Money',
    whishHint: 'الرقم الذي يحوّل إليه المواطن. يبقى الخيار مخفياً إن تُرك فارغاً.',
    whishNumber: 'رقم Whish Money',
    invalidRate: 'النسبة يجب أن تكون بين 0 و100.',
    invalidDueDays: 'مهلة السداد يجب أن تكون عدداً صحيحاً بين 0 و365 يوماً.',
    invalidExchange: 'سعر الصرف يجب أن يكون أكبر من صفر.',
  },
  security: {
    title: 'الأمان',
    description: 'بيانات الدخول، التحقق بخطوتين، وسجل محاولات الدخول.',
    designOnly: 'تصميم واجهة فقط',
    designOnlyHint:
      'هذا القسم يعرض الشكل والتدفّق المقصودين. الأزرار لا تنفّذ تغييراً بعد — تغيير البريد وكلمة المرور والتحقق بخطوتين تحتاج نقاط خدمة على الخادم.',
    credentialsHeading: 'البريد الإلكتروني',
    credentialsHint: 'البريد الذي تسجّل الدخول به وتصلك عليه رسائل التحقق.',
    currentEmail: 'البريد الحالي',
    newEmail: 'البريد الجديد',
    changeEmail: 'تغيير البريد',
    passwordHeading: 'كلمة المرور',
    passwordHint: 'اختر كلمة طويلة لم تستخدمها في مكان آخر.',
    currentPassword: 'كلمة المرور الحالية',
    newPassword: 'كلمة المرور الجديدة',
    confirmPassword: 'تأكيد كلمة المرور',
    changePassword: 'تغيير كلمة المرور',
    passwordMismatch: 'الكلمتان غير متطابقتين.',
    strength: 'القوة',
    strengthWeak: 'ضعيفة',
    strengthFair: 'مقبولة',
    strengthStrong: 'قوية',
    verifyHeading: 'خطوات التحقق',
    verifyHint: 'أي تغيير على بيانات الدخول يمرّ بهذه الخطوات الثلاث.',
    stepEdit: 'إدخال التغيير',
    stepEditHint: 'تكتب القيمة الجديدة هنا.',
    stepConfirm: 'تأكيد الهوية',
    stepConfirmHint: 'رسالة إلى بريدك، أو رمز من تطبيق المصادقة إن كان مفعّلاً.',
    stepApply: 'سريان التغيير',
    stepApplyHint: 'يُطبَّق بعد التأكيد، وتُنهى الجلسات الأخرى.',
    statePending: 'بانتظار التنفيذ',
    stateWaiting: 'لم تبدأ',
    twoFactorHeading: 'التحقق بخطوتين',
    twoFactorHint: 'رمز من تطبيق مصادقة إضافةً إلى كلمة المرور.',
    twoFactorOff: 'غير مفعّل',
    twoFactorEnable: 'تفعيل',
    twoFactorApp: 'تطبيق المصادقة',
    twoFactorAppHint: 'Google Authenticator أو Authy أو ما يماثلهما.',
    twoFactorCode: 'الرمز المكوّن من ٦ أرقام',
  },
  cadastre: {
    title: 'السجل العقاري',
    heading: 'حدود العقارات',
    hint: 'ملف GeoJSON الذي ترسم منه الخريطة العقارات وخطوط الحدود.',
    replaceWarning: 'الاستيراد يستبدل طبقة العقارات بالكامل',
    replaceWarningWhy:
      'يصبح الملف الجديد هو حدود عقارات البلدية، وكل ما ليس فيه يختفي عن الخريطة. عضوية القطاعات محفوظة برقم العقار، فالعقار الغائب عن الملف الجديد يفقد قطاعه.',
    upload: 'اختر ملف GeoJSON',
    uploading: 'جارٍ الاستيراد…',
    dropHint: 'أو اسحبه إلى هنا',
    constraints: '.geojson أو .json — مضلّعات العقارات وخطوط الحدود.',
    wrongFormat: 'الملف ليس بصيغة .geojson أو .json.',
    imported: 'تم استيراد السجل العقاري',
    failed: 'تعذّر الاستيراد.',
    parcelsImported: 'عقارات مستوردة',
    linesImported: 'خطوط حدودية',
    parcelsSkipped: 'تم تجاوزها',
    reloadMapHint: 'افتح الخريطة من جديد لرؤية الطبقة المحدّثة.',
  },
};

const EN: SettingsCopy = {
  page: {
    title: 'Municipality settings',
  },
  nav: {
    label: 'Settings sections',
    profile: 'Municipality profile',
    finance: 'Finance',
    cadastre: 'Cadastre',
    security: 'Security',
  },
  common: {
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Settings saved.',
    discard: 'Discard',
    cancel: 'Cancel',
    optional: 'Optional',
    required: 'Required',
    loadError: 'Could not load settings.',
    saveError: 'Could not save settings.',
    unsavedChanges: 'You have unsaved changes.',
    notConnected: 'Kept in this browser',
    notConnectedHint:
      'This history is specific to this machine — the archive was downloaded here, so another member of staff will not see it. Every other setting is saved on the server.',
    storedLocally: 'Stored locally',
  },
  profile: {
    title: 'Municipality profile',
    description: 'The name, logo, and contact details the portal shows to citizens.',
    identityHeading: 'Identity',
    identityHint: 'The name as printed on receipts and official documents.',
    nameAr: 'Municipality name (Arabic)',
    nameArHint: 'For example: Municipality of Al-Bazourieh',
    nameEn: 'Municipality name (English)',
    nameEnHint: 'Used in English documents and correspondence.',
    contactHeading: 'Contact details',
    contactHint: 'Printed on receipts and shown to citizens on the payment page.',
    phone: 'Phone',
    phoneHint: 'The general phone number printed on every receipt.',
    whatsapp: 'WhatsApp',
    whatsappHint: 'Office account printed on receipts for citizen replies.',
    email: 'Email',
    website: 'Website',
    regionHeading: 'Administrative location',
    councilDecisionRef: 'Council decision adopting the numbering',
    regionHint: 'Governorate, district, and town as they appear in official records.',
    governorate: 'Governorate',
    district: 'District',
    town: 'Town',
    officeHeading: 'Office hours',
    officeHint: 'Shown to citizens who choose to pay in cash at the municipality.',
    officeHours: 'Opening hours',
    officeHoursPlaceholder: 'Mon–Fri, 08:00–14:00',
    officeAddress: 'Office address',
    officeAddressPlaceholder: 'First floor, municipality building, main square',
    logoHeading: 'Official logo',
    logoHint: 'Appears in the portal header and on printed documents.',
    logoAlt: 'Municipality logo',
    logoEmpty: 'No logo yet',
    logoUpload: 'Upload logo',
    logoReplace: 'Replace',
    logoRemove: 'Remove',
    logoTooLarge: 'The image is larger than the allowed size.',
    logoWrongType: 'That file is not an image.',
    logoConstraints: 'PNG, SVG, or JPG — up to 500 KB.',
    logoDropHint: 'or drag and drop',
  },
  finance: {
    title: 'Finance',
    description: 'Defaults for new invoices, the standard fee rate, and currency management.',
    defaultsHeading: 'Default settings',
    defaultsHint: 'Applied to every new invoice, and editable at the point of issue.',
    defaultFrequency: 'Default fee frequency',
    defaultFrequencyHint: 'Suggested frequency in the new fee modal.',
    dueDays: 'Payment term (days)',
    dueDaysHint: 'Days between issuing an invoice and its due date.',
    priceDisplay: 'Amount display',
    priceDisplayHint: 'How large figures are displayed in tables and summaries.',
    priceDisplayCompact: 'Compact (1.25M LBP)',
    priceDisplayExact: 'Full (1,250,000 LBP)',
    rateHeading: 'Default tax / fee rate',
    rateHint: 'Added to an invoice amount unless a different rate is given.',
    defaultRate: 'Rate (%)',
    defaultRateHint: '0 to 100. Leave at zero if fees are flat amounts.',
    rateAppliesTo: 'Applies to new invoices only — issued invoices do not change.',
    ratePreview: 'Example',
    ratePreviewBase: 'Base amount',
    ratePreviewCharge: 'Rate applied',
    ratePreviewTotal: 'Total',
    currencyHeading: 'Currencies and exchange rate',
    currencyHint: 'The currency records are kept in, plus an optional display currency.',
    baseCurrency: 'Base currency',
    baseCurrencyHint: 'The accounting and receipt currency. Changing it does not convert balances.',
    secondaryCurrency: 'Secondary currency',
    secondaryCurrencyHint: 'Displayed alongside the base amount where applicable.',
    secondaryNone: 'No secondary currency',
    exchangeRate: 'Exchange rate',
    exchangeRateHint: 'How many units of base currency equal one unit of secondary currency.',
    exchangeRateUnit: 'per unit',
    exchangeRateUpdated: 'Last updated',
    exchangeRateNever: 'Never updated',
    conversionPreview: 'Equivalent',
    whishHeading: 'Whish Money payments',
    whishHint: 'The number citizens transfer to. Left blank, the option is hidden from the payment page.',
    whishNumber: 'Whish Money number',
    invalidRate: 'The rate must be between 0 and 100.',
    invalidDueDays: 'The payment term must be a whole number between 0 and 365 days.',
    invalidExchange: 'The exchange rate must be greater than zero.',
  },
  security: {
    title: 'Security',
    description: 'Sign-in credentials, two-factor verification, and login history.',
    designOnly: 'Interface design only',
    designOnlyHint:
      'This section shows the intended shape and flow. The buttons do not change anything yet — email, password, and two-factor changes need server endpoints that do not exist.',
    credentialsHeading: 'Email address',
    credentialsHint: 'The address you sign in with and receive verification messages at.',
    currentEmail: 'Current email',
    newEmail: 'New email',
    changeEmail: 'Change email',
    passwordHeading: 'Password',
    passwordHint: 'Choose something long that you have not used elsewhere.',
    currentPassword: 'Current password',
    newPassword: 'New password',
    confirmPassword: 'Confirm password',
    changePassword: 'Change password',
    passwordMismatch: 'The two passwords do not match.',
    strength: 'Strength',
    strengthWeak: 'Weak',
    strengthFair: 'Fair',
    strengthStrong: 'Strong',
    verifyHeading: 'Verification steps',
    verifyHint: 'Every credential change goes through these three steps.',
    stepEdit: 'Enter the change',
    stepEditHint: 'You type the new value here.',
    stepConfirm: 'Confirm identity',
    stepConfirmHint: 'A message to your inbox, or a code from your authenticator app.',
    stepApply: 'Change takes effect',
    stepApplyHint: 'Applied after confirmation, and other sessions are signed out.',
    statePending: 'Pending implementation',
    stateWaiting: 'Not started',
    twoFactorHeading: 'Two-factor authentication',
    twoFactorHint: 'A code from an authenticator app in addition to your password.',
    twoFactorOff: 'Not enabled',
    twoFactorEnable: 'Enable',
    twoFactorApp: 'Authenticator app',
    twoFactorAppHint: 'Google Authenticator, Authy, or similar.',
    twoFactorCode: 'Six-digit code',
  },
  cadastre: {
    title: 'Cadastre',
    heading: 'Parcel geometry',
    hint: 'The GeoJSON the map draws parcels and boundary lines from.',
    replaceWarning: 'Importing replaces the whole parcel layer',
    replaceWarningWhy:
      "The new file becomes the municipality's parcel geometry; anything not in it stops appearing on the map. Sector membership is kept by parcel number, so a parcel missing from the new file loses its sector.",
    upload: 'Choose a GeoJSON file',
    uploading: 'Importing…',
    dropHint: 'or drag and drop',
    constraints: '.geojson or .json — parcel polygons and boundary lines.',
    wrongFormat: 'That file is not a .geojson or .json file.',
    imported: 'Cadastre imported',
    failed: 'The import failed.',
    parcelsImported: 'Parcels imported',
    linesImported: 'Boundary lines',
    parcelsSkipped: 'Skipped as invalid',
    reloadMapHint: 'Reopen the map to see the new layer.',
  },
};

/**
 * The bundle for a route's `[locale]` segment.
 *
 * Anything that is not `en` falls back to Arabic rather than throwing: the
 * segment is user-editable in the URL, and a mistyped locale should render the
 * portal's primary language, not a crash.
 */
export function settingsCopy(locale: string): SettingsCopy {
  return locale === 'en' ? EN : AR;
}
