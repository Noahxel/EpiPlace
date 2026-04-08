import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import type { User } from "../types";
import { exchangeCode, getMe } from "../services/api";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: () => void;
  logout: () => void;
  handleCallback: (code: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("auth_token");
    if (!token) {
      setLoading(false);
      return;
    }
    getMe()
      .then((res) => {
        if (res.success && res.data) {
          setUser(res.data);
          localStorage.setItem("user_id", res.data.id);
          localStorage.setItem("username", res.data.username);
        } else {
          localStorage.removeItem("auth_token");
          localStorage.removeItem("user_id");
          localStorage.removeItem("username");
        }
      })
      .catch(() => {
        localStorage.removeItem("auth_token");
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(() => {
    const gatewayUrl = (
      import.meta.env.VITE_API_GATEWAY_URL || "http://localhost:8080"
    ).replace(/\/+$/, "");
    window.location.href = `${gatewayUrl}/auth/login`;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("auth_token");
    localStorage.removeItem("user_id");
    localStorage.removeItem("username");
    setUser(null);
  }, []);

  const handleCallback = useCallback(async (code: string): Promise<boolean> => {
    const res = await exchangeCode(code);
    if (res.success && res.data) {
      localStorage.setItem("auth_token", res.data.token);
      localStorage.setItem("user_id", res.data.user.id);
      localStorage.setItem("username", res.data.user.username);
      setUser(res.data.user);
      return true;
    }
    return false;
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login, logout, handleCallback }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
