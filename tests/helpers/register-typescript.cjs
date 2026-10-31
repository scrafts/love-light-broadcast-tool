const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (loadedModule, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  loadedModule._compile(outputText, filename);
};
