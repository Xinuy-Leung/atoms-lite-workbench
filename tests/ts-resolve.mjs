import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../src');

function resolveTsTarget(baseDir, specifier) {
  const rawPath = specifier.startsWith('@/')
    ? resolve(ROOT_SRC, specifier.slice(2))
    : resolve(baseDir, specifier);

  const candidates = [
    rawPath,
    `${rawPath}.ts`,
    `${rawPath}.tsx`,
    resolve(rawPath, 'index.ts'),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('@/')) &&
      context.parentURL
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL));
      const hit = resolveTsTarget(parentDir, specifier);
      if (hit) {
        return { url: pathToFileURL(hit).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});
