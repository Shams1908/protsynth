import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

/**
 * ESLint flat config.
 *
 * Next.js 16 removed `next lint`, so linting runs through the ESLint CLI.
 * `eslint-config-next` is still the v15 line (legacy preset objects), so its
 * presets are bridged into flat config via `FlatCompat` to keep the existing
 * `next/core-web-vitals` + `next/typescript` rule set unchanged.
 */
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [".next/**", "out/**", "build/**", "next-env.d.ts"],
  },
];

export default eslintConfig;