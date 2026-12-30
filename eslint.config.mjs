import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import reactCompiler from "eslint-plugin-react-compiler";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    plugins: {
      "react-compiler": reactCompiler,
    },
    rules: {
      "react-compiler/react-compiler": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "@typescript-eslint/no-explicit-any": "off",
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{
        group: ["@heroui/react", "@heroui/react/*", "@number-flow/react"],
        message: "Use Alpha controls and financial components from @/components/ui.",
      }] }],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/app/{providers,LivePageClient}.tsx", "src/app/settings/SettingsClient.tsx",
      "src/components/ui/{BiometricSetupModal,BiometricToast}.tsx", "src/lib/theme.ts",
    ],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "ImportDeclaration[source.value=/^(@mui\\/|framer-motion)/]",
        message: "Use Alpha controls or motion/react. MUI remains only at existing privacy boundaries.",
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "storybook-static/**",
    ".cache/**",
    "next-env.d.ts",
    "android/**",
    "backtest/**",
    "backups/**",
    "scripts/**",
    "scratch/**",
    "eslint.config.mjs",
    "postcss.config.js",
    "next.config.ts",
    "capacitor.config.ts",
    "prisma.config.ts",
  ]),
]);

export default eslintConfig;
