/**
 * Where the reader stopped, kept in this browser only (localStorage). Nothing is sent to the server and
 * nothing breaks when storage is blocked: reading simply starts from the beginning.
 */
const key = (slug: string, format: string) => `cookshelf:reader:${slug}:${format}`

export function loadPosition(slug: string, format: string): string | null {
  try {
    return window.localStorage.getItem(key(slug, format))
  } catch {
    return null
  }
}

export function savePosition(slug: string, format: string, value: string): void {
  try {
    window.localStorage.setItem(key(slug, format), value)
  } catch {
    // storage full or blocked: ignore
  }
}
