import js from '@eslint/js'
import ts from 'typescript-eslint'
import hooks from 'eslint-plugin-react-hooks'

export default ts.config(
  { ignores: ['**/node_modules/**', '**/.output/**', '**/.nitro/**', '**/.turbo/**', '**/routeTree.gen.ts', 'playwright-report/**', 'test-results/**'] },
  { files: ['**/*.{ts,tsx}'], extends: [js.configs.recommended, ...ts.configs.recommended] },
  {
    files: ['**/*.tsx', 'apps/web/src/editor/useRender.ts'],
    plugins: { 'react-hooks': hooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
  },
)
