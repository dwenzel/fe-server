// The file the template engines are resolved from: this one, inside the server's source tree.
// CommonJS, so that its location is known without import.meta, which the test runner cannot load.
module.exports = __filename;
