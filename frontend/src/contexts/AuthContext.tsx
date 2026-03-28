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

const DEV_MODE = import.meta.env.VITE_DEV_MODE === "true";

const DEV_USER: User = {
  id: "dev-user-123",
  username: "DevUser",
  avatar: "",
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(DEV_MODE ? DEV_USER : null);
  const [loading, setLoading] = useState(!DEV_MODE);

  useEffect(() => {
    if (DEV_MODE) return;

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
    const apiBase =
      import.meta.env.VITE_API_BASE_URL || "http://localhost:8080";
    window.location.href = `${apiBase}/auth/login`;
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
