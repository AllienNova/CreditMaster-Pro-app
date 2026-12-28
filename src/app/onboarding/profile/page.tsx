"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  StepGate,
  StepHeading,
  StepNav,
} from "@/components/onboarding/StepShell";
import { CARD, INPUT } from "@/components/onboarding/step-styles";
import {
  useOnboardingStep,
  type StepData,
} from "@/components/onboarding/useOnboardingStep";
import {
  useFormValidation,
  type FieldState,
  type FormFieldValue,
  type ValidationRules,
} from "@/hooks/useFormValidation";
import { profileValidationRules as RULES } from "@/lib/validation/onboarding-rules";

const US_STATES =
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(
    " ",
  );

/**
 * Only the fields on this form. The shared rules also require an email (the
 * account already has one) and an SSN (nothing here uses one); validating
 * against fields the form never shows made this step impossible to finish.
 */
const BASIC_RULES: ValidationRules = {
  firstName: RULES.firstName,
  lastName: RULES.lastName,
  phone: RULES.phone,
  dateOfBirth: {
    ...RULES.dateOfBirth,
    message: "Enter your date of birth. You must be at least 18.",
  },
};
const ADDRESS_FIELDS = ["address", "city", "state", "zipCode"] as const;
const ADDRESS_RULES: ValidationRules = Object.fromEntries(
  ADDRESS_FIELDS.map((name) => [name, { ...RULES[name], required: false }]),
);

function text(value: FormFieldValue): string {
  return typeof value === "string" ? value.trim() : "";
}

function pickStrings(
  saved: StepData,
  rules: ValidationRules,
): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const name of Object.keys(rules)) {
    const value = saved[name];
    if (typeof value === "string") picked[name] = value;
  }
  return picked;
}

async function saveToProfile(
  values: Record<string, FormFieldValue>,
): Promise<void> {
  const street = text(values.address);
  const response = await fetch("/api/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      full_name: `${text(values.firstName)} ${text(values.lastName)}`,
      phone: text(values.phone),
      ...(street && {
        address: `${street}, ${text(values.city)}, ${text(values.state)} ${text(values.zipCode)}`,
      }),
    }),
  }).catch(() => null);
  if (!response?.ok) {
    throw new Error(
      "We couldn't save your profile. Your answers are still on this page. Try again.",
    );
  }
}

interface FieldProps {
  name: string;
  label: string;
  field: FieldState;
  onChange: (name: string, value: string) => void;
  onBlur: (name: string) => void;
  hint?: string;
  type?: string;
  autoComplete: string;
  options?: string[];
}

function Field({
  name,
  label,
  field,
  onChange,
  onBlur,
  hint,
  type = "text",
  autoComplete,
  options,
}: FieldProps) {
  const error = field.touched ? field.error : null;
  const describedBy = error ? `${name}-error` : hint ? `${name}-hint` : undefined;
  const shared = {
    id: name,
    name,
    autoComplete,
    value: typeof field.value === "string" ? field.value : "",
    onBlur: () => onBlur(name),
    "aria-invalid": Boolean(error),
    "aria-describedby": describedBy,
    className: `${INPUT} ${error ? "border-red-500" : "border-gray-300 dark:border-slate-600"}`,
  };

  return (
    <div>
      <label
        htmlFor={name}
        className="mb-1 block text-sm font-medium text-gray-700 dark:text-slate-200"
      >
        {label}
      </label>
      {options ? (
        <select {...shared} onChange={(e) => onChange(name, e.target.value)}>
          <option value="">Select</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...shared}
          type={type}
          onChange={(e) => onChange(name, e.target.value)}
        />
      )}
      {error ? (
        <p id={`${name}-error`} role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      ) : (
        hint && (
          <p
            id={`${name}-hint`}
            className="mt-1 text-xs text-gray-600 dark:text-slate-300"
          >
            {hint}
          </p>
        )
      )}
    </div>
  );
}

function ProfileForm({
  step,
}: {
  step: ReturnType<typeof useOnboardingStep>;
}) {
  const router = useRouter();
  const [part, setPart] = useState<1 | 2>(1);
  const [addressError, setAddressError] = useState<string | null>(null);
  const basic = useFormValidation(
    BASIC_RULES,
    pickStrings(step.saved, BASIC_RULES),
  );
  const address = useFormValidation(
    ADDRESS_RULES,
    pickStrings(step.saved, ADDRESS_RULES),
  );
  const { saveDraft } = step;

  const { getValues: getBasicValues } = basic;
  const { getValues: getAddressValues } = address;
  const values = useMemo(
    () => ({ ...getBasicValues(), ...getAddressValues() }),
    [getBasicValues, getAddressValues],
  );

  useEffect(() => {
    saveDraft(values);
  }, [values, saveDraft]);

  const finish = async () => {
    if (!address.validateAll()) return;
    const filled = ADDRESS_FIELDS.filter((name) => text(values[name])).length;
    if (filled > 0 && filled < ADDRESS_FIELDS.length) {
      setAddressError(
        "Fill in all four address fields, or clear them to add an address later.",
      );
      return;
    }
    setAddressError(null);
    if (await step.completeStep(values, () => saveToProfile(values))) {
      router.push("/onboarding/goals");
    }
  };

  if (part === 1) {
    const props = { onChange: basic.handleChange, onBlur: basic.handleBlur };
    const f = basic.formState;
    return (
      <>
        <StepHeading title="Your details">
          These go on your Fynvita profile. You can change your name and phone
          number later on your profile page.
        </StepHeading>
        <div className={`${CARD} grid gap-6 md:grid-cols-2`}>
          <Field name="firstName" label="First name" field={f.firstName} autoComplete="given-name" {...props} />
          <Field name="lastName" label="Last name" field={f.lastName} autoComplete="family-name" {...props} />
          <Field name="phone" label="Phone number" type="tel" field={f.phone} autoComplete="tel-national" {...props} />
          <Field
            name="dateOfBirth"
            label="Date of birth"
            type="date"
            field={f.dateOfBirth}
            autoComplete="bday"
            hint="Used to confirm you are at least 18."
            {...props}
          />
        </div>
        <StepNav
          back={{ href: "/onboarding" }}
          nextLabel="Continue"
          onNext={() => {
            if (basic.validateAll()) setPart(2);
          }}
          saving={step.saving}
        />
      </>
    );
  }

  const props = { onChange: address.handleChange, onBlur: address.handleBlur };
  const f = address.formState;
  return (
    <>
      <StepHeading title="Your mailing address">
        Optional. Leave this blank if you would rather add it later.
      </StepHeading>
      <div className={`${CARD} space-y-6`}>
        <Field name="address" label="Street address" field={f.address} autoComplete="address-line1" {...props} />
        <div className="grid gap-6 md:grid-cols-3">
          <Field name="city" label="City" field={f.city} autoComplete="address-level2" {...props} />
          <Field name="state" label="State" field={f.state} autoComplete="address-level1" options={US_STATES} {...props} />
          <Field name="zipCode" label="ZIP code" field={f.zipCode} autoComplete="postal-code" {...props} />
        </div>
        <p className="text-sm text-gray-600 dark:text-slate-300">
          We don&apos;t ask for your Social Security number here.
        </p>
      </div>
      <StepNav
        back={{ onClick: () => setPart(1) }}
        nextLabel="Next: goals"
        onNext={() => void finish()}
        saving={step.saving}
        error={addressError ?? step.saveError}
      />
    </>
  );
}

export default function OnboardingProfilePage() {
  const step = useOnboardingStep(2);
  return (
    <StepGate status={step.status} title="Your details" onRetry={step.retry}>
      {() => <ProfileForm step={step} />}
    </StepGate>
  );
}
