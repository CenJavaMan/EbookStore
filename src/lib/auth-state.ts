/** Result of a login or registration form submission, shown by the form without losing what was typed. */
export type AuthFormState = {
  error?: 'invalid_input' | 'invalid_credentials' | 'email_taken' | 'weak_password' | 'setup_required' | 'unknown'
  /** Echoed back so the form keeps what the visitor typed. Passwords are never echoed. */
  values?: { name?: string; email?: string }
}
