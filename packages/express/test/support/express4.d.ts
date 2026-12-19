// `express4` is Express 4 installed under another name, for the tests that
// run against both majors.
declare module 'express4' {
  import express from 'express';
  export default express;
}
