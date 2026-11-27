// Copy the relevant functions into your existing src/App.tsx.
// Add at the top: import { authApi, adminApi } from './services/api';

async function handleLogin(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  setLoginError('');
  try {
    const result = await authApi.login({
      email: loginEmail.trim().toLowerCase(),
      password: loginPassword,
      role: loginRole.toLowerCase() as 'admin' | 'examiner' | 'candidate',
      organization_slug: 'tekgenie-demo',
    });
    const selected = loginRole.toLowerCase();
    if (!result.user.roles.includes(selected)) {
      await authApi.logout();
      throw new Error('Your account is not assigned the selected role.');
    }
    setRole(loginRole);
    setAuthenticated(true);
    go(loginRole === 'Candidate' ? 'Candidate home' : 'Dashboard');
    setCandidateStep(0);
    setCameraStatus('idle');
  } catch (error) {
    setLoginError(error instanceof Error ? error.message : 'Unable to sign in');
  }
}

async function signOut() {
  try { await authApi.logout(); }
  finally {
    setAuthenticated(false);
    setLoginError('');
    setLoginPassword('');
    setLoginRole('Admin');
    setLoginEmail('');
    setRole('Admin');
    setPage('Dashboard');
  }
}

// To fetch live Admin dashboard metrics in a component:
// const stats = await adminApi.dashboard();
// To load users:
// const result = await adminApi.listUsers({page: 1, page_size: 20});
