/*
  The login form's state machine, kept out of actions.ts because a
  "use server" module may only export async functions — a plain constant
  exported from one becomes a server reference, not the value.
*/
export type LoginState =
  | { step: "password"; error?: string }
  | { step: "code"; challenge: string; error?: string }
  | {
      step: "enrol";
      challenge: string;
      secret: string;
      qr: string;
      codes: string[];
      error?: string;
    };

export const initialLoginState: LoginState = { step: "password" };
