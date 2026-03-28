import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./contexts/AuthContext";
import CanvasPage from "./pages/CanvasPage";
import LoginPage from "./pages/LoginPage";
import CallbackPage from "./pages/CallbackPage";

function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          background: "#0f0c29",
          color: "#fff",
        }}
      >
        Loading...
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/" /> : <LoginPage />}
      />
      <Route path="/callback" element={<CallbackPage />} />
      <Route
        path="/"
        element={user ? <CanvasPage /> : <Navigate to="/login" />}
      />
    </Routes>
  );
}

export default App;
