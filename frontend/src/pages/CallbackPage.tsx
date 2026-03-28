import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export default function CallbackPage() {
  const [params] = useSearchParams();
  const { handleCallback } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const code = params.get("code");
    if (!code) {
      navigate("/login");
      return;
    }
    handleCallback(code).then((success) => {
      navigate(success ? "/" : "/login");
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        height: "100vh",
        background: "#0f0c29",
        color: "#fff",
        fontFamily: "sans-serif",
      }}
    >
      <p>Authenticating...</p>
    </div>
  );
}
