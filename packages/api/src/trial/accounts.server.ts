import type { VitNodeApiConfig } from "@/vitnode.config";

import type { Visitor } from "./api.server";
import type { TrialFindings } from "./findings";
import type { TrialPeople } from "./people.server";

import { blockedBy, messageOf, TrialSkipped } from "./findings";
import { CORE } from "./people.server";

const isSignedIn = async (visitor: Visitor): Promise<boolean> => {
  const { body } = await visitor.send("GET", `${CORE}/users/session`);

  return (
    typeof body === "object" &&
    body !== null &&
    "user" in body &&
    body.user !== null
  );
};

/** Signs up, out and in again, the way the site's own forms do. */
export const tryAccounts = async ({
  config,
  findings,
  people,
}: {
  config: VitNodeApiConfig;
  findings: TrialFindings;
  people: TrialPeople;
}): Promise<string[]> => {
  if (config.authorization?.password === false) {
    throw new TrialSkipped("signing in with a password is off");
  }
  const member = people.newMember();
  const signedUp = await people.signUp(member);
  const blocked = blockedBy(signedUp);
  if (signedUp.status === 403) {
    throw new TrialSkipped(
      `the site takes no sign-ups (${blocked ?? messageOf(signedUp)})`,
    );
  }
  if (!findings.expect(signedUp, [201], "a new member")) return [];

  const passed = ["sign up"];
  if (await isSignedIn(member)) {
    passed.push("signed in at once");
    findings.expect(
      await member.send("DELETE", `${CORE}/users/sign_out`, {}),
      [200],
      "the member",
    );
    if (await isSignedIn(member)) {
      findings.problem(
        `DELETE /api/${CORE}/users/sign_out left the member signed in`,
      );
    } else passed.push("sign out");
  } else {
    findings.expect(
      await people.signIn(member),
      [403],
      "a member with an unconfirmed email",
    );
    if (!(await people.confirmEmail(member))) {
      findings.problem(
        "The email to confirm a new account was not written, or its link is refused",
      );

      return passed;
    }
    passed.push("has to confirm the email");
  }

  if (
    findings.expect(
      await people.signIn(member, `${member.password}!`),
      [403],
      "a member with a wrong password",
    )
  ) {
    passed.push("wrong password refused");
  }
  if (findings.expect(await people.signIn(member), [201], "the member")) {
    if (await isSignedIn(member)) passed.push("sign in again");
    else {
      findings.problem(
        `POST /api/${CORE}/users/sign_in answered 201 without a session`,
      );
    }
  }

  return [passed.join(", ")];
};
