import type {
  BloodType,
  BuildingLifecycle,
  CaseType,
  CitizenResidence,
  DamageLevel,
  DamageSource,
  DocumentType,
  Gender,
  IdentityDocType,
  LandType,
  MaritalStatus,
  OccupancyEndReason,
  OccupancyRole,
  OccupancyType,
  OwnerBillingMode,
  FeeExemptionReason,
  ApplicantCapacity,
  RequestAnswerOrigin,
  RequestAttachmentType,
  RequestFieldType,
  RequestFormVersionStatus,
  RequestLinkedSource,
  RequestPropertyMode,
  RequestChannel,
  RequestStatus,
  RequestType,
  PropertyType,
  ResidentStatus,
  NewsArticleStatus,
  NewsPublisherKind,
  ComplaintStage,
  ComplaintPriority,
  ComplaintTone,
  ComplaintSource,
  ComplaintEventType,
  StaffRole,
  StructureType,
  SurveyStatus,
  UnitStatus,
  UnitType,
  VacancyBasis,
  RecordedVacancyEndReason,
  ArrearsBatchStatus,
  ArrearsComponent,
  ArrearsLineDecision,
  SubscriptionCycle,
  SubscriptionEntryKind,
  SubscriptionPaymentMethod,
  SubscriptionPaymentModel,
  TenantProvisioningStatus,
} from './enums';
import type { FeatureKey, TierKey } from './platform-features';
import type { ArrearsFeeType } from './arrears.schema';
import type { CaseStatus } from './case.schema';
import type { TreasuryDayStatus } from './treasury-closing.schema';
import type {
  FeeBasis,
  FeeBearer,
  FeeChargeKindValue,
  FeeChargeStatusValue,
  FeePayerPreset,
  FeeTargetCategory,
} from './fee.schema';

/** Arabic display labels. Keep UI copy here, not inside the schemas. */
export const ar = {
  gender: { MALE: 'ذكر', FEMALE: 'أنثى' } satisfies Record<Gender, string>,

  // The System Admin console. A feature's label is the name of the module as the staff portal already
  // calls it; a tier's is a translation of the name decided on 2026-12-04, for the review of whoever speaks it best.
  featureKey: {
    buildings: 'سجل المباني',
    cadastre: 'الخريطة والقطاعات',
    cases: 'الحالات',
    fees: 'الرسوم والجباية',
    arrears: 'متأخرات سنوات سابقة',
    treasury: 'الخزينة',
    requests: 'طلبات المعاملات',
    quality: 'الجودة',
    reporting: 'لوحة التحكم والتقارير',
    news_complaints: 'الأخبار والشكاوى',
  } satisfies Record<FeatureKey, string>,

  tierKey: { basic: 'الأساسية', standard: 'القياسية', full: 'الكاملة' } satisfies Record<TierKey, string>,

  tenantProvisioningStatus: {
    PENDING: 'بانتظار التجهيز',
    PROVISIONING: 'قيد التجهيز',
    READY: 'جاهزة',
    FAILED: 'فشل التجهيز',
  } satisfies Record<TenantProvisioningStatus, string>,

  subscriptionPaymentModel: {
    SETUP_AND_RECURRING: 'رسم تأسيس واشتراك دوري',
    RECURRING_ONLY: 'اشتراك دوري فقط',
    SETUP_ONLY: 'رسم تأسيس فقط',
  } satisfies Record<SubscriptionPaymentModel, string>,

  subscriptionCycle: { MONTHLY: 'شهري', QUARTERLY: 'ربع سنوي', ANNUAL: 'سنوي' } satisfies Record<SubscriptionCycle, string>,

  subscriptionEntryKind: { PAYMENT: 'دفعة', REVERSAL: 'عكس دفعة' } satisfies Record<SubscriptionEntryKind, string>,

  subscriptionPaymentMethod: { CASH: 'نقداً', WHISH: 'Whish Money' } satisfies Record<SubscriptionPaymentMethod, string>,

  newsArticleStatus: {
    draft: 'مسودة',
    scheduled: 'مجدول',
    published: 'منشور',
    archived: 'مؤرشف',
  } satisfies Record<NewsArticleStatus, string>,

  newsPublisherKind: {
    municipality: 'البلدية',
    department: 'قسم',
    committee: 'لجنة',
    organization: 'جهة أو جمعية',
  } satisfies Record<NewsPublisherKind, string>,

  complaintStage: {
    new: 'جديدة',
    inProgress: 'قيد المعالجة',
    resolved: 'محلولة',
    rejected: 'مرفوضة',
  } satisfies Record<ComplaintStage, string>,

  complaintPriority: {
    low: 'منخفضة',
    normal: 'عادية',
    high: 'عالية',
    urgent: 'عاجلة',
  } satisfies Record<ComplaintPriority, string>,

  complaintTone: {
    neutral: 'محايد',
    info: 'معلومة',
    warning: 'تنبيه',
    success: 'إنجاز',
    danger: 'خطر',
  } satisfies Record<ComplaintTone, string>,

  complaintSource: {
    app: 'تطبيق الأهالي',
    dashboard: 'لوحة تحكم دعيتي',
    municipalityApp: 'تطبيق البلدية',
  } satisfies Record<ComplaintSource, string>,

  complaintEvent: {
    submitted: 'أُرسلت الشكوى',
    statusChanged: 'تغيّرت الحالة',
    statusRetired: 'أُلغيت حالة ونُقلت الشكوى إلى بديلتها',
    assigned: 'إسناد',
    categoryChanged: 'تغيّر التصنيف',
    publicReply: 'رد للمواطن',
    internalNote: 'ملاحظة داخلية',
    merged: 'دمج',
    rated: 'تقييم المواطن',
  } satisfies Record<ComplaintEventType, string>,

  bloodType: {
    A_POSITIVE: 'A+',
    A_NEGATIVE: 'A-',
    B_POSITIVE: 'B+',
    B_NEGATIVE: 'B-',
    AB_POSITIVE: 'AB+',
    AB_NEGATIVE: 'AB-',
    O_POSITIVE: 'O+',
    O_NEGATIVE: 'O-',
  } satisfies Record<BloodType, string>,

  /** How often a fee recurs. */
  feeFrequency: {
    ONCE: 'مرة واحدة',
    MONTHLY: 'شهري',
    HALF_YEARLY: 'نصف سنوي',
    ANNUALLY: 'سنوي',
  },

  /** Who a fee is issued to. */
  feeTargetType: {
    ALL_CITIZENS: 'جميع المواطنين',
    BUILDING_CATEGORY: 'فئة عقارية',
    INDIVIDUAL_CITIZEN: 'مواطن محدّد',
  },

  /** The property categories a fee may target, in the registry's own terms. */
  feeTargetCategory: {
    BUILDING: 'مبانٍ',
    HOUSE: 'منازل',
    LAND: 'أراضٍ',
    TENT: 'خيم',
    APARTMENT: 'شقق سكنية',
    INDEPENDENT_HOUSE: 'منازل مستقلة',
    CLINIC: 'عيادات',
    OFFICE: 'مكاتب',
    SHOP: 'محلات تجارية',
    WAREHOUSE: 'مستودعات',
    GARAGE: 'كراجات',
  } satisfies Record<FeeTargetCategory, string>,

  /** What the notice's amount is multiplied by. See `FEE_BASIS`. */
  feeBasis: {
    FLAT: 'مبلغ ثابت لكل مواطن',
    PER_UNIT: 'المبلغ × عدد الوحدات',
    PER_AREA: 'المبلغ × إجمالي المساحة (م²)',
    TIERED_AREA: 'حسب فئة المساحة (جدول الفئات)',
  } satisfies Record<FeeBasis, string>,

  /** Who the fee is levied on. See `FEE_BEARER`. */
  feeBearer: {
    OCCUPANT: 'الشاغل',
    OWNER: 'المالك',
  } satisfies Record<FeeBearer, string>,

  /** «من يدفع»: the presets of the payer table (`FEE_PAYER_PRESETS`, BF-20). */
  feePayerPreset: {
    ACTUAL_OCCUPANT: 'الشاغل الفعلي',
    OWNER: 'المالك',
    TENANTS_ONLY: 'المستأجرون فقط',
    FREE_OCCUPANTS_ONLY: 'الشاغلون بتسامح فقط',
    VACANT_UNITS: 'الوحدات الشاغرة',
  } satisfies Record<FeePayerPreset, string>,

  /**
   * The one line that says what choosing a bearer actually does.
   *
   * Kept beside the label rather than inlined in the dialog because it is the
   * sentence a clerk reads before changing what a few hundred residents owe,
   * and it should read identically wherever that choice is offered.
   */
  feeBearerHint: {
    OCCUPANT:
      'يُحتسب على من يشغل الوحدة فعلياً — المالك عن سكنه، والمستأجر عن مأجوره. لا تُحتسب الوحدات المؤجَّرة على مالكها لأن مستأجرها مكلَّف بها، ولا الوحدات الشاغرة أو قيد الإنجاز. مناسب لرسم النظافة والقيمة التأجيرية ورسم صيانة الأرصفة والمجاري السنوي (المادتان ٤ و٧٩ من القانون ٨٨/٦٠).',
    OWNER:
      'يُحتسب على صاحب العقار عن كل ما يملكه — مشغولاً كان أو مؤجَّراً أو شاغراً أو قيد الإنجاز — ولا يُحتسب على المستأجرين. مناسب للرسوم التأسيسية كرسم إنشاء الأرصفة والمجاري (المادة ٧٨) — لا لرسم صيانتها السنوي، فذاك على الشاغل.',
  } satisfies Record<FeeBearer, string>,

  /** Where a payment stands. `PENDING_REVIEW` is a claim, not a receipt. */
  paymentStatus: {
    UNPAID: 'مطلوب',
    PENDING_REVIEW: 'قيد المراجعة',
    PAID: 'مدفوع',
    OVERDUE: 'متأخّر',
    CANCELLED: 'ملغاة',
    WRITTEN_OFF: 'مشطوبة',
  },

  /** A bill's line (0129, BF-14): what kind of charge it is. */
  feeChargeKind: {
    PERIODIC: 'رسم الفترة',
    SUPPLEMENTARY: 'رسم تكميلي',
    DIRECT: 'تكليف مباشر',
    FINE: 'غرامة مخالفة',
    LATE_PENALTY: 'غرامة تأخير',
  } satisfies Record<FeeChargeKindValue, string>,

  /** Where one charge stands; an open one is said by what it still owes. */
  feeChargeStatus: {
    OPEN: 'مستحق',
    PAID: 'مسدَّد',
    CANCELLED: 'ملغى',
    WRITTEN_OFF: 'مشطوب',
  } satisfies Record<FeeChargeStatusValue, string>,

  paymentMethod: {
    CASH: 'نقداً في البلدية',
    WHISH_MONEY: 'تحويل Whish Money',
    COLLECTOR: 'عبر المحصّل',
  },

  /** Where the municipality's money is held (الخزينة). */
  treasuryAccountType: {
    CASH_SAFE: 'صندوق النقد',
    WHISH_ACCOUNT: 'حساب Whish',
    BANK_ACCOUNT: 'حساب مصرفي',
    COLLECTOR_CUSTODY: 'عهدة جابٍ',
    PETTY_CASH: 'سلفة مصاريف نثرية',
  },

  /** Why a wallet's balance moved. */
  treasuryEntrySource: {
    OPENING_BALANCE: 'رصيد افتتاحي',
    CITIZEN_PAYMENT: 'دفعة مواطن',
    INCOME_VOUCHER: 'سند قبض',
    EXPENSE_VOUCHER: 'سند صرف',
    TRANSFER: 'مناقلة',
    ADJUSTMENT: 'تسوية',
  },

  /** Where a municipal day stands: open, locked by «إقفال اليومية», or opened again by the manager. */
  treasuryDayStatus: {
    OPEN: 'مفتوحة',
    CLOSED: 'مقفلة',
    REOPENED: 'أُعيد فتحها',
  } satisfies Record<TreasuryDayStatus, string>,

  /** Staff roles as the municipality names them, not as the enum spells them. */
  staffRole: {
    SUPER_ADMIN: 'مدير النظام',
    AUDITOR: 'مدقّق',
    FIELD_INSPECTOR: 'مفتّش ميداني',
    COLLECTOR: 'جابي',
    ACCOUNTANT: 'محاسب',
    ADMINISTRATIVE_OFFICER: 'موظف إداري',
    VIEWER: 'مشاهد فقط',
  } satisfies Record<StaffRole, string>,

  residentStatus: {
    REFUGEE: 'لاجئ',
    DISPLACED: 'نازح',
    VILLAGE_RESIDENT: 'من سكان الضيعة',
  } satisfies Record<ResidentStatus, string>,

  identityDocType: {
    NATIONAL_ID: 'هوية',
    FAMILY_RECORD: 'إخراج قيد',
    DRIVER_LICENSE: 'دفتر سواقة',
    PASSPORT: 'جواز سفر',
  } satisfies Record<IdentityDocType, string>,

  /** Label of the number field that appears once a document type is chosen. */
  identityDocNumberLabel: {
    NATIONAL_ID: 'رقم الهوية',
    FAMILY_RECORD: 'رقم القيد',
    DRIVER_LICENSE: 'رقم الرخصة',
    PASSPORT: 'رقم الجواز',
  } satisfies Record<IdentityDocType, string>,

  maritalStatus: {
    SINGLE: 'أعزب',
    MARRIED: 'متزوج',
    DIVORCED: 'مطلّق',
    WIDOWED: 'أرمل',
  } satisfies Record<MaritalStatus, string>,

  /**
   * Never the bare word «شاغل».
   *
   * It differs from «شاغر» — the unit status below — by a single dot, and both
   * appear on the same property card. The parenthetical is what a clerk
   * glancing at a phone in a stairwell actually reads, and it is the half that
   * cannot be confused with anything.
   */
  occupancyType: {
    OWNER: 'مالك',
    TENANT: 'مستأجر',
    FREE_OCCUPANT: 'شاغل بتسامح (بدون بدل)',
  } satisfies Record<OccupancyType, string>,

  /** حالة الوحدة — about the unit, not the person. See `UNIT_STATUS`. */
  unitStatus: {
    OWNER_OCCUPIED: 'مشغولة من المالك',
    RENTED: 'مؤجرة',
    FREE_OCCUPIED: 'مشغولة بتسامح (بدون بدل)',
    SEASONAL: 'مسكن موسمي — أصحابه مقيمون خارج البلدة',
    VACANT: 'شاغرة (غير مأهولة)',
    UNDER_CONSTRUCTION: 'قيد الإنجاز',
  } satisfies Record<UnitStatus, string>,

  propertyType: {
    BUILDING: 'مبنى',
    HOUSE: 'منزل',
    LAND: 'أرض',
    TENT: 'خيمة',
  } satisfies Record<PropertyType, string>,

  unitType: {
    APARTMENT: 'شقة',
    INDEPENDENT_HOUSE: 'منزل مستقل',
    CLINIC: 'عيادة',
    OFFICE: 'مكتب',
    SHOP: 'محل تجاري',
    WAREHOUSE: 'مستودع',
    GARAGE: 'كراج',
    /* Not «أعمدة». The floor is the thing being named — an officer picking
       this from a list of شقة / محل / مستودع is saying «this whole level is
       columns», and the shorter word reads as a material. */
    PILOTIS: 'طابق أعمدة',
    /* «فارغ», not «شاغر». The two are one word apart in Arabic and opposite in
       meaning here: شاغرة is a flat nobody is in (billable, exemptible), فارغ
       is a floor with no flat on it at all. The parenthetical is what stops an
       officer picking this for a floor whose flats happen to be empty. */
    EMPTY_FLOOR: 'طابق فارغ (بلا وحدات)',
  } satisfies Record<UnitType, string>,

  landType: {
    AGRICULTURAL: 'زراعي',
    INDUSTRIAL: 'صناعي',
  } satisfies Record<LandType, string>,

  /** ما القائم فعلاً على العقار. See `STRUCTURE_TYPE`. */
  structureType: {
    RESIDENTIAL_BUILDING: 'مبنى سكني',
    INDEPENDENT_HOUSE: 'منزل مستقل',
    COMMERCIAL_CENTER: 'مجمع تجاري',
    WAREHOUSE_HANGAR: 'مستودع / هنغار',
    MIXED_USE: 'سكني - تجاري',
    TENT_SHELTER: 'تجمّع خيم / مأوى',
    PUBLIC_INSTITUTION: 'منشأة عامة / خدماتية',
  } satisfies Record<StructureType, string>,

  /**
   * الحالة الإنشائية — where the structure is in its own life.
   *
   * «قائم ومستعمل» rather than a bare «قائم»: the distinction that decides
   * whether the units count is whether anybody can be *in* it, and a standing
   * shell with no doors hung is قائم too.
   */
  buildingLifecycle: {
    PERMITTED: 'رخصة صادرة — لم يبدأ البناء',
    UNDER_CONSTRUCTION: 'قيد الإنشاء',
    IN_USE: 'قائم ومستعمل',
    DERELICT: 'قائم ومهجور',
    WAR_DAMAGED_UNINHABITED: 'متضررة من الحرب وغير مسكونة',
    DEMOLISHED: 'مهدوم',
    NOT_REALISED: 'لم يُنفَّذ',
  } satisfies Record<BuildingLifecycle, string>,

  /**
   * حالة المسح — never «تم» or «لم يتم» alone.
   *
   * The distinction the whole census turns on is «غير ممسوحة» (nobody has been)
   * against «زيارة بلا رد» (someone has been, more than once perhaps, and got
   * no answer). Two words apart on a phone screen, and they are the difference
   * between sending an officer and escalating to a notice, so neither is
   * shortened to fit a badge.
   */
  surveyStatus: {
    NOT_SURVEYED: 'غير ممسوحة',
    VISITED_NO_ANSWER: 'زيارة بلا رد',
    PARTIAL: 'بيانات ناقصة',
    COMPLETE: 'مكتملة',
    REFUSED: 'رفض إعطاء البيانات',
    INACCESSIBLE: 'يتعذّر الوصول',
    VACANT_CONFIRMED: 'شاغرة مؤكدة',
    DEMOLISHED: 'مهدومة',
  } satisfies Record<SurveyStatus, string>,

  /** مستوى الضرر — UN-Habitat's five levels, in the wording the Beirut and
   *  Bourj Hammoud assessments used. See `DAMAGE_LEVEL`. */
  damageLevel: {
    NOT_AFFECTED: 'غير متأثر',
    SAFE_MINOR_DAMAGE: 'أضرار طفيفة — آمن',
    RESTRICTED_USE: 'استخدام مقيّد',
    UNSAFE_EVACUATE: 'غير آمن — يستوجب الإخلاء',
    TOTAL_COLLAPSE: 'انهيار كلي',
    UNCLASSIFIED: 'غير مصنّف',
  } satisfies Record<DamageLevel, string>,

  damageSource: {
    FIELD_VISIT: 'كشف ميداني',
    SATELLITE: 'صور جوية / أقمار صناعية',
    SELF_REPORTED: 'إفادة صاحب العلاقة',
    OFFICIAL_REPORT: 'تقرير رسمي',
  } satisfies Record<DamageSource, string>,

  /** لماذا لم تكتمل الزيارة. See `CASE_TYPE` — there is no «ضرر حربي» here. */
  caseType: {
    UNIT_UNREACHABLE: 'مقفلة / لم يتم الرد',
    ACCESS_REFUSED: 'رفض إعطاء البيانات',
    VACANT_UNCONFIRMED: 'شاغرة قيد التحقق',
    OWNERSHIP_DISPUTE: 'نزاع ملكية',
    GENERAL_NOTE: 'ملاحظة عامة',
    STATUS_CONFLICT: 'تعارض في حالة الوحدة',
  } satisfies Record<CaseType, string>,

  /** أين وصلت الحالة. «مجدولة» means a revisit date is already set. */
  caseStatus: {
    OPEN: 'مفتوحة',
    SCHEDULED: 'زيارة مجدولة',
    RESOLVED: 'مُعالجة',
  } satisfies Record<CaseStatus, string>,

  /**
   * صفة الإشغال على الوحدة — the unit-matrix counterpart of `occupancyType`.
   *
   * Worded «صفة» rather than «نوع» because this one is recorded about a person
   * standing in a stairwell, often before that person has a file at all.
   */
  occupancyRole: {
    OWNER: 'مالك',
    TENANT: 'مستأجر',
    FREE_OCCUPANT: 'شاغل بتسامح (بدون بدل)',
  } satisfies Record<OccupancyRole, string>,

  /** Why a spell ended — the three answers «إنهاء الإشغال» asks for. */
  occupancyEndReason: {
    MOVED_OUT: 'خرج من الوحدة',
    OWNERSHIP_TRANSFERRED: 'بيع أو نقل ملكية',
    RECORDED_IN_ERROR: 'سُجِّل بالخطأ',
  } satisfies Record<OccupancyEndReason, string>,

  /** «معفاة من الرسوم» — why a unit is charged nothing. See `FEE_EXEMPTION_REASON`. */
  feeExemptionReason: {
    PLACE_OF_WORSHIP: 'دار عبادة',
    PUBLIC_FACILITY: 'مرفق عام',
    OTHER: 'سبب آخر',
  } satisfies Record<FeeExemptionReason, string>,

  /** المعاملات والإفادات (0092). See `REQUEST_TYPE`. */
  requestType: {
    CLEARANCE: 'براءة ذمة بلدية',
    RESIDENCY: 'إفادة سكن',
    OCCUPANCY: 'إفادة إشغال',
    VACANCY: 'إفادة شغور',
    LEASE_REGISTRATION: 'تسجيل عقد إيجار',
    RENOVATION: 'رخصة ترميم',
    SIGNAGE: 'رخصة لافتة',
    OTHER: 'طلب عام',
  } satisfies Record<RequestType, string>,

  applicantCapacity: {
    OWNER: 'مالك',
    TENANT: 'مستأجر',
    ESTATE_HEIR: 'وريث',
    LEGAL_AGENT: 'وكيل قانوني',
    FREE_OCCUPANT: 'شاغل بلا عقد',
  } satisfies Record<ApplicantCapacity, string>,

  requestStatus: {
    AWAITING_PAYMENT: 'بانتظار تسديد الرسم',
    IN_REVIEW: 'قيد المعالجة',
    READY_FOR_PICKUP: 'جاهزة للاستلام',
    COMPLETED: 'مُنجزة',
    REJECTED: 'مرفوضة',
    CANCELLED: 'مُلغاة',
  } satisfies Record<RequestStatus, string>,

  requestChannel: {
    ONLINE: 'عبر البوابة',
    COUNTER: 'في قلم البلدية',
  } satisfies Record<RequestChannel, string>,

  /** Old debts (0107/0108, docs/old-debts-plan.md). */
  arrearsBatchStatus: {
    DRAFT: 'مسودة',
    SUBMITTED: 'بانتظار الاعتماد',
    APPROVED: 'معتمدة',
    DISCARDED: 'ملغاة',
  } satisfies Record<ArrearsBatchStatus, string>,

  arrearsComponent: {
    PRINCIPAL: 'أصل',
    PENALTY: 'غرامة',
  } satisfies Record<ArrearsComponent, string>,

  arrearsLineDecision: {
    KEEP: 'يُبقى',
    DROP: 'يُسقط',
  } satisfies Record<ArrearsLineDecision, string>,

  /** Provisional until the municipality's accountant gives the list (open-decisions §23.1). */
  arrearsFeeType: {
    RENTAL_VALUE: 'رسم القيمة التأجيرية',
    SEWER_SIDEWALK_MAINTENANCE: 'رسم صيانة المجاري والأرصفة',
    SEWER_SIDEWALK_CONSTRUCTION: 'رسم إنشاء الأرصفة والمجاري',
    CLEANING: 'رسم النظافة',
    OTHER: 'رسم آخر',
    LUMP_SUM: 'رصيد إجمالي',
  } satisfies Record<ArrearsFeeType, string>,

  requestAttachmentType: {
    IDENTITY: 'بطاقة الهوية أو إخراج القيد',
    OWNERSHIP_PROOF: 'سند ملكية',
    LEASE_CONTRACT: 'عقد إيجار',
    POWER_OF_ATTORNEY: 'وكالة قانونية',
    INHERITANCE_PROOF: 'حصر إرث',
    MUKHTAR_STATEMENT: 'إفادة مختار',
    OTHER: 'مستند آخر',
  } satisfies Record<RequestAttachmentType, string>,

  /** What a question on a request form asks (F3). */
  requestFieldType: {
    SHORT_TEXT: 'نص قصير',
    LONG_TEXT: 'نص طويل',
    INTEGER: 'عدد صحيح',
    DECIMAL: 'عدد عشري',
    DATE: 'تاريخ',
    PHONE: 'رقم هاتف',
    DOCUMENT_NUMBER: 'رقم هوية أو وثيقة',
    SINGLE_CHOICE: 'اختيار واحد',
    MULTI_CHOICE: 'اختيارات متعددة',
    YES_NO: 'نعم أو لا',
    FILE: 'ملف (صورة أو PDF)',
  } satisfies Record<RequestFieldType, string>,

  requestPropertyMode: {
    NONE: 'لا يسأل عن عقار',
    OPTIONAL: 'العقار اختياري',
    REQUIRED: 'العقار إلزامي',
  } satisfies Record<RequestPropertyMode, string>,

  requestFormVersionStatus: {
    DRAFT: 'مسودة',
    PUBLISHED: 'منشورة',
  } satisfies Record<RequestFormVersionStatus, string>,

  /** Where a linked field's value comes from on the citizen's file (F4). */
  requestLinkedSource: {
    FIRST_NAME: 'الاسم الأول',
    FATHER_NAME: 'اسم الأب',
    LAST_NAME: 'الشهرة',
    MOTHER_NAME: 'اسم الأم',
    PHONE: 'رقم الهاتف',
    IDENTITY_NUMBER: 'رقم الهوية',
    CIVIL_RECORD_NUMBER: 'رقم السجل',
  } satisfies Record<RequestLinkedSource, string>,

  requestAnswerOrigin: {
    ANSWERED: 'كتبه مقدّم الطلب',
    FROM_FILE: 'مأخوذ من الملف',
  } satisfies Record<RequestAnswerOrigin, string>,

  /** «توزيع الرسم على المالكين» on a flat with several owners. See `OWNER_BILLING_MODE`. */
  ownerBillingMode: {
    EQUAL: 'بالتساوي بين المالكين',
    BY_SHARES: 'حسب الأسهم',
    RESPONSIBLE_OWNER: 'مالك مسؤول يدفع عن الجميع',
  } satisfies Record<OwnerBillingMode, string>,

  /** ما يستند إليه «تأكيد الشغور». See `VACANCY_BASIS`. */
  vacancyBasis: {
    FIELD_INSPECTION: 'معاينة ميدانية — وُجدت خالية',
    OWNER_STATEMENT: 'إفادة المالك',
    NEIGHBOUR_OR_CARETAKER: 'إفادة الجيران أو الناطور',
    DECLARATION_FILED: 'تصريح بالشغور مقدَّم إلى البلدية',
  } satisfies Record<VacancyBasis, string>,

  /** Why a confirmed vacancy was lifted. See `VACANCY_END_REASON`. */
  vacancyEndReason: {
    RECORDED_IN_ERROR: 'سُجِّل بالخطأ — لم تكن شاغرة',
    NO_LONGER_VACANT: 'لم تعد شاغرة',
    RENEWED: 'جُدِّد التأكيد لسنة جديدة',
  } satisfies Record<RecordedVacancyEndReason, string>,

  /**
   * نوع الملف — a household that lives in the town, or somebody who lives
   * elsewhere and owns, rents or runs something here. Asked as a question about
   * *where the person lives*, never about محل القيد. The stored value still says
   * OWNER; see `CITIZEN_RESIDENCE` for why the label, not the value, changed.
   */
  citizenResidence: {
    RESIDENT: 'أسرة مقيمة في البلدة',
    NON_RESIDENT_OWNER: 'غير مقيم في البلدة',
    ESTATE: 'تركة (ورثة المرحوم)',
    INSTITUTION: 'جهة أو وقف',
  } satisfies Record<CitizenResidence, string>,

  documentType: {
    IDENTITY: 'وثيقة الإثبات',
    OWNERSHIP_PROOF: 'سند الملكية',
    RENTAL_CONTRACT: 'عقد الإيجار',
    RESIDENCY_PROOF: 'إثبات الإقامة',
    EXTRA_PHOTO: 'صورة إضافية',
  } satisfies Record<DocumentType, string>,

  /**
   * Where a filed record stands. `REQUIRES_REVIEW` is not a rejection — the
   * citizen is registered and billable; named fields on the record were simply
   * never established, and the reasons are stored with it.
   */
  citizenRecordStatus: {
    PENDING: 'قيد الانتظار',
    REQUIRES_REVIEW: 'يتطلب مراجعة',
  },

  /**
   * Field names as the «غير مؤكَّد» list shows them, keyed by the last segment
   * of a flag path — `properties.2.landlordPhone` reads out as رقم هاتف المالك.
   *
   * Separate from the labels the inputs themselves render because those vary
   * with context (نوع الوثيقة renames رقم الوثيقة; اسم المبنى becomes
   * اسم المبنى/المنزل for a house) and a review list has none of that context
   * to hand. One stable name per field is what someone scanning a queue needs.
   */
  citizenField: {
    firstName: 'الاسم الأول',
    middleName: 'اسم الأب',
    lastName: 'الشهرة',
    motherName: 'اسم الأم وشهرتها',
    possibleDuplicate: 'سجل مشابه موجود',
    gender: 'الجنس',
    bloodType: 'فئة الدم',
    identityDocType: 'نوع وثيقة الإثبات',
    identityDocNumber: 'رقم وثيقة الإثبات',
    civilRecordNumber: 'رقم السجل',
    nationality: 'الجنسية',
    isLebanese: 'الجنسية اللبنانية',
    residencyNumber: 'رقم الإقامة',
    residentStatus: 'صفة الإقامة',
    maritalStatus: 'الحالة الاجتماعية',
    phone: 'رقم الهاتف',
    whatsapp: 'رقم الواتساب',
    residencePlace: 'مكان الإقامة',
    livesAbroad: 'مغترب (يقيم خارج لبنان)',
    localContactName: 'اسم جهة الاتصال المحلية',
    localContactPhone: 'هاتف جهة الاتصال المحلية',
    hasNoPhone: 'لا يملك رقم هاتف',
    contactPhone: 'رقم للتواصل (أحد الأقارب)',
    whatsappSameAsPhone: 'واتساب نفس رقم الهاتف',
    totalRegisteredMembers: 'إجمالي المسجلين في القيد',
    actualHouseholdMembers: 'عدد أفراد الأسرة المقيمين في المنزل (دون المتزوجين)',
    occupancyType: 'نوع الإشغال',
    landlordName: 'اسم المالك',
    landlordPhone: 'رقم هاتف المالك',
    unitStatus: 'حالة الوحدة',
    propertyType: 'نوع العقار',
    neighborhood: 'الحي',
    propertyNumber: 'رقم العقار',
    buildingName: 'اسم المبنى',
    side: 'الجهة',
    landType: 'نوع الأرض',
    tentLocation: 'موقع الخيمة',
    unitArea: 'المساحة',
    shares: 'الأسهم',
    sharedRights: 'حقوق مشتركة',
    units: 'وحدات المبنى',
    /*
      Per-unit flags name these two (`properties.0.units.2.unitType`), and
      without an entry here a flag list fell back to printing the raw path
      segment — «unitType» in the middle of an Arabic sentence.
    */
    unitType: 'نوع الوحدة',
    floor: 'الطابق',
  } as Record<string, string>,
} as const;

export const en = {
  gender: { MALE: 'Male', FEMALE: 'Female' } satisfies Record<Gender, string>,

  featureKey: {
    buildings: 'Building census',
    cadastre: 'Map & zones',
    cases: 'Cases',
    fees: 'Fees & collection',
    arrears: 'Old debts',
    treasury: 'Treasury',
    requests: 'Requests & certificates',
    quality: 'Quality',
    reporting: 'Dashboard & reports',
    news_complaints: 'News & complaints',
  } satisfies Record<FeatureKey, string>,

  tierKey: { basic: 'Basic', standard: 'Standard', full: 'Full' } satisfies Record<TierKey, string>,

  tenantProvisioningStatus: {
    PENDING: 'Waiting to be set up',
    PROVISIONING: 'Being set up',
    READY: 'Ready',
    FAILED: 'Set-up failed',
  } satisfies Record<TenantProvisioningStatus, string>,

  subscriptionPaymentModel: {
    SETUP_AND_RECURRING: 'Setup fee and recurring',
    RECURRING_ONLY: 'Recurring only',
    SETUP_ONLY: 'Setup fee only',
  } satisfies Record<SubscriptionPaymentModel, string>,

  subscriptionCycle: { MONTHLY: 'Monthly', QUARTERLY: 'Quarterly', ANNUAL: 'Annual' } satisfies Record<SubscriptionCycle, string>,

  subscriptionEntryKind: { PAYMENT: 'Payment', REVERSAL: 'Reversal' } satisfies Record<SubscriptionEntryKind, string>,

  subscriptionPaymentMethod: { CASH: 'Cash', WHISH: 'Whish Money' } satisfies Record<SubscriptionPaymentMethod, string>,

  newsArticleStatus: {
    draft: 'Draft',
    scheduled: 'Scheduled',
    published: 'Published',
    archived: 'Archived',
  } satisfies Record<NewsArticleStatus, string>,

  newsPublisherKind: {
    municipality: 'Municipality',
    department: 'Department',
    committee: 'Committee',
    organization: 'Organization',
  } satisfies Record<NewsPublisherKind, string>,

  complaintStage: {
    new: 'New',
    inProgress: 'In progress',
    resolved: 'Resolved',
    rejected: 'Rejected',
  } satisfies Record<ComplaintStage, string>,

  complaintPriority: {
    low: 'Low',
    normal: 'Normal',
    high: 'High',
    urgent: 'Urgent',
  } satisfies Record<ComplaintPriority, string>,

  complaintTone: {
    neutral: 'Neutral',
    info: 'Information',
    warning: 'Warning',
    success: 'Success',
    danger: 'Danger',
  } satisfies Record<ComplaintTone, string>,

  complaintSource: {
    app: "Residents' app",
    dashboard: 'Day3ati dashboard',
    municipalityApp: "Municipality's app",
  } satisfies Record<ComplaintSource, string>,

  complaintEvent: {
    submitted: 'Report sent',
    statusChanged: 'Status changed',
    statusRetired: 'Status retired, report moved to its replacement',
    assigned: 'Assignment',
    categoryChanged: 'Category changed',
    publicReply: 'Reply to the resident',
    internalNote: 'Internal note',
    merged: 'Merge',
    rated: "Resident's rating",
  } satisfies Record<ComplaintEventType, string>,

  bloodType: {
    A_POSITIVE: 'A+',
    A_NEGATIVE: 'A-',
    B_POSITIVE: 'B+',
    B_NEGATIVE: 'B-',
    AB_POSITIVE: 'AB+',
    AB_NEGATIVE: 'AB-',
    O_POSITIVE: 'O+',
    O_NEGATIVE: 'O-',
  } satisfies Record<BloodType, string>,

  feeFrequency: {
    ONCE: 'Once',
    MONTHLY: 'Monthly',
    HALF_YEARLY: 'Semi-Annually',
    ANNUALLY: 'Annually',
  },

  feeTargetType: {
    ALL_CITIZENS: 'All Citizens',
    BUILDING_CATEGORY: 'Property Category',
    INDIVIDUAL_CITIZEN: 'Individual Citizen',
  },

  feeTargetCategory: {
    BUILDING: 'Buildings',
    HOUSE: 'Houses',
    LAND: 'Land',
    TENT: 'Tents',
    APARTMENT: 'Apartments',
    INDEPENDENT_HOUSE: 'Independent Houses',
    CLINIC: 'Clinics',
    OFFICE: 'Offices',
    SHOP: 'Commercial Shops',
    WAREHOUSE: 'Warehouses',
    GARAGE: 'Garages',
  } satisfies Record<FeeTargetCategory, string>,

  feeBasis: {
    FLAT: 'Flat amount per citizen',
    PER_UNIT: 'Rate × number of units',
    PER_AREA: 'Rate × total area (m²)',
    TIERED_AREA: 'By area bracket (bracket table)',
  } satisfies Record<FeeBasis, string>,

  feeBearer: {
    OCCUPANT: 'The occupant',
    OWNER: 'The owner',
  } satisfies Record<FeeBearer, string>,

  feePayerPreset: {
    ACTUAL_OCCUPANT: 'Whoever occupies it',
    OWNER: 'The owner',
    TENANTS_ONLY: 'Tenants only',
    FREE_OCCUPANTS_ONLY: 'Rent-free occupants only',
    VACANT_UNITS: 'Vacant units',
  } satisfies Record<FeePayerPreset, string>,

  feeBearerHint: {
    OCCUPANT:
      'Charged to whoever actually occupies the unit — an owner for what they live in, a tenant for what they rent. A landlord is not charged for units they have let, because the tenant is billed for them; vacant and under-construction units are charged to nobody. Suits waste, rental-value and the annual pavement and sewer maintenance fee (Law 60/1988, Art. 4 and 79).',
    OWNER:
      'Charged to the deed holder for everything they own — occupied, let, vacant or still being built — and not to tenants at all. Suits foundational fees such as the pavement and sewer construction fee (Art. 78) — not the annual maintenance fee, which falls on the occupant.',
  } satisfies Record<FeeBearer, string>,

  paymentStatus: {
    UNPAID: 'Unpaid',
    PENDING_REVIEW: 'Pending Review',
    PAID: 'Paid',
    OVERDUE: 'Overdue',
    CANCELLED: 'Cancelled',
    WRITTEN_OFF: 'Written off',
  },

  feeChargeKind: {
    PERIODIC: 'Period fee',
    SUPPLEMENTARY: 'Supplementary fee',
    DIRECT: 'Direct charge',
    FINE: 'Violation fine',
    LATE_PENALTY: 'Late penalty',
  } satisfies Record<FeeChargeKindValue, string>,

  feeChargeStatus: {
    OPEN: 'Owed',
    PAID: 'Paid',
    CANCELLED: 'Cancelled',
    WRITTEN_OFF: 'Written off',
  } satisfies Record<FeeChargeStatusValue, string>,

  paymentMethod: {
    CASH: 'Cash at Municipality',
    WHISH_MONEY: 'Whish Money Transfer',
    COLLECTOR: 'Via Collector',
  },

  treasuryAccountType: {
    CASH_SAFE: 'Cash safe',
    WHISH_ACCOUNT: 'Whish account',
    BANK_ACCOUNT: 'Bank account',
    COLLECTOR_CUSTODY: 'Collector custody',
    PETTY_CASH: 'Petty cash',
  },

  treasuryEntrySource: {
    OPENING_BALANCE: 'Opening balance',
    CITIZEN_PAYMENT: 'Citizen payment',
    INCOME_VOUCHER: 'Receipt voucher',
    EXPENSE_VOUCHER: 'Payment voucher',
    TRANSFER: 'Transfer',
    ADJUSTMENT: 'Adjustment',
  },

  treasuryDayStatus: {
    OPEN: 'Open',
    CLOSED: 'Closed',
    REOPENED: 'Reopened',
  } satisfies Record<TreasuryDayStatus, string>,

  staffRole: {
    SUPER_ADMIN: 'System Administrator',
    AUDITOR: 'Auditor',
    FIELD_INSPECTOR: 'Field Inspector',
    COLLECTOR: 'Collector',
    ACCOUNTANT: 'Accountant',
    ADMINISTRATIVE_OFFICER: 'Administrative Officer',
    VIEWER: 'View only',
  } satisfies Record<StaffRole, string>,

  residentStatus: {
    REFUGEE: 'Refugee',
    DISPLACED: 'Displaced',
    VILLAGE_RESIDENT: 'Village Resident',
  } satisfies Record<ResidentStatus, string>,

  identityDocType: {
    NATIONAL_ID: 'National ID',
    FAMILY_RECORD: 'Family Record',
    DRIVER_LICENSE: 'Driver License',
    PASSPORT: 'Passport',
  } satisfies Record<IdentityDocType, string>,

  identityDocNumberLabel: {
    NATIONAL_ID: 'National ID Number',
    FAMILY_RECORD: 'Family Record Number',
    DRIVER_LICENSE: 'Driver License Number',
    PASSPORT: 'Passport Number',
  } satisfies Record<IdentityDocType, string>,

  maritalStatus: {
    SINGLE: 'Single',
    MARRIED: 'Married',
    DIVORCED: 'Divorced',
    WIDOWED: 'Widowed',
  } satisfies Record<MaritalStatus, string>,

  occupancyType: {
    OWNER: 'Owner',
    TENANT: 'Tenant',
    FREE_OCCUPANT: 'Free occupant (no rent)',
  } satisfies Record<OccupancyType, string>,

  unitStatus: {
    OWNER_OCCUPIED: 'Owner-occupied',
    RENTED: 'Rented out',
    FREE_OCCUPIED: 'Occupied rent-free',
    SEASONAL: 'Seasonal home — owners live elsewhere',
    VACANT: 'Vacant',
    UNDER_CONSTRUCTION: 'Under construction',
  } satisfies Record<UnitStatus, string>,

  propertyType: {
    BUILDING: 'Building',
    HOUSE: 'House',
    LAND: 'Land',
    TENT: 'Tent',
  } satisfies Record<PropertyType, string>,

  unitType: {
    APARTMENT: 'Apartment',
    INDEPENDENT_HOUSE: 'Independent House',
    CLINIC: 'Clinic',
    OFFICE: 'Office',
    SHOP: 'Commercial Shop',
    WAREHOUSE: 'Warehouse',
    GARAGE: 'Garage',
    PILOTIS: 'Pilotis (columns floor)',
    EMPTY_FLOOR: 'Empty floor (no units)',
  } satisfies Record<UnitType, string>,

  landType: {
    AGRICULTURAL: 'Agricultural',
    INDUSTRIAL: 'Industrial',
  } satisfies Record<LandType, string>,

  structureType: {
    RESIDENTIAL_BUILDING: 'Residential Building',
    INDEPENDENT_HOUSE: 'Independent House',
    COMMERCIAL_CENTER: 'Commercial Centre',
    WAREHOUSE_HANGAR: 'Warehouse / Hangar',
    MIXED_USE: 'Mixed Use',
    TENT_SHELTER: 'Tent Settlement / Shelter',
    PUBLIC_INSTITUTION: 'Public or Service Facility',
  } satisfies Record<StructureType, string>,

  buildingLifecycle: {
    PERMITTED: 'Permitted — Not Started',
    UNDER_CONSTRUCTION: 'Under Construction',
    IN_USE: 'Standing — In Use',
    DERELICT: 'Standing — Abandoned',
    WAR_DAMAGED_UNINHABITED: 'War-Damaged — Uninhabited',
    DEMOLISHED: 'Demolished',
    NOT_REALISED: 'Never Built',
  } satisfies Record<BuildingLifecycle, string>,

  surveyStatus: {
    NOT_SURVEYED: 'Not Surveyed',
    VISITED_NO_ANSWER: 'Visited — No Answer',
    PARTIAL: 'Incomplete Data',
    COMPLETE: 'Complete',
    REFUSED: 'Access Refused',
    INACCESSIBLE: 'Inaccessible',
    VACANT_CONFIRMED: 'Confirmed Vacant',
    DEMOLISHED: 'Demolished',
  } satisfies Record<SurveyStatus, string>,

  damageLevel: {
    NOT_AFFECTED: 'Not Affected',
    SAFE_MINOR_DAMAGE: 'Safe — Minor Damage',
    RESTRICTED_USE: 'Restricted Use',
    UNSAFE_EVACUATE: 'Unsafe — Evacuate',
    TOTAL_COLLAPSE: 'Total Collapse',
    UNCLASSIFIED: 'Unclassified',
  } satisfies Record<DamageLevel, string>,

  damageSource: {
    FIELD_VISIT: 'Field Visit',
    SATELLITE: 'Aerial / Satellite Imagery',
    SELF_REPORTED: 'Self-Reported',
    OFFICIAL_REPORT: 'Official Report',
  } satisfies Record<DamageSource, string>,

  caseType: {
    UNIT_UNREACHABLE: 'Locked / No Answer',
    ACCESS_REFUSED: 'Access Refused',
    VACANT_UNCONFIRMED: 'Vacancy Unconfirmed',
    OWNERSHIP_DISPUTE: 'Ownership Dispute',
    GENERAL_NOTE: 'General Note',
    STATUS_CONFLICT: 'Unit status conflict',
  } satisfies Record<CaseType, string>,

  caseStatus: {
    OPEN: 'Open',
    SCHEDULED: 'Revisit Scheduled',
    RESOLVED: 'Resolved',
  } satisfies Record<CaseStatus, string>,

  occupancyRole: {
    OWNER: 'Owner',
    TENANT: 'Tenant',
    FREE_OCCUPANT: 'Free occupant (no rent)',
  } satisfies Record<OccupancyRole, string>,

  occupancyEndReason: {
    MOVED_OUT: 'Moved out',
    OWNERSHIP_TRANSFERRED: 'Sold or ownership transferred',
    RECORDED_IN_ERROR: 'Recorded in error',
  } satisfies Record<OccupancyEndReason, string>,

  feeExemptionReason: {
    PLACE_OF_WORSHIP: 'Place of worship',
    PUBLIC_FACILITY: 'Public facility',
    OTHER: 'Other reason',
  } satisfies Record<FeeExemptionReason, string>,

  requestType: {
    CLEARANCE: 'Municipal clearance',
    RESIDENCY: 'Residence certificate',
    OCCUPANCY: 'Occupancy certificate',
    VACANCY: 'Vacancy certificate',
    LEASE_REGISTRATION: 'Lease registration',
    RENOVATION: 'Renovation permit',
    SIGNAGE: 'Sign permit',
    OTHER: 'General request',
  } satisfies Record<RequestType, string>,

  applicantCapacity: {
    OWNER: 'Owner',
    TENANT: 'Tenant',
    ESTATE_HEIR: 'Heir',
    LEGAL_AGENT: 'Legal agent',
    FREE_OCCUPANT: 'Occupant without a lease',
  } satisfies Record<ApplicantCapacity, string>,

  requestStatus: {
    AWAITING_PAYMENT: 'Awaiting the fee',
    IN_REVIEW: 'In review',
    READY_FOR_PICKUP: 'Ready for pickup',
    COMPLETED: 'Completed',
    REJECTED: 'Rejected',
    CANCELLED: 'Cancelled',
  } satisfies Record<RequestStatus, string>,

  requestChannel: {
    ONLINE: 'Online',
    COUNTER: 'At the counter',
  } satisfies Record<RequestChannel, string>,

  arrearsBatchStatus: {
    DRAFT: 'Draft',
    SUBMITTED: 'Awaiting approval',
    APPROVED: 'Approved',
    DISCARDED: 'Discarded',
  } satisfies Record<ArrearsBatchStatus, string>,

  arrearsComponent: {
    PRINCIPAL: 'Principal',
    PENALTY: 'Penalty',
  } satisfies Record<ArrearsComponent, string>,

  arrearsLineDecision: {
    KEEP: 'Keep',
    DROP: 'Drop',
  } satisfies Record<ArrearsLineDecision, string>,

  arrearsFeeType: {
    RENTAL_VALUE: 'Rental value fee',
    SEWER_SIDEWALK_MAINTENANCE: 'Sewer and pavement maintenance fee',
    SEWER_SIDEWALK_CONSTRUCTION: 'Sewer and pavement construction fee',
    CLEANING: 'Cleaning fee',
    OTHER: 'Other fee',
    LUMP_SUM: 'Lump sum',
  } satisfies Record<ArrearsFeeType, string>,

  requestAttachmentType: {
    IDENTITY: 'Identity card or civil record',
    OWNERSHIP_PROOF: 'Title deed',
    LEASE_CONTRACT: 'Lease contract',
    POWER_OF_ATTORNEY: 'Power of attorney',
    INHERITANCE_PROOF: 'Inheritance record',
    MUKHTAR_STATEMENT: "Mukhtar's statement",
    OTHER: 'Other document',
  } satisfies Record<RequestAttachmentType, string>,

  requestFieldType: {
    SHORT_TEXT: 'Short text',
    LONG_TEXT: 'Long text',
    INTEGER: 'Whole number',
    DECIMAL: 'Decimal number',
    DATE: 'Date',
    PHONE: 'Phone number',
    DOCUMENT_NUMBER: 'ID or document number',
    SINGLE_CHOICE: 'Single choice',
    MULTI_CHOICE: 'Multiple choice',
    YES_NO: 'Yes or no',
    FILE: 'File (image or PDF)',
  } satisfies Record<RequestFieldType, string>,

  requestPropertyMode: {
    NONE: 'Does not ask for a property',
    OPTIONAL: 'Property is optional',
    REQUIRED: 'Property is required',
  } satisfies Record<RequestPropertyMode, string>,

  requestFormVersionStatus: {
    DRAFT: 'Draft',
    PUBLISHED: 'Published',
  } satisfies Record<RequestFormVersionStatus, string>,

  requestLinkedSource: {
    FIRST_NAME: 'First name',
    FATHER_NAME: "Father's name",
    LAST_NAME: 'Family name',
    MOTHER_NAME: "Mother's name",
    PHONE: 'Phone number',
    IDENTITY_NUMBER: 'ID number',
    CIVIL_RECORD_NUMBER: 'Civil record number',
  } satisfies Record<RequestLinkedSource, string>,

  requestAnswerOrigin: {
    ANSWERED: 'Typed by the applicant',
    FROM_FILE: 'Taken from the file',
  } satisfies Record<RequestAnswerOrigin, string>,

  ownerBillingMode: {
    EQUAL: 'Split equally between the owners',
    BY_SHARES: 'By shares',
    RESPONSIBLE_OWNER: 'One responsible owner pays for all',
  } satisfies Record<OwnerBillingMode, string>,

  vacancyBasis: {
    FIELD_INSPECTION: 'Field inspection — found empty',
    OWNER_STATEMENT: 'The owner says so',
    NEIGHBOUR_OR_CARETAKER: 'A neighbour or caretaker says so',
    DECLARATION_FILED: 'Vacancy declaration filed with the municipality',
  } satisfies Record<VacancyBasis, string>,

  vacancyEndReason: {
    RECORDED_IN_ERROR: 'Recorded in error — it was not vacant',
    NO_LONGER_VACANT: 'No longer vacant',
    RENEWED: 'Confirmed again for a new year',
  } satisfies Record<RecordedVacancyEndReason, string>,

  citizenResidence: {
    RESIDENT: 'Household living in the town',
    NON_RESIDENT_OWNER: 'Lives outside the town',
    ESTATE: 'Estate (heirs of the late)',
    INSTITUTION: 'Institution or waqf',
  } satisfies Record<CitizenResidence, string>,

  documentType: {
    IDENTITY: 'Identity Document',
    OWNERSHIP_PROOF: 'Proof of Ownership',
    RENTAL_CONTRACT: 'Rental Agreement',
    RESIDENCY_PROOF: 'Residency Verification',
    EXTRA_PHOTO: 'Additional Photograph',
  } satisfies Record<DocumentType, string>,

  citizenRecordStatus: {
    PENDING: 'Pending',
    REQUIRES_REVIEW: 'Requires Review',
  },

  citizenField: {
    firstName: 'First Name',
    middleName: "Father's Name",
    lastName: 'Last Name',
    motherName: "Mother's Full Name",
    possibleDuplicate: 'Possible existing record',
    gender: 'Gender',
    bloodType: 'Blood Type',
    identityDocType: 'ID Document Type',
    identityDocNumber: 'ID Document Number',
    civilRecordNumber: 'Civil Record (Sijil) No.',
    nationality: 'Nationality',
    isLebanese: 'Lebanese Nationality',
    residencyNumber: 'Residency Permit No.',
    residentStatus: 'Residency Status',
    maritalStatus: 'Marital Status',
    phone: 'Phone Number',
    whatsapp: 'WhatsApp Number',
    residencePlace: 'Place of Residence',
    livesAbroad: 'Lives outside Lebanon',
    localContactName: 'Local Contact Name',
    localContactPhone: 'Local Contact Phone',
    hasNoPhone: 'Has no phone of their own',
    contactPhone: 'Contact number (a relative)',
    whatsappSameAsPhone: 'WhatsApp Same As Phone',
    totalRegisteredMembers: 'Total Registered (Civil Record)',
    actualHouseholdMembers: 'Family Members Living in House (excl. married)',
    occupancyType: 'Occupancy Type',
    landlordName: 'Landlord Name',
    landlordPhone: 'Landlord Phone',
    unitStatus: 'Unit Status',
    propertyType: 'Property Type',
    neighborhood: 'Neighborhood',
    propertyNumber: 'Property Number',
    buildingName: 'Building Name',
    side: 'Side / Orientation',
    landType: 'Land Type',
    tentLocation: 'Tent Location',
    unitArea: 'Area',
    shares: 'Shares',
    sharedRights: 'Shared Rights',
    units: 'Building Units',
    unitType: 'Unit Type',
    floor: 'Floor',
  } as Record<string, string>,
} as const;

export function getLabels(locale: string = 'ar') {
  return locale === 'en' ? en : ar;
}
