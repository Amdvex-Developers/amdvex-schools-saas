"use client";

import { useMemo, useState } from "react";
import { Users } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { FamilySummaryWithSiblings } from "@/lib/admissions/queries";
import {
  computeSuggestedSiblingDiscount,
  findMatchingFamily,
} from "@/lib/admissions/schemas";
import { normalizeCnic, SHIFT_LABELS } from "@/lib/pk-format";
import type {
  AcademicYear,
  GenderType,
  SchoolClass,
  SchoolSection,
  ShiftType,
} from "@/types/database";

export interface AdmissionFieldDefaults {
  studentName?: string;
  dateOfBirth?: string;
  gender?: GenderType | null;
  classId?: string | null;
  shift?: ShiftType;
  fatherName?: string;
  fatherCnic?: string | null;
  fatherPhone?: string;
  address?: string;
  city?: string;
}

export function AdmitStudentFormFields({
  idPrefix,
  families,
  classes,
  sections,
  years,
  shiftsEnabled,
  schoolCity,
  serviceRoleConfigured,
  defaults,
}: {
  idPrefix: string;
  families: FamilySummaryWithSiblings[];
  classes: SchoolClass[];
  sections: SchoolSection[];
  years: AcademicYear[];
  shiftsEnabled: ShiftType[];
  schoolCity: string;
  serviceRoleConfigured: boolean;
  defaults?: AdmissionFieldDefaults;
}) {
  const initialCnic = defaults?.fatherCnic
    ? normalizeCnic(defaults.fatherCnic)
    : "";
  const initialPhone = defaults?.fatherPhone ?? "";
  const initialMatch = useMemo(() => {
    const m = findMatchingFamily(families, initialCnic, initialPhone);
    return m ? families.find((f) => f.id === m.id) ?? null : null;
  }, [families, initialCnic, initialPhone]);

  const defaultYearId =
    years.find((y) => y.is_current)?.id ?? years[0]?.id ?? "";

  const [classId, setClassId] = useState(
    defaults?.classId || classes[0]?.id || ""
  );
  const [sectionId, setSectionId] = useState("");
  const [bFormNo, setBFormNo] = useState("");
  const [fatherCnic, setFatherCnic] = useState(initialCnic);
  const [fatherPhone, setFatherPhone] = useState(initialPhone);
  const [fatherName, setFatherName] = useState(
    defaults?.fatherName ?? initialMatch?.father_name ?? ""
  );
  const [motherPhone, setMotherPhone] = useState("");
  const [discount, setDiscount] = useState(() => {
    if (!initialMatch) return "0";
    if (Number(initialMatch.sibling_discount_percent) > 0) {
      return String(initialMatch.sibling_discount_percent);
    }
    return String(
      computeSuggestedSiblingDiscount(initialMatch.students.length + 1)
    );
  });
  const [discountEdited, setDiscountEdited] = useState(false);
  const [createParentLogin, setCreateParentLogin] = useState(false);

  const matchedFamily = useMemo(() => {
    const m = findMatchingFamily(families, fatherCnic, fatherPhone);
    return m ? families.find((f) => f.id === m.id) ?? null : null;
  }, [families, fatherCnic, fatherPhone]);

  const classSections = useMemo(
    () => sections.filter((s) => s.class_id === classId),
    [sections, classId]
  );

  const predictedSiblingOrder = matchedFamily
    ? matchedFamily.students.length + 1
    : 1;
  const suggestedDiscount = matchedFamily
    ? computeSuggestedSiblingDiscount(predictedSiblingOrder)
    : 0;

  const availableShifts: ShiftType[] =
    shiftsEnabled.length > 0 ? shiftsEnabled : ["morning"];

  const applyKinshipDefaults = (nextCnic: string, nextPhone: string) => {
    const m = findMatchingFamily(families, nextCnic, nextPhone);
    const full = m ? families.find((f) => f.id === m.id) ?? null : null;
    if (full) {
      if (!fatherName.trim()) {
        setFatherName(full.father_name);
      }
      if (!discountEdited) {
        const nextOrder = full.students.length + 1;
        const pct =
          Number(full.sibling_discount_percent) > 0
            ? Number(full.sibling_discount_percent)
            : computeSuggestedSiblingDiscount(nextOrder);
        setDiscount(String(pct));
      }
    } else if (!discountEdited) {
      setDiscount("0");
    }
  };

  return (
    <div className="space-y-4">
      {matchedFamily ? (
        <Alert variant="info" className="text-xs">
          <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold text-foreground">
              Kinship Match Found: Household {matchedFamily.family_code} (
              {matchedFamily.father_name})
            </p>
            <p className="text-muted-foreground">
              This student will automatically link as{" "}
              <strong>Sibling #{predictedSiblingOrder}</strong> alongside{" "}
              {matchedFamily.students.length > 0
                ? matchedFamily.students.map((s) => s.full_name).join(", ")
                : "this household"}
              . Suggested sibling discount: {suggestedDiscount}%.
            </p>
          </div>
        </Alert>
      ) : null}

      <div className="space-y-2 rounded-lg border border-border p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Student Particulars
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor={`${idPrefix}-studentName`}>Student Full Name</Label>
            <Input
              id={`${idPrefix}-studentName`}
              name="studentName"
              defaultValue={defaults?.studentName ?? ""}
              placeholder="e.g. Ayesha Noor Fatima"
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-dob`}>Date of Birth</Label>
            <Input
              id={`${idPrefix}-dob`}
              name="dateOfBirth"
              type="date"
              defaultValue={defaults?.dateOfBirth ?? ""}
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-gender`}>Gender</Label>
            <Select
              id={`${idPrefix}-gender`}
              name="gender"
              defaultValue={defaults?.gender ?? "female"}
              required
            >
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-classId`}>Admission Class</Label>
            <Select
              id={`${idPrefix}-classId`}
              name="classId"
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setSectionId("");
              }}
              required
            >
              {classes.length === 0 ? (
                <option value="">No classes defined in Academic Setup</option>
              ) : (
                classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))
              )}
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-sectionId`}>
              Section (Optional)
            </Label>
            <Select
              id={`${idPrefix}-sectionId`}
              name="sectionId"
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
            >
              <option value="">Unassigned / Assign Later</option>
              {classSections.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  Section {sec.name} ({SHIFT_LABELS[sec.shift]})
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-shift`}>Campus Shift</Label>
            <Select
              id={`${idPrefix}-shift`}
              name="shift"
              defaultValue={
                defaults?.shift && availableShifts.includes(defaults.shift)
                  ? defaults.shift
                  : availableShifts[0]
              }
            >
              {availableShifts.map((sh) => (
                <option key={sh} value={sh}>
                  {SHIFT_LABELS[sh]}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-year`}>Academic Year</Label>
            <Select
              id={`${idPrefix}-year`}
              name="academicYearId"
              defaultValue={defaultYearId}
            >
              <option value="">Default / Active Year</option>
              {years.map((yr) => (
                <option key={yr.id} value={yr.id}>
                  {yr.name}
                  {yr.is_current ? " (Current)" : ""}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-bform`}>
              Student NADRA B-Form (Optional)
            </Label>
            <Input
              id={`${idPrefix}-bform`}
              name="bFormNo"
              value={bFormNo}
              onChange={(e) => setBFormNo(normalizeCnic(e.target.value))}
              placeholder="35202-1234567-1"
              maxLength={15}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-rollNo`}>Roll No. (Optional)</Label>
            <Input
              id={`${idPrefix}-rollNo`}
              name="rollNo"
              placeholder="e.g. 14"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-admDate`}>Admission Date</Label>
            <Input
              id={`${idPrefix}-admDate`}
              name="admissionDate"
              type="date"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-blood`}>Blood Group</Label>
            <Input
              id={`${idPrefix}-blood`}
              name="bloodGroup"
              placeholder="e.g. O+"
            />
          </div>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Household & Kinship Matching (CNIC / Phone)
          </p>
          {matchedFamily ? (
            <Badge variant="success">Auto-Linked Sibling #{predictedSiblingOrder}</Badge>
          ) : (
            <Badge variant="outline">New Household</Badge>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-fatherCnic`}>
              Father CNIC (Required)
            </Label>
            <Input
              id={`${idPrefix}-fatherCnic`}
              name="fatherCnic"
              value={fatherCnic}
              onChange={(e) => {
                const next = normalizeCnic(e.target.value);
                setFatherCnic(next);
                applyKinshipDefaults(next, fatherPhone);
              }}
              placeholder="35202-7654321-1"
              maxLength={15}
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-fatherPhone`}>
              Father Mobile (SMS/WhatsApp)
            </Label>
            <Input
              id={`${idPrefix}-fatherPhone`}
              name="fatherPhone"
              value={fatherPhone}
              onChange={(e) => {
                setFatherPhone(e.target.value);
                applyKinshipDefaults(fatherCnic, e.target.value);
              }}
              placeholder="0300-1234567"
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-fatherName`}>Father Full Name</Label>
            <Input
              id={`${idPrefix}-fatherName`}
              name="fatherName"
              value={fatherName}
              onChange={(e) => setFatherName(e.target.value)}
              placeholder="e.g. Tariq Mehmood"
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-discount`}>
              Sibling Fee Discount (%)
            </Label>
            <Input
              id={`${idPrefix}-discount`}
              name="siblingDiscountPercent"
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={discount}
              onChange={(e) => {
                setDiscountEdited(true);
                setDiscount(e.target.value);
              }}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-motherName`}>
              Mother Name (Optional)
            </Label>
            <Input
              id={`${idPrefix}-motherName`}
              name="motherName"
              placeholder="Optional"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-motherPhone`}>
              Mother Mobile (Optional)
            </Label>
            <Input
              id={`${idPrefix}-motherPhone`}
              name="motherPhone"
              value={motherPhone}
              onChange={(e) => setMotherPhone(e.target.value)}
              placeholder="0301-7654321"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-address`}>Home Address</Label>
            <Input
              id={`${idPrefix}-address`}
              name="address"
              defaultValue={defaults?.address ?? ""}
              placeholder="House #, Block, Sector/Town"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-city`}>City</Label>
            <Input
              id={`${idPrefix}-city`}
              name="city"
              defaultValue={defaults?.city ?? schoolCity}
            />
          </div>
        </div>

        <div className="mt-2 rounded-lg bg-secondary/40 p-2.5 text-xs">
          {matchedFamily?.parent_user_id ? (
            <p className="font-medium text-emerald-700">
              Household {matchedFamily.family_code} already has an active Parent
              Portal account linked.
            </p>
          ) : (
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input
                  type="checkbox"
                  name="createParentLogin"
                  checked={createParentLogin}
                  onChange={(e) => setCreateParentLogin(e.target.checked)}
                  disabled={!serviceRoleConfigured}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                Create Parent Portal login for this household now
              </label>

              {!serviceRoleConfigured ? (
                <p className="text-muted-foreground">
                  Configure <code>SUPABASE_SERVICE_ROLE_KEY</code> in{" "}
                  <code>.env.local</code> to create Parent Portal accounts.
                </p>
              ) : null}

              {createParentLogin ? (
                <div className="grid gap-2 pt-1 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor={`${idPrefix}-parentEmail`}>
                      Parent Portal Email
                    </Label>
                    <Input
                      id={`${idPrefix}-parentEmail`}
                      name="parentEmail"
                      type="email"
                      placeholder="parent@example.com"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${idPrefix}-parentPassword`}>
                      Initial Password
                    </Label>
                    <Input
                      id={`${idPrefix}-parentPassword`}
                      name="parentPassword"
                      type="password"
                      minLength={8}
                      placeholder="Min 8 characters"
                      required
                    />
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

