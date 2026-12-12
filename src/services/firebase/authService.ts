import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as fbSignOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  User as FirebaseUser,
  Auth
} from 'firebase/auth';
import { app, firebaseConfig, isFirebaseConfigured } from './config';
import { db, sanitizeForFirestore } from './firestoreService';
import { User, UserRole } from '../../types/database';
import { doc, getDoc, setDoc } from 'firebase/firestore';

export const auth: Auth | null = (app && isFirebaseConfigured) ? getAuth(app) : null;

// Strictly in-memory cache for the admin's Google Sheets OAuth token (never stored in localStorage/sessionStorage)
let cachedSheetsAccessToken: string | null = null;
let cachedSheetsTokenExpiresAt = 0;

function getSecondarySheetsAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  const APP_NAME = 'opportunity-ghana-sheets-oauth';
  const existing = getApps().find((a) => a.name === APP_NAME);
  const secondaryApp: FirebaseApp = existing || initializeApp(firebaseConfig, APP_NAME);
  try {
    return initializeAuth(secondaryApp, { persistence: inMemoryPersistence });
  } catch {
    return getAuth(secondaryApp);
  }
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const sheetsGoogleProvider = new GoogleAuthProvider();
sheetsGoogleProvider.addScope('https://www.googleapis.com/auth/spreadsheets');
sheetsGoogleProvider.addScope('https://www.googleapis.com/auth/drive.file');
sheetsGoogleProvider.setCustomParameters({ prompt: 'consent' });

function withTimeout<T>(promise: Promise<T>, ms = 2500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('firestore_timeout')), ms))
  ]);
}

export const FirebaseAuthService = {
  getAuthInstance(): Auth | null {
    return auth;
  },

  async signInWithEmail(email: string, password: string): Promise<FirebaseUser | null> {
    if (!auth) {
      throw new Error('Authentication service is not initialized.');
    }
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return cred.user;
  },

  async signUpWithEmail(
    email: string,
    password: string,
    userData: Partial<User>
  ): Promise<FirebaseUser | null> {
    if (!auth) {
      throw new Error('Authentication service is not initialized.');
    }
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const fbUser = cred.user;

    // Save profile to existing Firestore users collection if db is available
    if (db) {
      try {
        const userDocRef = doc(db, 'users', fbUser.uid);
        const profile: User = {
          id: fbUser.uid,
          name: userData.name || fbUser.displayName || email.split('@')[0],
          email: fbUser.email || email,
          photoURL: fbUser.photoURL || undefined,
          role: 'user',
          location: userData.location || 'Ghana',
          educationLevel: userData.educationLevel,
          university: userData.university,
          course: userData.course,
          graduationYear: userData.graduationYear,
          skills: userData.skills || [],
          careerInterests: userData.careerInterests || [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        await withTimeout(setDoc(userDocRef, sanitizeForFirestore(profile), { merge: true }));
      } catch (err) {
        console.warn('[Opportunity Ghana] Could not write user profile to Firestore:', err);
      }
    }

    return fbUser;
  },

  async signInWithGoogle(): Promise<{ fbUser: FirebaseUser; profile: User }> {
    if (!auth) {
      throw new Error('Authentication service is not initialized.');
    }

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;
      const tokenResult = await fbUser.getIdTokenResult();
      const isAdminFromClaim = Boolean(tokenResult.claims?.admin);

      let profile: User;
      if (db) {
        try {
          const userDocRef = doc(db, 'users', fbUser.uid);
          const existing = await withTimeout(getDoc(userDocRef));
          if (existing.exists()) {
            profile = { ...existing.data(), id: fbUser.uid } as User;
            if (isAdminFromClaim) {
              profile.role = 'admin';
            }
          } else {
            profile = {
              id: fbUser.uid,
              name: fbUser.displayName || 'Opportunity Seeker',
              email: fbUser.email || '',
              photoURL: fbUser.photoURL || undefined,
              role: isAdminFromClaim ? 'admin' : 'user',
              location: 'Ghana',
              educationLevel: 'Undergraduate (Bachelor)',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            };
            await withTimeout(setDoc(userDocRef, sanitizeForFirestore(profile), { merge: true }));
          }
        } catch {
          profile = {
            id: fbUser.uid,
            name: fbUser.displayName || 'Opportunity Seeker',
            email: fbUser.email || '',
            photoURL: fbUser.photoURL || undefined,
            role: isAdminFromClaim ? 'admin' : 'user',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
        }
      } else {
        profile = {
          id: fbUser.uid,
          name: fbUser.displayName || 'Opportunity Seeker',
          email: fbUser.email || '',
          photoURL: fbUser.photoURL || undefined,
          role: isAdminFromClaim ? 'admin' : 'user',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
      }

      return { fbUser, profile };
    } catch (err: any) {
      if (err?.code === 'auth/unauthorized-domain' || err?.message?.includes('auth/unauthorized-domain')) {
        const hostname = typeof window !== 'undefined' ? window.location.hostname : 'unknown-domain';
        const enhancedError = new Error(
          `Firebase: Error (auth/unauthorized-domain). The domain "${hostname}" is not authorized for OAuth operations in your Firebase project "opportunity-ghana".`
        );
        (enhancedError as any).code = 'auth/unauthorized-domain';
        (enhancedError as any).hostname = hostname;
        (enhancedError as any).projectId = 'opportunity-ghana';
        throw enhancedError;
      }
      throw err;
    }
  },

  async signOut(): Promise<void> {
    if (auth) {
      await fbSignOut(auth);
    }
  },

  /**
   * Request official Firebase password reset email.
   * Securely handles user enumeration prevention: returns neutral success even if email is unknown.
   */
  async sendPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
    if (!auth) {
      throw new Error('Authentication service is not initialized.');
    }
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error('Please enter your email address.');
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }

    try {
      // Build continue URL back to Opportunity Ghana's reset password page
      const actionCodeSettings = typeof window !== 'undefined' ? {
        url: `${window.location.origin}/reset-password`,
        handleCodeInApp: true,
      } : undefined;

      try {
        await sendPasswordResetEmail(auth, cleanEmail, actionCodeSettings);
      } catch (err: any) {
        // If unauthorized-continue-uri error occurs (e.g. preview domain not yet in action url whitelist),
        // fallback to standard Firebase reset email without custom continue url.
        if (err?.code === 'auth/unauthorized-continue-uri') {
          await sendPasswordResetEmail(auth, cleanEmail);
        } else {
          throw err;
        }
      }

      return {
        success: true,
        message: 'If an account exists with this email, a password reset link has been sent.'
      };
    } catch (err: any) {
      // SECURITY: Avoid revealing whether an email is registered (account enumeration prevention)
      if (err?.code === 'auth/user-not-found') {
        return {
          success: true,
          message: 'If an account exists with this email, a password reset link has been sent.'
        };
      }
      if (err?.code === 'auth/invalid-email') {
        throw new Error('Please enter a valid email address.');
      }
      if (err?.code === 'auth/too-many-requests') {
        throw new Error('Too many requests. Please wait a few moments before trying again.');
      }
      throw new Error(err?.message || 'Could not send reset link. Please try again.');
    }
  },

  /**
   * Verify password reset action code (oobCode) from email link.
   * Returns the verified account email or throws expired/invalid error.
   */
  async verifyResetCode(code: string): Promise<string> {
    if (!auth) {
      throw new Error('Authentication service is not initialized.');
    }
    const cleanCode = (code || '').trim();
    if (!cleanCode) {
      throw new Error('Invalid or missing password reset link.');
    }

    try {
      const email = await verifyPasswordResetCode(auth, cleanCode);
      return email;
    } catch (err: any) {
      if (err?.code === 'auth/expired-action-code') {
        throw new Error('This password reset link has expired. Please request a new link.');
      }
      if (err?.code === 'auth/invalid-action-code') {
        throw new Error('This password reset link is invalid or has already been used.');
      }
      throw new Error(err?.message || 'Failed to verify reset link.');
    }
  },

  /**
   * Confirm password reset with Firebase Auth using new password.
   */
  async confirmPasswordReset(code: string, newPassword: string): Promise<void> {
    if (!auth) {
      throw new Error('Authentication service is not initialized.');
    }
    const cleanCode = (code || '').trim();
    if (!cleanCode) {
      throw new Error('Invalid or missing password reset link.');
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    try {
      await confirmPasswordReset(auth, cleanCode, newPassword);
    } catch (err: any) {
      if (err?.code === 'auth/expired-action-code') {
        throw new Error('This password reset link has expired. Please request a new link.');
      }
      if (err?.code === 'auth/invalid-action-code') {
        throw new Error('This password reset link is invalid or has already been used.');
      }
      if (err?.code === 'auth/weak-password') {
        throw new Error('Password is too weak. Please choose a stronger password.');
      }
      throw new Error(err?.message || 'Could not reset password. Please try again.');
    }
  },

  onAuthChanged(callback: (user: FirebaseUser | null) => void): () => void {
    if (!auth) {
      return () => {};
    }
    return onAuthStateChanged(auth, callback);
  },

  async getUserProfile(uid: string): Promise<User | null> {
    if (!db) return null;
    try {
      const snap = await withTimeout(getDoc(doc(db, 'users', uid)));
      if (snap.exists()) {
        return { ...snap.data(), id: uid } as User;
      }
    } catch (e) {
      console.debug('[Opportunity Ghana] Profile lookup fallback used:', e);
    }
    return null;
  },

  getCachedSheetsAccessToken(): string | null {
    if (!cachedSheetsAccessToken) return null;
    if (cachedSheetsTokenExpiresAt > 0 && Date.now() > cachedSheetsTokenExpiresAt) {
      cachedSheetsAccessToken = null;
      cachedSheetsTokenExpiresAt = 0;
      return null;
    }
    return cachedSheetsAccessToken;
  },

  clearCachedSheetsAccessToken(): void {
    cachedSheetsAccessToken = null;
    cachedSheetsTokenExpiresAt = 0;
  },

  async requestSheetsAccessToken(): Promise<{ accessToken: string; email: string }> {
    const sheetsAuth = getSecondarySheetsAuth() || auth;
    if (!sheetsAuth) {
      throw new Error('Authentication service is not initialized.');
    }

    try {
      const result = await signInWithPopup(sheetsAuth, sheetsGoogleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Google authorization succeeded but no access token was returned.');
      }

      const email = result.user.email || '';
      cachedSheetsAccessToken = credential.accessToken;
      cachedSheetsTokenExpiresAt = Date.now() + 55 * 60 * 1000;

      // Sign out only the isolated secondary instance so the admin's primary CMS session is untouched
      if (sheetsAuth !== auth) {
        await fbSignOut(sheetsAuth).catch(() => {});
      }

      return {
        accessToken: credential.accessToken,
        email
      };
    } catch (err: any) {
      if (err?.code === 'auth/unauthorized-domain' || err?.message?.includes('auth/unauthorized-domain')) {
        const hostname = typeof window !== 'undefined' ? window.location.hostname : 'unknown-domain';
        const enhanced = new Error(
          `Domain "${hostname}" is not in Firebase Authorized Domains for project "opportunity-ghana". Add it in Firebase Console -> Authentication -> Settings -> Authorized domains.`
        );
        (enhanced as any).code = 'auth/unauthorized-domain';
        throw enhanced;
      }
      if (err?.code === 'auth/popup-blocked') {
        const enhanced = new Error(
          'Your browser blocked the Google authorization popup. Please allow popups for this site and click "Connect Google Sheets" again.'
        );
        (enhanced as any).code = 'auth/popup-blocked';
        throw enhanced;
      }
      throw err;
    }
  }
};
