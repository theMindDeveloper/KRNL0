// Vite `?raw` / `?inline` imports (brandHtml.ts).
declare module '*.svg?raw' {
  const src: string;
  export default src;
}
