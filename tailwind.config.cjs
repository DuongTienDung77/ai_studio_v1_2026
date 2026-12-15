/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/ai-studio/**/*.{ts,tsx}'],
  darkMode: ['class', '.ai-studio-host'],
  corePlugins: { preflight: false },
  theme: { extend: {} },
  plugins: [],
};
