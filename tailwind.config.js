/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"] ,
  theme: {
    extend: {
      colors: {
        neonCyan: "#00f3ff",
        neonMagenta: "#ff00ff",
        deepSpace: "#05050a",
        void: "#0a0a12"
      },
      boxShadow: {
        neon: "0 0 12px rgba(0,243,255,0.7), 0 0 36px rgba(255,0,255,0.4)",
        magenta: "0 0 18px rgba(255,0,255,0.6)"
      },
      keyframes: {
        flicker: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.85" },
          "70%": { opacity: "0.95" }
        },
        scan: {
          "0%": { backgroundPosition: "0 0" },
          "100%": { backgroundPosition: "0 100%" }
        },
        feedScroll: {
          "0%": { transform: "translateY(0)" },
          "100%": { transform: "translateY(-50%)" }
        },
        pulseNeon: {
          "0%, 100%": { boxShadow: "0 0 12px rgba(0,243,255,0.7), 0 0 40px rgba(255,0,255,0.35)" },
          "50%": { boxShadow: "0 0 20px rgba(0,243,255,0.9), 0 0 60px rgba(255,0,255,0.55)" }
        }
      },
      animation: {
        flicker: "flicker 2.5s infinite",
        scan: "scan 8s linear infinite",
        feed: "feedScroll 18s linear infinite",
        pulseNeon: "pulseNeon 3.5s ease-in-out infinite"
      }
    }
  },
  plugins: []
};
