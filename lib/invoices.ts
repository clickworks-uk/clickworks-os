/*
  Invoice rules that both the actions and the pages need.

  This is a plain module rather than part of the server actions file: a
  "use server" module may only export async functions, so a constant
  exported from one becomes a server reference instead of the value.
*/

/** Three chasers, then it stops and leaves it to a person. */
export const MAX_CHASES = 3;
