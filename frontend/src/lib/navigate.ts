// A tiny wrapper so tests can replace it (jsdom cannot really navigate)
export function navigate(url: string): void {
  window.location.assign(url);
}