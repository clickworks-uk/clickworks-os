/*
  The onboarding form's state, kept out of the actions file because a
  "use server" module may only export async functions — a constant
  exported from one becomes a server reference rather than the value.
*/
export type OnboardState =
  | { step: "form"; error?: string }
  | {
      step: "done";
      business: string;
      slug: string;
      tenantId: string;
      ownerEmail: string;
      /** Shown exactly once. It is not stored anywhere in readable form. */
      password: string;
    };

export const initialOnboardState: OnboardState = { step: "form" };
