// Reads a stage file fresh from disk (also right after writing it).
export default async (n) => (await import(`../src/shared/stages/${String(n).padStart(2, '0')}.js?t=${Date.now()}`)).default
