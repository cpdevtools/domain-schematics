/* global exports */
// The test collection's schematic: writes made.txt, so a test can tell it ran.
exports.make = (options) => (tree) => {
  tree.create(`${options.folder ?? '.'}/made.txt`, `${options.name}\n`);
};
