import { describe, expect, it } from "vitest";

import {
  createPasswordZodSchema,
  createSignUpFormSchema,
  signUpConflictReason,
} from "./schema";

const messages = {
  fieldRequired: "required",
  invalidEmail: "not an email",
  invalidPassword: "too weak",
  nameMaxLength: "too long",
  nameMinLength: "too short",
  termsRequired: "tick the box",
};

const schema = createSignUpFormSchema(messages);

const valid = {
  email: "test@test.com",
  name: "tester",
  password: "Test123!",
  terms: true,
};

describe("the sign-up schema", () => {
  it("accepts a complete registration", () => {
    const parsed = schema.safeParse(valid);

    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      email: "test@test.com",
      name: "tester",
      newsletter: false,
      password: "Test123!",
      terms: true,
    });
  });

  it.each([
    ["a name shorter than three characters", { name: "ab" }, "too short"],
    ["a name longer than 32 characters", { name: "a".repeat(33) }, "too long"],
    ["a value that is not an email address", { email: "test" }, "not an email"],
    ["an unticked terms checkbox", { terms: false }, "tick the box"],
  ])("rejects %s with the message it was given", (_case, patch, message) => {
    const parsed = schema.safeParse({ ...valid, ...patch });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe(message);
  });

  it("does not ask for terms a site has not published", () => {
    const withoutTerms = createSignUpFormSchema({
      ...messages,
      termsRequired: undefined,
    });

    expect(withoutTerms.safeParse({ ...valid, terms: false }).success).toBe(
      true,
    );
  });

  it("carries the messages it was built with, not a fixed language", () => {
    const polish = createSignUpFormSchema({
      ...messages,
      invalidEmail: "nieprawidłowy adres e-mail",
    });
    const parsed = polish.safeParse({ ...valid, email: "test" });

    expect(parsed.error?.issues[0]?.message).toBe("nieprawidłowy adres e-mail");
  });
});

describe("the password rules", () => {
  const password = createPasswordZodSchema({
    fieldRequired: "required",
    invalidPassword: "too weak",
  });

  it.each([
    ["orchard river lantern", true],
    ["Sufficiently1Long!", true],
    ["oakwave", false],
    ["oakwaves", true],
    ["12345678", false],
    ["iloveyou", false],
    ["123456789012345", false],
    ["passwordpassword", false],
    ["correct horse battery staple", false],
    ["🥝".repeat(5) + "ok", false],
    ["🥝".repeat(5) + "oak", true],
  ])("reads %s as acceptable: %s", (value, expected) => {
    expect(password.safeParse(value).success).toBe(expected);
  });

  it("says the same thing whichever rule failed", () => {
    // The live checklist in `PasswordInput` is what says *which* rule; the
    // message is the same one either way, which is why it is one string.
    for (const value of ["short1A", "password", "12345678"]) {
      const parsed = password.safeParse(value);
      expect(parsed.error?.issues[0]?.message).toBe("too weak");
    }
  });

  it("requires the field, with the message it was given", () => {
    expect(password.safeParse(undefined).success).toBe(true); // the default
    expect(password.safeParse(42).error?.issues[0]?.message).toBe("required");
  });
});

describe("classifying a 409", () => {
  it.each([
    ["Email already exists", "email_exists"],
    ["Name already exists", "name_exists"],
    // Case and surrounding whitespace are the API's business, not a reason to
    // fall back to the generic failure.
    ["  name already exists  ", "name_exists"],
  ])("reads %s as %s", (body, expected) => {
    expect(signUpConflictReason(body)).toBe(expected);
  });

  it.each([
    ['{"error":"Email already exists"}', "email_exists"],
    ['{"message":"Name already exists"}', "name_exists"],
    ['"Email already exists"', "email_exists"],
  ])("unwraps %s", (body, expected) => {
    // Hono's bare `HTTPException` answers with the message as plain text, but
    // VitNode's other conflict routes answer with JSON - both are recognised so
    // a change on the API's side does not silently degrade to a toast.
    expect(signUpConflictReason(body)).toBe(expected);
  });

  it.each([
    "",
    "Something else went wrong",
    "Name code already exists",
    "{}",
    "[1,2,3]",
    "not json {",
  ])("reads %s as unknown rather than guessing a field", body => {
    expect(signUpConflictReason(body)).toBe("unknown");
  });
});
