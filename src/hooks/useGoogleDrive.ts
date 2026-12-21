import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  clearCachedDriveToken,
  initDriveAuth,
  signInForGoogleDrive,
  signOutGoogleDrive,
} from '../utils/googleDrive';

export interface GoogleDriveAuthState {
  isCheckingAuth: boolean;
  needsAuth: boolean;
  user: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authNotice: string | null;
  connect: () => Promise<string | null>;
  disconnect: () => Promise<void>;
  markUnauthorized: (notice?: string) => void;
}

export function useGoogleDriveAuth(
  onSignedInUser?: (user: User) => void,
  onSignedOut?: () => void
): GoogleDriveAuthState {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      (signedInWithoutToken) => {
        setUser(signedInWithoutToken);
        setAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const connect = useCallback(async (): Promise<string | null> => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await signInForGoogleDrive();
      setUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      onSignedInUser?.(result.user);
      return result.accessToken;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (msg.includes('popup-closed-by-user')) {
        setAuthNotice('Sign-in was closed before finishing. Click "Sign in with Google" to try again.');
      } else if (msg.includes('popup-blocked')) {
        setAuthNotice('Your browser blocked the sign-in popup. Please allow pop-ups and try again.');
      } else if (msg.includes('unauthorized-domain')) {
        setAuthNotice('This website domain is not yet authorized for Google Sign-In.');
      } else {
        setAuthNotice(msg);
      }
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, [onSignedInUser]);

  const disconnect = useCallback(async () => {
    await signOutGoogleDrive();
    setUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setAuthNotice(null);
    onSignedOut?.();
  }, [onSignedOut]);

  const markUnauthorized = useCallback((notice?: string) => {
    clearCachedDriveToken();
    setAccessToken(null);
    setNeedsAuth(true);
    setAuthNotice(
      notice || 'Your Google Drive session expired. Please sign in with Google again.'
    );
  }, []);

  return {
    isCheckingAuth,
    needsAuth,
    user,
    accessToken,
    isSigningIn,
    authNotice,
    connect,
    disconnect,
    markUnauthorized,
  };
}
