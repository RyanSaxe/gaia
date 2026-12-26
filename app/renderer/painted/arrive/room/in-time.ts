/** What comes, or nothing if it fails or takes longer than so many milliseconds. */
export async function inTime<T>(
  coming: Promise<T>,
  patience: number,
): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), patience);
  });
  try {
    return await Promise.race([coming, late]);
  } catch (error) {
    console.error(`gaia: something in the room is missing: ${String(error)}`);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
