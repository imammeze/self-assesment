"use client";

import { Toaster } from "react-hot-toast";

export function ToastProvider() {
  return (
    <Toaster
      position="top-right"
      gutter={10}
      containerStyle={{ top: 72, right: 16 }}
      toastOptions={{
        duration: 5000,
        style: {
          background: "var(--surface)",
          color: "var(--ink)",
          border: "1px solid var(--line-strong)",
          borderRadius: "var(--radius-panel)",
          fontSize: "14px",
          boxShadow: "0 8px 24px rgba(10, 34, 69, 0.12)",
        },
        success: {
          iconTheme: {
            primary: "var(--success-text)",
            secondary: "#ffffff",
          },
        },
        error: {
          iconTheme: {
            primary: "var(--danger)",
            secondary: "#ffffff",
          },
        },
      }}
    />
  );
}
