import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { getApps } from 'firebase/app';
import { app, firebaseConfig, isFirebaseConfigured } from '../config';
import {
  auth,
  normalizeAuthEmail,
  isValidAuthEmail,
  FirebaseAuthService
} from '../authService';
import { AuthPage, mapAuthError } from '../../../pages/AuthPage';
import { AuthProvider } from '../../authContext';

console.log('--- RUNNING EMAIL AUTHENTICATION & ISOLATION TEST SUITE ---');

// 1. Firebase [DEFAULT] project configuration
assert.equal(isFirebaseConfigured, true, 'Firebase should be configured');
assert.equal(firebaseConfig.projectId, 'opportunity-ghana', 'Must target existing opportunity-ghana project');
assert.equal(firebaseConfig.authDomain, 'opportunity-ghana.firebaseapp.com', 'Auth domain must match opportunity-ghana');
assert.ok(app, 'Primary Firebase app instance must be initialized');
assert.equal(app.name, '[DEFAULT]', 'Main app instance must strictly be [DEFAULT]');
assert.ok(auth, 'Primary Firebase Auth instance must be initialized');
assert.equal(auth.app.name, '[DEFAULT]', 'Primary Auth must attach to [DEFAULT] app');
assert.equal(FirebaseAuthService.getAuthInstance(), auth, 'getAuthInstance must return primary Auth');
console.log('PASS: Main Firebase app and Auth strictly attached to [DEFAULT] (opportunity-ghana)');

// Verify secondary Sheets app is NOT created on standard startup
const secondaryBefore = getApps().find((a) => a.name === 'opportunity-ghana-sheets-oauth');
assert.equal(secondaryBefore, undefined, 'Secondary Google Sheets app should not initialize during normal auth startup');
console.log('PASS: Secondary Google Sheets OAuth app remains isolated and uninitialized during normal startup');

// 2. Email normalization & validation
assert.equal(normalizeAuthEmail('  User@OpportunityGhana.SITE  '), 'user@opportunityghana.site');
assert.equal(isValidAuthEmail('user@example.com'), true);
assert.equal(isValidAuthEmail(' User.Name+tag@ug.edu.gh '), true);
assert.equal(isValidAuthEmail('not-an-email'), false);
assert.equal(isValidAuthEmail('missing@domain'), false);
assert.equal(isValidAuthEmail(''), false);
console.log('PASS: Email normalization and validation work cleanly');

// 3. Guarded client-side validation in FirebaseAuthService
async function runAsyncChecks() {
  await assert.rejects(
    () => FirebaseAuthService.signInWithEmail('bad-email', 'secret123'),
    (err: any) => err?.code === 'auth/invalid-email'
  );
  await assert.rejects(
    () => FirebaseAuthService.signInWithEmail('valid@example.com', ''),
    (err: any) => err?.code === 'auth/missing-password'
  );
  await assert.rejects(
    () => FirebaseAuthService.signUpWithEmail('bad-email', 'secret123', { name: 'Test' }),
    (err: any) => err?.code === 'auth/invalid-email'
  );
  await assert.rejects(
    () => FirebaseAuthService.signUpWithEmail('valid@example.com', '123', { name: 'Test' }),
    (err: any) => err?.code === 'auth/weak-password'
  );
  console.log('PASS: FirebaseAuthService rejects invalid email, empty password, and weak password cleanly');

  // 4. Comprehensive Firebase error-code mapping
  const invalidCredLogin = mapAuthError({ code: 'auth/invalid-credential' }, true);
  assert.equal(invalidCredLogin.action, 'forgot-password');
  assert.match(invalidCredLogin.message, /Incorrect email address or password/i);

  const wrongPass = mapAuthError({ code: 'auth/wrong-password' }, true);
  assert.equal(wrongPass.action, 'forgot-password');
  assert.match(wrongPass.message, /Incorrect password/i);

  const userNotFound = mapAuthError({ code: 'auth/user-not-found' }, true);
  assert.equal(userNotFound.action, 'switch-to-signup');
  assert.match(userNotFound.message, /No account was found/i);

  const emailExists = mapAuthError({ code: 'auth/email-already-in-use' }, false);
  assert.equal(emailExists.action, 'switch-to-login');
  assert.match(emailExists.message, /already exists/i);

  const disabled = mapAuthError({ code: 'auth/user-disabled' }, true);
  assert.match(disabled.message, /disabled/i);

  const rateLimited = mapAuthError({ code: 'auth/too-many-requests' }, true);
  assert.equal(rateLimited.action, 'forgot-password');
  assert.match(rateLimited.message, /Too many/i);

  const opNotAllowed = mapAuthError({ code: 'auth/operation-not-allowed' }, true);
  assert.match(opNotAllowed.message, /opportunity-ghana/i);

  const networkErr = mapAuthError({ code: 'auth/network-request-failed' }, true);
  assert.match(networkErr.message, /Network/i);
  console.log('PASS: All Firebase Auth error codes map to clear user messages and recovery actions');

  // 5. Render verification for login vs signup routes (Confirm Password present only on signup)
  const loginHtml = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(AuthPage, { mode: 'login', onNavigate: () => {} })
    )
  );
  assert.match(loginHtml, /Welcome Back/);
  assert.match(loginHtml, /Sign In to Opportunity Ghana/);
  assert.match(loginHtml, /Forgot Password\?/);
  assert.equal(loginHtml.includes('Confirm Password'), false, 'Login view must not render Confirm Password');

  const signupHtml = renderToString(
    React.createElement(
      AuthProvider,
      null,
      React.createElement(AuthPage, { mode: 'signup', onNavigate: () => {} })
    )
  );
  assert.match(signupHtml, /Create Your Account/);
  assert.match(signupHtml, /Confirm Password/);
  assert.match(signupHtml, /Full Name/);
  assert.match(signupHtml, /Create Account/);
  console.log('PASS: Login and Signup views render distinct modes with Confirm Password on registration');

  // 6. Live non-destructive check against Firebase project opportunity-ghana Identity Toolkit
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nonexistent-test-probe-000000@example.invalid',
        password: 'DiagnosticWrongPassword!123',
        returnSecureToken: true
      })
    }
  );
  const body = await res.json() as { error?: { message?: string } };
  assert.equal(res.status, 400);
  assert.ok(
    body?.error?.message === 'INVALID_LOGIN_CREDENTIALS' || body?.error?.message === 'EMAIL_NOT_FOUND',
    `Expected Email/Password provider to be enabled, got: ${body?.error?.message}`
  );
  console.log(`PASS: Live Firebase Email/Password provider is enabled on opportunity-ghana (${body.error?.message})`);

  console.log('ALL EMAIL AUTHENTICATION & ISOLATION TESTS PASSED!');
  process.exit(0);
}

runAsyncChecks().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
