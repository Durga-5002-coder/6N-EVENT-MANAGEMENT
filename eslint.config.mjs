import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'public/js/firebase-bundle.js'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
