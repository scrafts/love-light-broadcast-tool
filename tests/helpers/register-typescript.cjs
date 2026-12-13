const fs = require('node:fs');
const ts = require('typescript');
const register = (loadedModule, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  loadedModule._compile(outputText, filename);
};
require.extensions['.ts'] = register;
require.extensions['.tsx'] = register;
