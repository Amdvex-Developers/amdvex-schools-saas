// ============================================================================
// Amdvex School SaaS — Core Database Domain Types
// Mirrors supabase/migrations/0001_initial_schema.sql
// ============================================================================

export type TenantStatus =
  | "trial"
  | "active"
  | "past_due"
  | "suspended"
  | "cancelled";

export type BillingCycle = "monthly" | "quarterly" | "annual";

export type AppRole =
  | "super_admin"
  | "broker"
  | "school_admin"
  | "accountant"
  | "teacher"
  | "parent";

export type SchoolRole = Exclude<AppRole, "super_admin" | "broker">;

export type BrokerStatus = "active" | "suspended";

export type BrokerLeadStatus = "pending_review" | "registered" | "rejected";

export type ShiftType = "morning" | "evening";

export type NotificationChannel = "sms" | "whatsapp";

export type GenderType = "male" | "female" | "other";

export type InquiryStatus =
  | "new"
  | "entry_test_scheduled"
  | "entry_test_passed"
  | "entry_test_failed"
  | "converted"
  | "rejected";

export type StudentStatus =
  | "active"
  | "promoted"
  | "graduated"
  | "left"
  | "expelled";

export type LifecycleEventType =
  | "admitted"
  | "promoted"
  | "transferred"
  | "warning"
  | "slc_issued"
  | "character_cert_issued"
  | "bonafide_issued"
  | "left";

export type CertificateType = "slc" | "character" | "bonafide";

export type FeeFrequency = "monthly" | "annual" | "one_time" | "exam";

export type VoucherStatus =
  | "unpaid"
  | "partial"
  | "paid"
  | "overdue"
  | "cancelled";

export type PaymentMethod =
  | "cash"
  | "jazzcash"
  | "easypaisa"
  | "bank_transfer";

export type PaymentStatus = "pending" | "verified" | "failed" | "reversed";

export type PaymentGatewayProvider = "jazzcash" | "easypaisa";

export type AttendanceStatus = "present" | "absent" | "late" | "leave";

export type ExamTermType = "monthly" | "mid_term" | "final" | "custom";

export type NotificationEvent =
  | "student_absent"
  | "absent_alert"
  | "fee_challan_generated"
  | "fee_paid_receipt"
  | "fee_defaulter_reminder"
  | "exam_results_published"
  | "student_birthday"
  | "bulk_announcement";

export type NotificationStatus = "queued" | "sent" | "delivered" | "failed";

export type WhatsAppProviderMode =
  | "qr_gateway"
  | "meta_cloud_api"
  | "custom_gateway"
  | "platform_managed";

export type WhatsAppProviderType = "qr_gateway" | "cloud_api";

export type WhatsAppConnectionStatus =
  | "initializing"
  | "qr_ready"
  | "connected"
  | "disconnected";

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthly_price_pkr: number;
  max_students: number;
  max_staff: number;
  monthly_sms_quota: number;
  monthly_whatsapp_quota: number;
  features: Record<string, boolean>;
  is_active: boolean;
  sort_order: number;
}

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  registration_no: string | null;
  emis_code: string | null;
  city: string;
  province: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  logo_url: string | null;
  primary_color: string;
  shifts_enabled: ShiftType[];
  status: TenantStatus;
  subscription_plan_id: string | null;
  subscription_starts_at: string;
  subscription_ends_at: string;
  trial_ends_at: string | null;
  max_students_override: number | null;
  sms_credits_balance: number;
  whatsapp_credits_balance: number;
  suspension_reason: string | null;
  referred_by_broker_id?: string | null;
  referral_code_used?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Broker {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  cnic: string | null;
  city: string;
  referral_code: string;
  commission_percent: number;
  status: BrokerStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BrokerLead {
  id: string;
  broker_id: string;
  school_name: string;
  city: string;
  principal_name: string;
  principal_phone: string;
  approx_students: number | null;
  notes: string | null;
  status: BrokerLeadStatus;
  converted_tenant_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface BrokerReferredSchoolStatus {
  id: string;
  school_name: string;
  city: string;
  plan_name: string;
  status: TenantStatus;
  referral_code_used: string | null;
  created_at: string;
}

export interface PublicTenantBranding {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  city: string;
  province: string;
  logo_url: string | null;
  primary_color: string;
  status: TenantStatus;
  subscription_ends_at: string;
}

export interface CreditAllocation {
  id: string;
  tenant_id: string;
  channel: NotificationChannel;
  credits_delta: number;
  balance_after: number;
  reason: string;
  allocated_by: string | null;
  created_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  cnic: string | null;
  avatar_url: string | null;
  is_super_admin: boolean;
  role?: AppRole | null;
  default_tenant_id: string | null;
}

export interface TenantMembership {
  id: string;
  tenant_id: string;
  user_id: string;
  role: SchoolRole;
  is_active: boolean;
  employee_code: string | null;
  designation: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AcademicYear {
  id: string;
  tenant_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  created_at: string;
}

export interface SchoolClass {
  id: string;
  tenant_id: string;
  name: string;
  level_order: number;
  default_monthly_fee_pkr: number;
  created_at: string;
}

export interface SchoolSection {
  id: string;
  tenant_id: string;
  class_id: string;
  name: string;
  shift: ShiftType;
  capacity: number;
  class_teacher_user_id: string | null;
  created_at: string;
}

export interface Subject {
  id: string;
  tenant_id: string;
  name: string;
  code: string | null;
  created_at: string;
}

export interface ClassSubject {
  id: string;
  tenant_id: string;
  class_id: string;
  subject_id: string;
  total_marks: number;
  passing_marks: number;
  teacher_user_id: string | null;
  created_at: string;
}

export interface StaffMemberView {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  cnic: string | null;
  role: SchoolRole;
  isActive: boolean;
  employeeCode: string | null;
  designation: string | null;
  createdAt: string;
}

export interface Family {
  id: string;
  tenant_id: string;
  family_code: string;
  father_name: string;
  father_cnic: string;
  father_phone: string;
  mother_name: string | null;
  mother_cnic: string | null;
  mother_phone: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  parent_user_id: string | null;
  sibling_discount_percent: number;
  created_at: string;
  updated_at: string;
}

export interface AdmissionInquiry {
  id: string;
  tenant_id: string;
  inquiry_no: string;
  student_name: string;
  father_name: string;
  father_cnic: string | null;
  father_phone: string;
  date_of_birth: string | null;
  gender: GenderType | null;
  desired_class_id: string | null;
  preferred_shift: ShiftType;
  previous_school: string | null;
  entry_test_date: string | null;
  entry_test_total_marks: number | null;
  entry_test_obtained_marks: number | null;
  entry_test_remarks: string | null;
  status: InquiryStatus;
  converted_student_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Student {
  id: string;
  tenant_id: string;
  family_id: string;
  admission_no: string;
  roll_no: string | null;
  full_name: string;
  date_of_birth: string;
  gender: GenderType;
  b_form_no: string | null;
  photo_r2_key: string | null;
  academic_year_id: string | null;
  class_id: string;
  section_id: string | null;
  shift: ShiftType;
  admission_date: string;
  status: StudentStatus;
  blood_group: string | null;
  medical_notes: string | null;
  address: string | null;
  sibling_order: number;
  created_at: string;
  updated_at: string;
}

export interface StudentLifecycleEvent {
  id: string;
  tenant_id: string;
  student_id: string;
  event_type: LifecycleEventType;
  from_class_id: string | null;
  to_class_id: string | null;
  from_section_id: string | null;
  to_section_id: string | null;
  academic_year_id: string | null;
  description: string;
  metadata: Record<string, unknown>;
  performed_by: string | null;
  occurred_at: string;
}

export interface StudentCertificate {
  id: string;
  tenant_id: string;
  student_id: string;
  certificate_type: CertificateType;
  certificate_no: string;
  verification_token: string;
  issue_date: string;
  last_class_name: string | null;
  conduct_rating: string | null;
  remarks: string | null;
  pdf_r2_key: string | null;
  issued_by: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface FeeHead {
  id: string;
  tenant_id: string;
  name: string;
  frequency: FeeFrequency;
  is_refundable: boolean;
  is_active: boolean;
  created_at: string;
}

export interface FeeStructure {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  class_id: string;
  fee_head_id: string;
  amount_pkr: number;
  due_day_of_month: number;
  late_fee_pkr: number;
  is_active: boolean;
  created_at: string;
}

export interface StudentScholarship {
  id: string;
  tenant_id: string;
  student_id: string;
  title: string;
  discount_mode: "percent" | "fixed_pkr";
  discount_value: number;
  applies_to_fee_head_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface FeeVoucher {
  id: string;
  tenant_id: string;
  student_id: string;
  family_id: string;
  academic_year_id: string | null;
  challan_no: string;
  barcode_value: string;
  billing_month: string;
  issue_date: string;
  due_date: string;
  subtotal_pkr: number;
  discount_pkr: number;
  arrears_pkr: number;
  late_fee_pkr: number;
  write_off_pkr: number;
  total_payable_pkr: number;
  paid_amount_pkr: number;
  status: VoucherStatus;
  pdf_r2_key: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface FeeVoucherItem {
  id: string;
  tenant_id: string;
  voucher_id: string;
  fee_head_id: string | null;
  description: string;
  amount_pkr: number;
}

export interface FeePayment {
  id: string;
  tenant_id: string;
  voucher_id: string;
  student_id: string;
  receipt_no: string;
  amount_pkr: number;
  payment_method: PaymentMethod;
  status: PaymentStatus;
  gateway_txn_ref: string | null;
  gateway_response_code: string | null;
  gateway_raw_payload: Record<string, unknown> | null;
  collected_by: string | null;
  paid_at: string;
  created_at: string;
}

export interface PaymentGatewayConfig {
  id: string;
  tenant_id: string;
  provider: PaymentGatewayProvider;
  is_enabled: boolean;
  is_sandbox: boolean;
  merchant_id: string | null;
  store_id: string | null;
  encrypted_password: string | null;
  encrypted_integrity_salt: string | null;
  webhook_secret: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface PaymentWebhookLog {
  id: string;
  tenant_id: string;
  provider: PaymentGatewayProvider;
  gateway_txn_ref: string | null;
  signature_valid: boolean;
  payload: Record<string, unknown>;
  processing_status: string;
  error_message: string | null;
  received_at: string;
}

export interface AttendanceSession {
  id: string;
  tenant_id: string;
  academic_year_id: string | null;
  class_id: string;
  section_id: string;
  shift: ShiftType;
  attendance_date: string;
  marked_by: string | null;
  submitted_at: string;
}

export interface AttendanceRecord {
  id: string;
  tenant_id: string;
  session_id: string;
  student_id: string;
  attendance_date: string;
  shift: ShiftType;
  status: AttendanceStatus;
  leave_reason: string | null;
  parent_notified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TimetableSlot {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string;
  shift: ShiftType;
  day_of_week: number;
  period_number: number;
  start_time: string;
  end_time: string;
  subject_id: string;
  teacher_user_id: string | null;
  room_label: string | null;
  created_at: string;
}

export interface GradingRule {
  minPercent: number;
  grade: string;
  remarks?: string;
}

export interface GradingScale {
  id: string;
  tenant_id: string;
  name: string;
  is_default: boolean;
  rules: GradingRule[];
  created_at: string;
}

export interface ExamTerm {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  name: string;
  term_type: ExamTermType;
  weightage_percent: number;
  grading_scale_id: string | null;
  start_date: string | null;
  end_date: string | null;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
}

export interface ExamDateSheetEntry {
  id: string;
  tenant_id: string;
  exam_term_id: string;
  class_id: string;
  subject_id: string;
  exam_date: string;
  shift: ShiftType;
  start_time: string;
  end_time: string;
  total_marks: number;
  passing_marks: number;
  room_label: string | null;
}

export interface ExamMark {
  id: string;
  tenant_id: string;
  exam_term_id: string;
  student_id: string;
  class_id: string;
  subject_id: string;
  max_marks: number;
  obtained_marks: number | null;
  is_absent: boolean;
  remarks: string | null;
  entered_by: string | null;
  updated_at: string;
}

export interface ExamResultSummary {
  id: string;
  tenant_id: string;
  exam_term_id: string;
  student_id: string;
  class_id: string;
  section_id: string | null;
  total_marks: number;
  obtained_marks: number;
  percentage: number;
  grade: string;
  class_position: number | null;
  attendance_percentage: number | null;
  teacher_narrative_remarks: string | null;
  result_card_r2_key: string | null;
  generated_at: string;
}

export interface NotificationTemplate {
  id: string;
  tenant_id: string;
  event_type: NotificationEvent;
  channel: NotificationChannel;
  name: string;
  body_template: string;
  is_active: boolean;
  updated_at: string;
}

export interface NotificationLog {
  id: string;
  tenant_id: string;
  event_type: NotificationEvent;
  channel: NotificationChannel;
  recipient_phone: string;
  recipient_name: string | null;
  student_id: string | null;
  attendance_date?: string | null;
  rendered_body: string;
  status: NotificationStatus;
  provider_message_id: string | null;
  credits_used: number;
  error_message: string | null;
  sent_by: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  tenant_id: string | null;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface TenantWhatsAppConfig {
  id: string;
  tenant_id: string;
  provider_mode: WhatsAppProviderMode;
  provider_type?: WhatsAppProviderType;
  connection_status?: WhatsAppConnectionStatus;
  connected_phone?: string | null;
  connected_name?: string | null;
  whatsapp_phone_number: string | null;
  meta_phone_number_id: string | null;
  meta_waba_id: string | null;
  custom_gateway_url: string | null;
  encrypted_access_token: string | null;
  token_last4: string | null;
  auto_send_enabled: boolean;
  auto_on_absent: boolean;
  auto_absent_enabled?: boolean;
  absent_template?: string | null;
  auto_on_challan: boolean;
  auto_on_receipt: boolean;
  auto_on_exam_publish: boolean;
  auto_on_birthday: boolean;
  verified_at: string | null;
  last_test_status: string | null;
  last_test_error: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TenantWhatsAppSafeView {
  providerMode: WhatsAppProviderMode;
  providerType: WhatsAppProviderType;
  connectionStatus: WhatsAppConnectionStatus;
  connectedPhone: string | null;
  connectedName: string | null;
  whatsappPhoneNumber: string | null;
  metaPhoneNumberId: string | null;
  metaWabaId: string | null;
  customGatewayUrl: string | null;
  hasAccessToken: boolean;
  tokenLast4: string | null;
  autoSendEnabled: boolean;
  autoOnAbsent: boolean;
  autoAbsentEnabled: boolean;
  absentTemplate: string;
  autoOnChallan: boolean;
  autoOnReceipt: boolean;
  autoOnExamPublish: boolean;
  autoOnBirthday: boolean;
  verifiedAt: string | null;
  lastTestStatus: string | null;
  lastTestError: string | null;
}
