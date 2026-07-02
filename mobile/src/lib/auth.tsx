import React, { createContext, useContext, useEffect, useState } from "react";
import { getToken, login as apiLogin, logout as apiLogout } from "@/lib/api";

type AuthState = {
  ready: boolean;
  authenticated: boolean;
  username: string | null;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  ready: false,
  authenticated: false,
  username: null,
  signIn: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    getToken().then(token => {
      setAuthenticated(Boolean(token));
      setReady(true);
    });
  }, []);

  const signIn = async (user: string, password: string) => {
    const result = await apiLogin(user, password);
    setUsername(result.username);
    setAuthenticated(true);
  };

  const signOut = async () => {
    await apiLogout();
    setAuthenticated(false);
    setUsername(null);
  };

  return (
    <AuthContext.Provider value={{ ready, authenticated, username, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  return useContext(AuthContext);
}
