import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { User, UserRole } from '../types/database';
import { isFirebaseConfigured } from './firebase/config';
import { FirebaseAuthService } from './firebase/authService';
import { SavedService } from './savedService';

interface AuthContextType {
  currentUser: User | null;
  firebaseUser: any;
  claims: Record<string, any>;
  loading: boolean;
  authInitialized: boolean;
  isFirebaseActive: boolean;
  loginWithPassword: (email: string, pass: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  signup: (userData: Partial<User>, password?: string) => Promise<void>;
  logout: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<{ success: boolean; message: string }>;
  verifyResetCode: (code: string) => Promise<string>;
  confirmPasswordReset: (code: string, newPass: string) => Promise<void>;
  refreshClaims: () => Promise<boolean>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  updateCurrentUserProfile: (updates: Partial<Omit<User, 'id' | 'role' | 'email' | 'createdAt'>>) => Promise<void>;
  isAdmin: boolean;
  isEditorOrAdmin: boolean;
}

function evaluateVerifiedRole(userClaims: Record<string, any>, profileRole?: string): UserRole {
  const isClaimAdmin = userClaims.admin === true || userClaims.role === 'admin';
  const isDocAdmin = profileRole === 'admin';
  if (isClaimAdmin || isDocAdmin) return 'admin';

  const isClaimEditor = userClaims.editor === true || userClaims.role === 'editor';
  const isDocEditor = profileRole === 'editor';
  if (isClaimEditor || isDocEditor) return 'editor';

  if (profileRole === 'moderator' || profileRole === 'organization') {
    return profileRole;
  }
  return 'user';
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem('opp_gh_auth_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          parsed &&
          parsed.id &&
          !parsed.id.startsWith('user-demo-') &&
          !parsed.id.startsWith('user-mock-') &&
          !parsed.email?.includes('example.com')
        ) {
          return {
            ...parsed,
            name: parsed.name || parsed.displayName || parsed.fullName || parsed.email?.split('@')[0] || 'Opportunity Seeker',
            email: parsed.email || ''
          };
        }
      }
    } catch {
      // ignore parsing error
    }
    return null;
  });

  const [firebaseUser, setFirebaseUser] = useState<any>(null);
  const [claims, setClaims] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState<boolean>(false);
  const [authInitialized, setAuthInitialized] = useState<boolean>(!isFirebaseConfigured);

  const getIdToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    const authInstance = FirebaseAuthService.getAuthInstance();
    const activeUser = authInstance?.currentUser || firebaseUser;
    if (!activeUser) return null;
    try {
      return await activeUser.getIdToken(forceRefresh);
    } catch (err) {
      console.warn('[Opportunity Ghana] Failed to get ID token:', err);
      return null;
    }
  }, [firebaseUser]);

  // Sync basic user info to localStorage and initialize SavedService
  useEffect(() => {
    if (currentUser && currentUser.id) {
      localStorage.setItem('opp_gh_auth_user', JSON.stringify(currentUser));
      SavedService.initForUser(currentUser.id, getIdToken).catch((err) => {
        console.warn('[SavedService] initForUser error:', err);
      });
    } else if (!currentUser) {
      localStorage.removeItem('opp_gh_auth_user');
      SavedService.clearUser();
    }
  }, [currentUser, getIdToken]);

  // Read Firebase auth state and custom claims
  useEffect(() => {
    if (isFirebaseConfigured) {
      // Safety timeout to ensure authInitialized never gets stuck
      const timer = setTimeout(() => {
        setAuthInitialized(true);
      }, 4000);

      const unsubscribe = FirebaseAuthService.onAuthChanged(async (fbUser) => {
        setFirebaseUser(fbUser);
        if (fbUser) {
          const fallbackUser: User = {
            id: fbUser.uid,
            name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Opportunity Seeker',
            email: fbUser.email || '',
            photoURL: fbUser.photoURL || undefined,
            role: 'user',
            location: 'Ghana',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };

          try {
            let userClaims: Record<string, any> = {};
            try {
              const tokenResult = await fbUser.getIdTokenResult();
              userClaims = tokenResult.claims || {};
              setClaims(userClaims);
            } catch (claimErr) {
              console.warn('[Opportunity Ghana] Non-blocking Auth claim read notice:', claimErr);
            }

            const profile = await FirebaseAuthService.getUserProfile(fbUser.uid);

            setCurrentUser((prev) => {
              const sameUserPrev = prev && prev.id === fbUser.uid ? prev : null;
              const verifiedRole = evaluateVerifiedRole(userClaims, profile?.role || sameUserPrev?.role);

              if (profile) {
                return {
                  ...fallbackUser,
                  ...(sameUserPrev || {}),
                  ...profile,
                  id: fbUser.uid,
                  name:
                    profile.name ||
                    (profile as unknown as { displayName?: string; fullName?: string }).displayName ||
                    (profile as unknown as { fullName?: string }).fullName ||
                    sameUserPrev?.name ||
                    fallbackUser.name,
                  email: profile.email || fallbackUser.email,
                  role: verifiedRole
                };
              }

              // Preserve richer in-memory signup/cached fields for the same UID while profile sync finishes
              if (sameUserPrev) {
                return {
                  ...fallbackUser,
                  ...sameUserPrev,
                  id: fbUser.uid,
                  email: fbUser.email || sameUserPrev.email,
                  role: verifiedRole
                };
              }

              return {
                ...fallbackUser,
                role: verifiedRole
              };
            });
          } catch (err) {
            console.warn('[Opportunity Ghana] Auth state evaluation notice:', err);
            setCurrentUser((prev) => (prev && prev.id === fbUser.uid ? prev : fallbackUser));
          } finally {
            clearTimeout(timer);
            setAuthInitialized(true);
          }
        } else {
          setClaims({});
          setCurrentUser(null);
          clearTimeout(timer);
          setAuthInitialized(true);
        }
      });
      return () => {
        clearTimeout(timer);
        unsubscribe();
      };
    } else {
      setAuthInitialized(true);
    }
  }, []);

  const refreshClaims = useCallback(async (): Promise<boolean> => {
    const authInstance = FirebaseAuthService.getAuthInstance();
    const activeUser = authInstance?.currentUser || firebaseUser;
    if (!activeUser) return false;

    setLoading(true);
    try {
      // Force token refresh from Firebase Auth server
      const tokenResult = await activeUser.getIdTokenResult(true);
      const userClaims = tokenResult.claims || {};
      setClaims(userClaims);

      const profile = await FirebaseAuthService.getUserProfile(activeUser.uid);

      let isAuthorized = false;
      setCurrentUser((prev) => {
        const sameUserPrev = prev && prev.id === activeUser.uid ? prev : null;
        const verifiedRole = evaluateVerifiedRole(userClaims, profile?.role || sameUserPrev?.role);
        isAuthorized = verifiedRole === 'admin' || verifiedRole === 'editor';
        if (!sameUserPrev) return prev;
        return {
          ...sameUserPrev,
          ...(profile || {}),
          name: profile?.name || sameUserPrev.name || activeUser.displayName || activeUser.email?.split('@')[0] || 'Opportunity Seeker',
          email: profile?.email || sameUserPrev.email || activeUser.email || '',
          role: verifiedRole
        };
      });

      return isAuthorized;
    } catch (err) {
      console.warn('[Opportunity Ghana] Token claim refresh error:', err);
      return false;
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  const loginWithPassword = async (email: string, pass: string) => {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !pass) {
      throw new Error('Please enter both your email and password.');
    }
    setLoading(true);
    try {
      const fbUser = await FirebaseAuthService.signInWithEmail(cleanEmail, pass);
      setFirebaseUser(fbUser);

      const fallbackUser: User = {
        id: fbUser.uid,
        name: fbUser.displayName || cleanEmail.split('@')[0] || 'Opportunity Seeker',
        email: fbUser.email || cleanEmail,
        photoURL: fbUser.photoURL || undefined,
        role: 'user',
        location: 'Ghana',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      // Use the fresh token already returned by signInWithEmailAndPassword (non-blocking)
      let userClaims: Record<string, any> = {};
      try {
        const tokenResult = await fbUser.getIdTokenResult();
        userClaims = tokenResult.claims || {};
        setClaims(userClaims);
      } catch (claimErr) {
        console.warn('[Opportunity Ghana] Non-blocking claim read note after email sign-in:', claimErr);
      }

      // Retrieve Firestore profile without ever blocking or failing an already-authenticated login
      const profile = await FirebaseAuthService.getUserProfile(fbUser.uid).catch((profileErr) => {
        console.warn('[Opportunity Ghana] Non-blocking profile fetch error after sign-in:', profileErr);
        return null;
      });

      const verifiedRole = evaluateVerifiedRole(userClaims, profile?.role);

      if (profile) {
        setCurrentUser({
          ...fallbackUser,
          ...profile,
          id: fbUser.uid,
          name:
            profile.name ||
            (profile as unknown as { displayName?: string; fullName?: string }).displayName ||
            (profile as unknown as { fullName?: string }).fullName ||
            fallbackUser.name,
          email: profile.email || fallbackUser.email,
          role: verifiedRole
        });
      } else {
        setCurrentUser({
          ...fallbackUser,
          role: verifiedRole
        });
        // Best-effort background backfill if this existing Auth user has no Firestore profile yet
        FirebaseAuthService.ensureUserProfile(fbUser, fallbackUser).catch(() => {});
      }
    } finally {
      setLoading(false);
    }
  };

  const loginWithGoogle = async () => {
    setLoading(true);
    try {
      const { fbUser, profile } = await FirebaseAuthService.signInWithGoogle();
      setFirebaseUser(fbUser);

      let userClaims: Record<string, any> = {};
      try {
        const tokenResult = await fbUser.getIdTokenResult();
        userClaims = tokenResult.claims || {};
        setClaims(userClaims);
      } catch (claimErr) {
        console.warn('[Opportunity Ghana] Non-blocking claim read note after Google sign-in:', claimErr);
      }

      const verifiedRole = evaluateVerifiedRole(userClaims, profile?.role);
      setCurrentUser({
        ...profile,
        id: fbUser.uid,
        name: profile.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'Opportunity Seeker',
        email: profile.email || fbUser.email || '',
        role: verifiedRole
      });
    } finally {
      setLoading(false);
    }
  };

  const signup = async (userData: Partial<User>, password?: string) => {
    const cleanEmail = (userData.email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new Error('Valid email address and password are required to register.');
    }
    setLoading(true);
    try {
      const { fbUser, profile, profileSaved, profileError } = await FirebaseAuthService.signUpWithEmail(
        cleanEmail,
        password,
        { ...userData, email: cleanEmail }
      );
      setFirebaseUser(fbUser);
      setClaims({});
      setCurrentUser(profile);

      if (!profileSaved) {
        console.warn('[Opportunity Ghana] Signup completed in Auth; Firestore profile will sync on retry:', profileError);
        // Attempt one non-blocking background backfill in case it was a transient network hiccup
        FirebaseAuthService.ensureUserProfile(fbUser, profile).catch(() => {});
      }
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      await FirebaseAuthService.signOut();
    } catch (err) {
      console.error('Firebase sign out error:', err);
    } finally {
      SavedService.clearUser();
      setFirebaseUser(null);
      setClaims({});
      setCurrentUser(null);
      setLoading(false);
    }
  };

  const sendPasswordReset = useCallback(async (email: string) => {
    return await FirebaseAuthService.sendPasswordReset(email);
  }, []);

  const verifyResetCode = useCallback(async (code: string) => {
    return await FirebaseAuthService.verifyResetCode(code);
  }, []);

  const confirmPasswordReset = useCallback(async (code: string, newPass: string) => {
    return await FirebaseAuthService.confirmPasswordReset(code, newPass);
  }, []);

  const updateCurrentUserProfile = useCallback(
    async (updates: Partial<Omit<User, 'id' | 'role' | 'email' | 'createdAt'>>) => {
      const authInstance = FirebaseAuthService.getAuthInstance();
      const uid = authInstance?.currentUser?.uid || currentUser?.id;
      if (!uid) {
        throw new Error('You must be signed in to update your profile.');
      }
      const { role: _ignoredRole, id: _ignoredId, ...safeUpdates } = updates as Partial<User>;
      const updatedAt = await FirebaseAuthService.updateUserProfile(uid, safeUpdates);
      setCurrentUser((prev) =>
        prev && prev.id === uid
          ? {
              ...prev,
              ...safeUpdates,
              updatedAt
            }
          : prev
      );
    },
    [currentUser?.id]
  );

  // Authoritative authorization: Evaluated from Firebase Auth custom claims and verified role
  const isAdmin = Boolean(
    claims.admin === true ||
    claims.role === 'admin' ||
    currentUser?.role === 'admin'
  );
  const isEditorOrAdmin = Boolean(
    claims.admin === true ||
    claims.editor === true ||
    claims.role === 'admin' ||
    claims.role === 'editor' ||
    currentUser?.role === 'admin' ||
    currentUser?.role === 'editor'
  );

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        firebaseUser,
        claims,
        loading,
        authInitialized,
        isFirebaseActive: isFirebaseConfigured,
        loginWithPassword,
        loginWithGoogle,
        signup,
        logout,
        sendPasswordReset,
        verifyResetCode,
        confirmPasswordReset,
        refreshClaims,
        getIdToken,
        updateCurrentUserProfile,
        isAdmin,
        isEditorOrAdmin
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
