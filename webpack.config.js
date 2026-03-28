//@ts-check
'use strict';

const path = require('path');

/** Real file path — NodeTargetPlugin matches `dependency.request === 'punycode'`, not only `resolveData.request`. */
const punycodeUserland = path.join(
  __dirname,
  'node_modules',
  'punycode',
  'punycode.js',
);

/** Rewrites bare `punycode` so webpack does not emit `require("punycode")` (Node DEP0040). */
class PunycodeUserlandResolvePlugin {
  /**
   * @param {import('webpack').Compiler} compiler
   */
  apply(compiler) {
    compiler.hooks.normalModuleFactory.tap(
      'PunycodeUserlandResolvePlugin',
      (nmf) => {
        nmf.hooks.beforeResolve.tap('PunycodeUserlandResolvePlugin', (data) => {
          const dep = data.dependencies[0];
          if (
            dep &&
            (dep.request === 'punycode' || dep.request === 'node:punycode')
          ) {
            dep.request = punycodeUserland;
            data.request = punycodeUserland;
          }
        });
      },
    );
  }
}

/** @typedef {import('webpack').Configuration} WebpackConfig */

/** @type {WebpackConfig} */
const extensionConfig = {
  name: 'extension',
  target: 'node',
  mode: 'none',
  entry: './src/extension.ts',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'extension.js',
    libraryTarget: 'commonjs2',
  },
  externals: {
    vscode: 'commonjs vscode',
  },
  plugins: [new PunycodeUserlandResolvePlugin()],
  resolve: {
    extensions: ['.ts', '.js'],
    alias: {
      punycode: punycodeUserland,
    },
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        use: [{ loader: 'ts-loader' }],
      },
    ],
  },
  devtool: 'nosources-source-map',
  infrastructureLogging: {
    level: 'log',
  },
};

/** @type {WebpackConfig} */
const webviewConfig = {
  name: 'webview',
  target: 'web',
  mode: 'none',
  entry: './src/webview/chatMain.ts',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'chatMain.js',
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        use: [
          {
            loader: 'ts-loader',
            options: {
              compilerOptions: {
                module: 'ES2022',
                target: 'ES2022',
                lib: ['ES2022', 'DOM'],
                moduleResolution: 'node',
                esModuleInterop: true,
                allowSyntheticDefaultImports: true,
              },
            },
          },
        ],
      },
    ],
  },
  devtool: false,
};

module.exports = [extensionConfig, webviewConfig];
