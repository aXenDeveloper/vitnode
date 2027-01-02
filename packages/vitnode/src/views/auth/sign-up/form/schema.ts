import { acceptsNewPassword } from "@vitnode/api/lib/password-policy";
import { z } from "zod";

/** The password rules, as messages rather than as copy. */
export interface PasswordFieldMessages {
  /** Shown when the field is missing entirely. */
  fieldRequired: string;
  /** Shown for a password that fails the new password policy. */
  invalidPassword: string;
}

export interface SignUpFormMessages extends PasswordFieldMessages {
  /** Shown when the email field is not an email address. */
  invalidEmail: string;
  /** Shown when the username is longer than 32 characters. */
  nameMaxLength: string;
  /** Shown when the username is shorter than 3 characters. */
  nameMinLength: string;
  /**
   * Shown when the terms checkbox is left unticked. Left out while the form has
   * no checkbox, because there are no Terms to accept.
   */
  termsRequired?: string;
}

export const createPasswordZodSchema = ({
  fieldRequired,
  invalidPassword,
}: PasswordFieldMessages) =>
  z
    .string({ message: fieldRequired })
    .refine(acceptsNewPassword, invalidPassword)
    .default("");

export const createSignUpFormSchema = ({
  fieldRequired,
  invalidEmail,
  invalidPassword,
  nameMaxLength,
  nameMinLength,
  termsRequired,
}: SignUpFormMessages) =>
  z.object({
    email: z.email({ message: invalidEmail }),
    name: z
      .string({ message: fieldRequired })
      .min(3, nameMinLength)
      .max(32, nameMaxLength)
      .default(""),
    newsletter: z.boolean().default(false).optional(),
    password: createPasswordZodSchema({ fieldRequired, invalidPassword }),
    // The tick itself is never sent: the submit callback turns it into the
    // exact Terms version and language shown, or drops it while no Terms are
    // in effect (then it is a local precondition for the host's own link).
    terms: z
      .boolean()
      .refine(value => value || termsRequired === undefined, termsRequired)
      .default(false),
  });

export type SignUpFormSchema = ReturnType<typeof createSignUpFormSchema>;
export type SignUpFormValues = z.infer<SignUpFormSchema>;

export interface SignUpSubmitValues {
  captchaToken: string;
  email: string;
  name: string;
  newsletter?: boolean;
  password: string;
  terms?: { accepted: true; languageCode: string; version: number };
}

/** The effective Terms of Service the sign-up form asks a visitor to accept. */
export interface SignUpTermsDocument {
  /** The checkbox label the admin wrote; the built-in label when empty. */
  acceptanceLabel: string;
  languageCode: string;
  version: number;
}

export type SignUpMutationResult =
  | undefined
  | { emailConfirmation: string; message?: never }
  | {
      emailConfirmation?: never;
      message:
        | "email_exists"
        | "Internal Server Error"
        | "name_exists"
        | "name_filtered"
        | "terms_changed";
    };

/** Which field a conflict belongs to. */
export type SignUpConflictField = "email" | "name";

export const signUpFormOutcome = (
  result: SignUpMutationResult,
):
  | null
  | { email: string; kind: "confirmation" }
  | { field: "name"; kind: "filtered" }
  | { field: SignUpConflictField; kind: "field" }
  | { kind: "terms_changed" }
  | { kind: "toast" } => {
  if (!result) return null;

  if (result.emailConfirmation) {
    return { email: result.emailConfirmation, kind: "confirmation" };
  }

  if (result.message === "email_exists") {
    return { field: "email", kind: "field" };
  }
  if (result.message === "name_exists") return { field: "name", kind: "field" };
  if (result.message === "name_filtered") {
    return { field: "name", kind: "filtered" };
  }
  if (result.message === "terms_changed") return { kind: "terms_changed" };

  return { kind: "toast" };
};

/** The message inside an API error body, whatever it was wrapped in. */
const unwrapApiMessage = (body: string): string => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return body;
  }

  if (typeof parsed === "string") return parsed;
  if (typeof parsed !== "object" || parsed === null) return body;

  const { error, message } = parsed as {
    error?: unknown;
    message?: unknown;
  };

  if (typeof error === "string") return error;
  if (typeof message === "string") return message;

  return body;
};

export const signUpConflictReason = (
  body: string,
): "email_exists" | "name_exists" | "unknown" => {
  const text = unwrapApiMessage(body).trim().toLowerCase();

  if (text === "email already exists") return "email_exists";
  if (text === "name already exists") return "name_exists";

  return "unknown";
};
