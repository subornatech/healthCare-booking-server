/**
 * Assignment password policy — shared by Better Auth's password hasher, the
 * admin provisioning script and the verification harness.
 *
 *   • at least 6 characters
 *   • at least one uppercase letter
 *   • at least one lowercase letter
 */
export const PASSWORD_POLICY_MESSAGE =
  "Password must be at least 6 characters and include both an uppercase and a lowercase letter.";

export function validatePasswordPolicy(password: string): void {
  if (
    password.length < 6 ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password)
  ) {
    throw new Error(PASSWORD_POLICY_MESSAGE);
  }
}

export function isStrongEnough(password: string): boolean {
  return password.length >= 6 && /[A-Z]/.test(password) && /[a-z]/.test(password);
}
