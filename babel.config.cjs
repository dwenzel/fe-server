/**
 * Babel configuration for Jest tests and ES modules
 */

module.exports = {
  presets: [
    [
      '@babel/preset-env',
      {
        targets: {
          node: 'current',
        },
        modules: 'auto'
      },
    ],
  ],
  // import.meta is parsed without a plugin since Babel 7.10
  // Support ESM features
  assumptions: {
    superIsCallableConstructor: false,
  }
};