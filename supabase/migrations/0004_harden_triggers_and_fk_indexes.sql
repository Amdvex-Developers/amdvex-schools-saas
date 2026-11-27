-- ============================================================================
-- Amdvex School SaaS — Harden Trigger Execution Privileges & Add FK Indexes
-- PostgreSQL / Supabase Migration 0004
-- ============================================================================

-- Restrict internal trigger functions from direct Data API (anon/authenticated) RPC calls
REVOKE ALL ON FUNCTION public.guard_profile_privilege_escalation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_tenant_billing_fields() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

-- Add covering single-column / leading-column FK indexes for cascading deletes & joins
CREATE INDEX IF NOT EXISTS admission_inquiries_converted_student_idx
  ON public.admission_inquiries (converted_student_id) WHERE converted_student_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS attendance_records_student_fk_idx
  ON public.attendance_records (student_id);
CREATE INDEX IF NOT EXISTS attendance_sessions_academic_year_idx
  ON public.attendance_sessions (academic_year_id) WHERE academic_year_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS attendance_sessions_class_idx
  ON public.attendance_sessions (class_id);
CREATE INDEX IF NOT EXISTS attendance_sessions_section_idx
  ON public.attendance_sessions (section_id);
CREATE INDEX IF NOT EXISTS class_subjects_class_fk_idx
  ON public.class_subjects (class_id);
CREATE INDEX IF NOT EXISTS class_subjects_subject_fk_idx
  ON public.class_subjects (subject_id);
CREATE INDEX IF NOT EXISTS exam_date_sheet_class_fk_idx
  ON public.exam_date_sheet_entries (class_id);
CREATE INDEX IF NOT EXISTS exam_date_sheet_term_fk_idx
  ON public.exam_date_sheet_entries (exam_term_id);
CREATE INDEX IF NOT EXISTS exam_date_sheet_subject_fk_idx
  ON public.exam_date_sheet_entries (subject_id);
CREATE INDEX IF NOT EXISTS exam_marks_class_fk_idx
  ON public.exam_marks (class_id);
CREATE INDEX IF NOT EXISTS exam_marks_term_fk_idx
  ON public.exam_marks (exam_term_id);
CREATE INDEX IF NOT EXISTS exam_marks_student_fk_idx
  ON public.exam_marks (student_id);
CREATE INDEX IF NOT EXISTS exam_marks_subject_fk_idx
  ON public.exam_marks (subject_id);
CREATE INDEX IF NOT EXISTS exam_result_summaries_class_fk_idx
  ON public.exam_result_summaries (class_id);
CREATE INDEX IF NOT EXISTS exam_result_summaries_term_fk_idx
  ON public.exam_result_summaries (exam_term_id);
CREATE INDEX IF NOT EXISTS exam_result_summaries_section_fk_idx
  ON public.exam_result_summaries (section_id) WHERE section_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS exam_result_summaries_student_fk_idx
  ON public.exam_result_summaries (student_id);
CREATE INDEX IF NOT EXISTS exam_terms_academic_year_fk_idx
  ON public.exam_terms (academic_year_id);
CREATE INDEX IF NOT EXISTS exam_terms_grading_scale_fk_idx
  ON public.exam_terms (grading_scale_id) WHERE grading_scale_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS fee_payments_student_fk_idx
  ON public.fee_payments (student_id);
CREATE INDEX IF NOT EXISTS fee_payments_voucher_fk_idx
  ON public.fee_payments (voucher_id);
CREATE INDEX IF NOT EXISTS fee_structures_academic_year_fk_idx
  ON public.fee_structures (academic_year_id);
CREATE INDEX IF NOT EXISTS fee_structures_class_fk_idx
  ON public.fee_structures (class_id);
CREATE INDEX IF NOT EXISTS fee_structures_fee_head_fk_idx
  ON public.fee_structures (fee_head_id);
CREATE INDEX IF NOT EXISTS fee_voucher_items_fee_head_fk_idx
  ON public.fee_voucher_items (fee_head_id) WHERE fee_head_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS fee_voucher_items_voucher_fk_idx
  ON public.fee_voucher_items (voucher_id);
CREATE INDEX IF NOT EXISTS fee_vouchers_academic_year_fk_idx
  ON public.fee_vouchers (academic_year_id) WHERE academic_year_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS fee_vouchers_family_fk_idx
  ON public.fee_vouchers (family_id);
CREATE INDEX IF NOT EXISTS fee_vouchers_student_fk_idx
  ON public.fee_vouchers (student_id);
CREATE INDEX IF NOT EXISTS sections_class_fk_idx
  ON public.sections (class_id);
CREATE INDEX IF NOT EXISTS student_certificates_student_fk_idx
  ON public.student_certificates (student_id);
CREATE INDEX IF NOT EXISTS student_lifecycle_academic_year_fk_idx
  ON public.student_lifecycle_events (academic_year_id) WHERE academic_year_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS student_lifecycle_from_class_fk_idx
  ON public.student_lifecycle_events (from_class_id) WHERE from_class_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS student_lifecycle_to_class_fk_idx
  ON public.student_lifecycle_events (to_class_id) WHERE to_class_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS student_lifecycle_from_section_fk_idx
  ON public.student_lifecycle_events (from_section_id) WHERE from_section_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS student_lifecycle_to_section_fk_idx
  ON public.student_lifecycle_events (to_section_id) WHERE to_section_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS student_lifecycle_student_fk_idx
  ON public.student_lifecycle_events (student_id);
CREATE INDEX IF NOT EXISTS student_scholarships_fee_head_fk_idx
  ON public.student_scholarships (applies_to_fee_head_id) WHERE applies_to_fee_head_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS student_scholarships_student_fk_idx
  ON public.student_scholarships (student_id);
CREATE INDEX IF NOT EXISTS students_class_fk_idx
  ON public.students (class_id);
CREATE INDEX IF NOT EXISTS students_family_fk_idx
  ON public.students (family_id);
CREATE INDEX IF NOT EXISTS students_section_fk_idx
  ON public.students (section_id) WHERE section_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS timetable_slots_academic_year_fk_idx
  ON public.timetable_slots (academic_year_id);
CREATE INDEX IF NOT EXISTS timetable_slots_class_fk_idx
  ON public.timetable_slots (class_id);
CREATE INDEX IF NOT EXISTS timetable_slots_section_fk_idx
  ON public.timetable_slots (section_id);
CREATE INDEX IF NOT EXISTS timetable_slots_subject_fk_idx
  ON public.timetable_slots (subject_id);
CREATE INDEX IF NOT EXISTS timetable_slots_teacher_fk_idx
  ON public.timetable_slots (teacher_user_id) WHERE teacher_user_id IS NOT NULL;

