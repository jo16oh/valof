// Spelled `process.env.NODE_ENV` in full with nothing in front of it: a bundler's `define` and
// Vite's dev server replace that spelling alone, and a `typeof process` guard would be decided
// before the replaced expression is reached, which switches every check off in a browser.
declare const process: { readonly env: { readonly NODE_ENV?: string } };

export const development = process.env.NODE_ENV !== "production";
