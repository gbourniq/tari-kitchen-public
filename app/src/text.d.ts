// A stylesheet is imported as its text, by the one rule of app/wrangler.jsonc (« rules », type Text): no bundler step.
declare module "*.css" {
  const text: string;
  export default text;
}

// Her page's script (src/page/*.mjs) is imported the same way, as its text, and served as it is.
declare module "*.mjs" {
  const text: string;
  export default text;
}

// An example's picture is imported as its bytes, by the second rule (type Data).
declare module "*.jpg" {
  const bytes: ArrayBuffer;
  export default bytes;
}
