
import { FormEvent, useState, type CSSProperties } from 'react';

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  'http://127.0.0.1:8001/api/v1';

// Password must contain:
// 8–12 characters
// At least one uppercase letter
// At least one lowercase letter
// At least one number
// At least one special character

const PASSWORD_PATTERN =
  '(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,12}';

function isValidPassword(password: string): boolean {
  return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,12}$/.test(
    password
  );
}

export default function CandidateActivation() {
  const token =
    new URLSearchParams(window.location.search).get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const passwordChecks = [
    {
      label: 'Minimum 8 characters',
      valid: password.length >= 8,
    },
    {
      label: 'Maximum 12 characters',
      valid: password.length <= 12 && password.length > 0,
    },
    {
      label: 'At least one uppercase letter (A–Z)',
      valid: /[A-Z]/.test(password),
    },
    {
      label: 'At least one lowercase letter (a–z)',
      valid: /[a-z]/.test(password),
    },
    {
      label: 'At least one number (0–9)',
      valid: /[0-9]/.test(password),
    },
    {
      label: 'At least one special character (!@#$%)',
      valid: /[^A-Za-z0-9]/.test(password),
    },
  ];

  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  async function activateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!token) {
      setError(
        'The invitation token is missing. Open the complete invitation link.'
      );
      return;
    }

    if (!isValidPassword(password)) {
      setError(
        'Password must be 8–12 characters and include at least one uppercase letter, one lowercase letter, one number, and one special character.'
      );
      return;
    }

    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_BASE}/invitations/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          invitation_token: token,
          new_password: password,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        const detail = result?.detail;

        throw new Error(
          typeof detail === 'string'
            ? detail
            : 'The invitation could not be accepted. It may have expired or already been used.'
        );
      }

      setSuccess(true);
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Activation failed. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={styles.page}>
      <section style={styles.card}>
        <div style={styles.logo}>T</div>

        <div style={styles.brand}>
          TekGenie <span style={styles.brandTag}>PROCTOR</span>
        </div>

        {success ? (
          <>
            <div style={styles.successIcon}>✓</div>

            <h1 style={styles.heading}>Account activated</h1>

            <p style={styles.copy}>
              Your TekGenie Proctor account is now active. You can sign in
              using your email address and the password you just created.
            </p>

            <button
              type="button"
              style={styles.button}
              onClick={() => {
                window.location.href = '/';
              }}
            >
              Continue to sign in
            </button>
          </>
        ) : (
          <>
            <h1 style={styles.heading}>Activate your account</h1>

            <p style={styles.copy}>
              Create a password to finish setting up your candidate account.
            </p>

            {!token && (
              <div role="alert" style={styles.error}>
                Invitation token missing. Please open the full activation
                link from your invitation.
              </div>
            )}

            <form onSubmit={activateAccount}>
              <label
                style={styles.label}
                htmlFor="activation-password"
              >
                New password
              </label>

              <div style={styles.passwordWrapper}>
                <input
                  id="activation-password"
                  style={styles.passwordInput}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={12}
                  pattern={PASSWORD_PATTERN}
                  required
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError('');
                  }}
                  placeholder="Enter your password"
                  title="Password must be 8–12 characters and contain uppercase, lowercase, number, and special character."
                />

                <button
                  type="button"
                  style={styles.visibilityButton}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>

              <div style={styles.requirementsBox}>
                <p style={styles.requirementsTitle}>
                  Password requirements
                </p>

                <ul style={styles.requirementsList}>
                  {passwordChecks.map((check) => (
                    <li
                      key={check.label}
                      style={{
                        ...styles.requirementItem,
                        color: check.valid ? '#16714A' : '#64748b',
                      }}
                    >
                      <span style={styles.checkIcon}>
                        {check.valid ? '✓' : '○'}
                      </span>
                      {check.label}
                    </li>
                  ))}
                </ul>
              </div>

              <label
                style={styles.label}
                htmlFor="activation-confirm"
              >
                Confirm password
              </label>

              <div style={styles.passwordWrapper}>
                <input
                  id="activation-confirm"
                  style={styles.passwordInput}
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={12}
                  pattern={PASSWORD_PATTERN}
                  required
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    setError('');
                  }}
                  placeholder="Re-enter your password"
                />

                <button
                  type="button"
                  style={styles.visibilityButton}
                  onClick={() =>
                    setShowConfirmPassword(!showConfirmPassword)
                  }
                >
                  {showConfirmPassword ? 'Hide' : 'Show'}
                </button>
              </div>

              {confirmPassword.length > 0 && (
                <p
                  style={{
                    ...styles.matchMessage,
                    color: passwordsMatch ? '#16714A' : '#b91c1c',
                  }}
                >
                  {passwordsMatch
                    ? '✓ Passwords match'
                    : '✕ Passwords do not match'}
                </p>
              )}

              {error && (
                <div role="alert" style={styles.error}>
                  {error}
                </div>
              )}

              <button
                type="submit"
                style={{
                  ...styles.button,
                  opacity: loading || !token ? 0.65 : 1,
                  cursor:
                    loading || !token ? 'not-allowed' : 'pointer',
                }}
                disabled={loading || !token}
              >
                {loading ? 'Activating…' : 'Activate account'}
              </button>
            </form>
          </>
        )}

        <p style={styles.footer}>© 2026 TekGenie</p>
      </section>
    </main>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    background: '#f4f7fc',
    fontFamily: 'Inter, Arial, sans-serif',
  },

  card: {
    width: '100%',
    maxWidth: 440,
    boxSizing: 'border-box',
    padding: 40,
    borderRadius: 16,
    background: '#fff',
    boxShadow: '0 12px 40px rgba(15, 23, 42, 0.09)',
  },

  logo: {
    width: 48,
    height: 48,
    borderRadius: 12,
    background: '#2456dc',
    color: '#fff',
    display: 'grid',
    placeItems: 'center',
    fontSize: 25,
    fontWeight: 800,
    margin: '0 auto 10px',
  },

  brand: {
    textAlign: 'center',
    fontSize: 19,
    fontWeight: 750,
    color: '#172554',
    marginBottom: 32,
  },

  brandTag: {
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 1,
    color: '#64748b',
    marginLeft: 4,
  },

  heading: {
    textAlign: 'center',
    fontSize: 25,
    color: '#172554',
    margin: '0 0 10px',
  },

  copy: {
    textAlign: 'center',
    color: '#64748b',
    lineHeight: 1.6,
    fontSize: 14,
    marginBottom: 26,
  },

  label: {
    display: 'block',
    fontSize: 13,
    fontWeight: 650,
    color: '#334155',
    marginBottom: 8,
  },

  passwordWrapper: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    marginBottom: 12,
  },

  passwordInput: {
    display: 'block',
    width: '100%',
    boxSizing: 'border-box',
    padding: '13px 65px 13px 14px',
    border: '1px solid #dbe2ea',
    borderRadius: 8,
    fontSize: 14,
    outline: 'none',
  },

  visibilityButton: {
    position: 'absolute',
    right: 12,
    border: 0,
    background: 'transparent',
    color: '#2456dc',
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
  },

  requirementsBox: {
    background: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: 8,
    padding: '12px 14px',
    marginBottom: 22,
  },

  requirementsTitle: {
    margin: '0 0 10px',
    fontSize: 12,
    fontWeight: 700,
    color: '#334155',
  },

  requirementsList: {
    listStyle: 'none',
    padding: 0,
    margin: 0,
    display: 'grid',
    gap: 7,
  },

  requirementItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    fontSize: 12,
  },

  checkIcon: {
    width: 15,
    fontWeight: 800,
  },

  matchMessage: {
    fontSize: 12,
    fontWeight: 600,
    margin: '-4px 0 16px',
  },

  button: {
    width: '100%',
    border: 0,
    borderRadius: 8,
    padding: 14,
    background: '#2456dc',
    color: '#fff',
    fontWeight: 700,
    fontSize: 14,
    cursor: 'pointer',
    marginTop: 8,
  },

  error: {
    padding: 12,
    borderRadius: 8,
    color: '#b91c1c',
    background: '#fef2f2',
    border: '1px solid #fecaca',
    fontSize: 13,
    marginBottom: 16,
    lineHeight: 1.5,
  },

  successIcon: {
    width: 56,
    height: 56,
    borderRadius: '50%',
    display: 'grid',
    placeItems: 'center',
    margin: '20px auto',
    color: '#15803d',
    background: '#dcfce7',
    fontSize: 32,
    fontWeight: 700,
  },

  footer: {
    textAlign: 'center',
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 28,
  },
};
