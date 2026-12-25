import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  updateProfile,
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
import { User } from '../../types/database';
import { doc, getDoc, setDoc } from 'firebase/firestore';

function createPrimaryAuth(): Auth | null {
  if (!app || !isFirebaseConfigured) return null;
  try {
    if (typeof window !== 'undefined') {
      return initializeAuth(app, {
        persistence: [
          indexedDBLocalPersistence,
          browserLocalPersistence,
          browserSessionPersistence
        ],
        popupRedirectResolver: browserPopupRedirectResolver
      });
    }
    return getAuth(app);
  } catch {
    // Already initialized (e.g. hot reload / repeated import) — reuse the existing primary instance
    return getAuth(app);
  }
}

export const auth: Auth | null = createPrimaryAuth();

// Strictly in-memory cache for the admin's Google Sheets OAuth token (never stored in localStorage/sessionStorage)
let cachedSheetsAccessToken: string | null = null;
let cachedSheetsTokenExpiresAt = 0;

function getSecondarySheetsAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  const APP_NAME = 'opportunity-ghana-sheets-oauth';
  const existing = getApps().find((a) => a.name === APP_NAME);
  const secondaryApp: FirebaseApp = existing || initializeApp(firebaseConfig, APP_NAME);
  try {
    return initializeAuth(secondaryApp, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver
    });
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

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeAuthEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

export function isValidAuthEmail(email: string): boolean {
  return EMAIL_REGEX.test(normalizeAuthEmail(email));
}

function createAuthError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code?: string };
  err.code = code;
  return err;
}

function withTimeout<T>(promise: Promise<T>, ms = 3500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('firestore_timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface SignUpResult {
  fbUser: FirebaseUser;
  profile: User;
  profileSaved: boolean;
  profileError?: string;
}

export const FirebaseAuthService = {
  getAuthInstance(): Auth | null {
    return auth;
  },

  async signInWithEmail(email: string, password: string): Promise<FirebaseUser> {
    if (!auth) {
      throw createAuthError('auth/not-initialized', 'Authentication service is not initialized.');
    }
    const cleanEmail = normalizeAuthEmail(email);
    if (!cleanEmail || !isValidAuthEmail(cleanEmail)) {
      throw createAuthError('auth/invalid-email', 'Please enter a valid email address.');
    }
    if (!password) {
      throw createAuthError('auth/missing-password', 'Please enter your password.');
    }
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return cred.user;
  },

  async signUpWithEmail(
    email: string,
    password: string,
    userData: Partial<User>
  ): Promise<SignUpResult> {
    if (!auth) {
      throw createAuthError('auth/not-initialized', 'Authentication service is not initialized.');
    }
    const cleanEmail = normalizeAuthEmail(email);
    if (!cleanEmail || !isValidAuthEmail(cleanEmail)) {
      throw createAuthError('auth/invalid-email', 'Please enter a valid email address.');
    }
    if (!password || password.length < 6) {
      throw createAuthError('auth/weak-password', 'Password must be at least 6 characters long.');
    }

    const displayName = (userData.name || cleanEmail.split('@')[0] || 'Opportunity Seeker').trim();

    // Create the Firebase Authentication account first (throws auth/email-already-in-use if registered)
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    const fbUser = cred.user;

    // Best-effort update of Firebase Auth displayName so fallback profiles always carry the user's name
    if (displayName) {
      try {
        await withTimeout(updateProfile(fbUser, { displayName }), 2500);
      } catch (profileErr) {
        console.warn('[Opportunity Ghana] Non-blocking Auth displayName update note:', profileErr);
      }
    }

    const now = new Date().toISOString();
    const baseProfile: User = {
      id: fbUser.uid,
      name: displayName,
      email: fbUser.email || cleanEmail,
      photoURL: fbUser.photoURL || undefined,
      role: 'user', // Security: New self-registrations always default to standard user
      location: userData.location || 'Ghana',
      educationLevel: userData.educationLevel,
      university: userData.university,
      course: userData.course,
      graduationYear: userData.graduationYear,
      skills: userData.skills || [],
      careerInterests: userData.careerInterests || [],
      preferredOpportunityTypes: userData.preferredOpportunityTypes || [],
      preferredLocations: userData.preferredLocations || [],
      createdAt: now,
      updatedAt: now
    };

    // Safely persist Firestore user profile without risking duplicate accounts or overwriting an existing doc
    let profileSaved = false;
    let profileError: string | undefined;
    let finalProfile: User = baseProfile;

    if (db) {
      try {
        const userDocRef = doc(db, 'users', fbUser.uid);
        const existingSnap = await withTimeout(getDoc(userDocRef), 3000).catch(() => null);
        if (existingSnap && existingSnap.exists()) {
          const existingData = existingSnap.data() as Partial<User>;
          finalProfile = {
            ...baseProfile,
            ...existingData,
            id: fbUser.uid,
            email: existingData.email || baseProfile.email,
            name: existingData.name || baseProfile.name
          };
          profileSaved = true;
        } else {
          await withTimeout(setDoc(userDocRef, sanitizeForFirestore(baseProfile)), 4000);
          profileSaved = true;
        }
      } catch (err: any) {
        profileError = err?.message || 'Firestore profile sync deferred.';
        console.warn(
          '[Opportunity Ghana] Account created in Firebase Auth, but Firestore profile write could not complete immediately:',
          err
        );
      }
    }

    return {
      fbUser,
      profile: finalProfile,
      profileSaved,
      profileError
    };
  },

  /**
   * Non-blocking helper to backfill a missing Firestore user profile document
   * (e.g. if a previous signup succeeded in Auth while Firestore was temporarily unreachable).
   * Never overwrites an existing document or changes an existing user's role.
   */
  async ensureUserProfile(fbUser: FirebaseUser, seed?: Partial<User>): Promise<User | null> {
    if (!db || !fbUser?.uid) return null;
    try {
      const userDocRef = doc(db, 'users', fbUser.uid);
      const existingSnap = await withTimeout(getDoc(userDocRef), 3000);
      if (existingSnap.exists()) {
        const data = existingSnap.data() as Partial<User>;
        return {
          ...(data as User),
          id: fbUser.uid,
          name:
            data.name ||
            (data as { displayName?: string }).displayName ||
            fbUser.displayName ||
            fbUser.email?.split('@')[0] ||
            'Opportunity Seeker',
          email: data.email || fbUser.email || ''
        };
      }

      const now = new Date().toISOString();
      const newProfile: User = {
        id: fbUser.uid,
        name: seed?.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'Opportunity Seeker',
        email: fbUser.email || seed?.email || '',
        photoURL: fbUser.photoURL || seed?.photoURL || undefined,
        role: 'user',
        location: seed?.location || 'Ghana',
        educationLevel: seed?.educationLevel,
        university: seed?.university,
        course: seed?.course,
        graduationYear: seed?.graduationYear,
        skills: seed?.skills || [],
        careerInterests: seed?.careerInterests || [],
        preferredOpportunityTypes: seed?.preferredOpportunityTypes || [],
        preferredLocations: seed?.preferredLocations || [],
        createdAt: now,
        updatedAt: now
      };
      await withTimeout(setDoc(userDocRef, sanitizeForFirestore(newProfile)), 3500);
      return newProfile;
    } catch (err) {
      console.debug('[Opportunity Ghana] ensureUserProfile deferred:', err);
      return null;
    }
  },

  async signInWithGoogle(): Promise<{ fbUser: FirebaseUser; profile: User }> {
    if (!auth) {
      throw createAuthError('auth/not-initialized', 'Authentication service is not initialized.');
    }

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;
      let isAdminFromClaim = false;
      try {
        const tokenResult = await fbUser.getIdTokenResult();
        isAdminFromClaim = Boolean(tokenResult.claims?.admin || tokenResult.claims?.role === 'admin');
      } catch (claimErr) {
        console.warn('[Opportunity Ghana] Non-blocking claim read note after Google sign-in:', claimErr);
      }

      const fallbackProfile: User = {
        id: fbUser.uid,
        name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Opportunity Seeker',
        email: fbUser.email || '',
        photoURL: fbUser.photoURL || undefined,
        role: isAdminFromClaim ? 'admin' : 'user',
        location: 'Ghana',
        educationLevel: 'Undergraduate (Bachelor)',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      let profile: User = fallbackProfile;
      if (db) {
        try {
          const userDocRef = doc(db, 'users', fbUser.uid);
          const existing = await withTimeout(getDoc(userDocRef), 3000);
          if (existing.exists()) {
            const existingData = existing.data() as Partial<User>;
            profile = {
              ...fallbackProfile,
              ...existingData,
              id: fbUser.uid,
              name:
                existingData.name ||
                (existingData as { displayName?: string }).displayName ||
                fallbackProfile.name,
              email: existingData.email || fallbackProfile.email
            };
            if (isAdminFromClaim) {
              profile.role = 'admin';
            }
          } else {
            await withTimeout(setDoc(userDocRef, sanitizeForFirestore(fallbackProfile)), 3500);
          }
        } catch (firestoreErr) {
          console.warn('[Opportunity Ghana] Firestore profile lookup/create deferred after Google sign-in:', firestoreErr);
        }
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

  /**
   * Safely merges profile updates (e.g. photoURL, photoStorageKey, name, region, educationLevel)
   * without overwriting unrelated fields or touching the privileged 'role' field.
   */
  async updateUserProfile(
    uid: string,
    updates: Partial<Omit<User, 'id' | 'role' | 'email' | 'createdAt'>>
  ): Promise<string> {
    if (!db || !uid) {
      throw new Error('Database service is not ready. Please try again in a moment.');
    }
    const { role: _ignoredRole, id: _ignoredId, ...safeUpdates } = updates as Partial<User>;
    const updatedAt = new Date().toISOString();
    await withTimeout(
      setDoc(
        doc(db, 'users', uid),
        sanitizeForFirestore({ ...safeUpdates, updatedAt }),
        { merge: true }
      ),
      8000
    );
    return updatedAt;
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
    const sheetsAuth = getSecondarySheetsAuth();
    if (!sheetsAuth) {
      throw new Error('Google Sheets authorization service could not be initialized.');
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
      await fbSignOut(sheetsAuth).catch(() => {});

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
