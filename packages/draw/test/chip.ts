/** A graphics chip that takes everything and draws nothing, for tests of what is reckoned beside the drawing. */
export function idleChip(): WebGL2RenderingContext {
  const answers: Readonly<Record<string, unknown>> = {
    getExtension: null,
    getProgramParameter: 0,
    isContextLost: true,
  };
  return new Proxy({} as WebGL2RenderingContext, {
    get: (_, name): unknown => {
      const asked = String(name);
      if (/^[A-Z_0-9]+$/.test(asked)) return asked;
      return (): unknown =>
        asked in answers ? answers[asked] : { made: asked };
    },
  });
}
