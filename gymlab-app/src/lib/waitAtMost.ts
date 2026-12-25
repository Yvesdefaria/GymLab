// F161 T8b: espera acotada para importaciones diferidas en caminos críticos
// (terminar/descartar/reset). Si la tarea no resuelve a tiempo, el llamador sigue;
// la promesa original conserva su catch y el timer se limpia siempre.
export const waitAtMost = async <T>(
  task: Promise<T>,
  timeoutMs: number,
): Promise<T | undefined> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      task,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), timeoutMs)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
