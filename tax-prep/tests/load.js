/* Loads the logic modules in the same order as index.html, without a browser. */
['taxdata', 'rules', 'parse', 'reconcile', 'calc', 'store', 'actions', 'export', 'demo'].forEach((name) => require('../js/' + name + '.js'));
module.exports = globalThis.TaxApp;
