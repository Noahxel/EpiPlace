import { useAuth } from "../contexts/AuthContext";

export default function LoginPage() {
  const { login } = useAuth();

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        height: "100vh",
        background: "linear-gradient(135deg, #0f0c29, #302b63, #24243e)",
        color: "#fff",
        fontFamily: "sans-serif",
      }}
    >
      <h1 style={{ fontSize: 48, marginBottom: 8 }}>🎨 EpiPlace</h1>
      <p style={{ color: "#aaa", marginBottom: 32, fontSize: 18 }}>
        Collaborative Pixel Canvas
      </p>
      <button
        onClick={login}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          background: "#5865F2",
          color: "#fff",
          border: "none",
          borderRadius: 8,
          padding: "14px 28px",
          fontSize: 16,
          fontWeight: "bold",
          cursor: "pointer",
          transition: "background 0.2s",
        }}
        onMouseOver={(e) => (e.currentTarget.style.background = "#4752C4")}
        onMouseOut={(e) => (e.currentTarget.style.background = "#5865F2")}
      >
        <svg width="24" height="18" viewBox="0 0 24 18" fill="white">
          <path d="M20.317 1.492a19.7 19.7 0 0 0-4.885-1.516.074.074 0 0 0-.079.038c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.038A19.7 19.7 0 0 0 3.677 1.492a.07.07 0 0 0-.032.028C.533 6.093-.32 10.555.099 14.961a.08.08 0 0 0 .031.055 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10 10 0 0 0 .372-.292.074.074 0 0 1 .078-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.098.246.198.373.293a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.03zM8.02 12.278c-1.183 0-2.157-1.086-2.157-2.419s.955-2.419 2.157-2.419c1.21 0 2.176 1.095 2.157 2.42 0 1.332-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419s.955-2.419 2.157-2.419c1.21 0 2.176 1.095 2.157 2.42 0 1.332-.946 2.418-2.157 2.418z" />
        </svg>
        Login with Discord
      </button>
      <p style={{ color: "#666", marginTop: 48, fontSize: 13 }}>
        Epitech — Cloud-Native & Serverless Project
      </p>
    </div>
  );
}
