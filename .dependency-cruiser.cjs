// Onion contracts (vibey gate 5, TypeScript edition). Mirrors vibey's .importlinter:
// onion-layers, domain-independence, application-independence, interfaces-declare-only.
// Dependencies point inward: apps -> infrastructure -> application -> domain.
// `platform` (the vibey-bootstrap port) is a leaf that only infrastructure and apps may use.

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-independence',
      comment:
        'domain is pure TypeScript: no other layer, no third-party package, no Node built-in.',
      severity: 'error',
      from: { path: '^packages/domain/' },
      to: {
        pathNot: '^packages/domain/',
      },
    },
    {
      name: 'application-independence',
      comment: 'application sees only domain (and itself); adapters live in infrastructure.',
      severity: 'error',
      from: { path: '^packages/application/' },
      to: {
        pathNot: ['^packages/application/', '^packages/domain/'],
      },
    },
    {
      name: 'platform-is-a-leaf',
      comment: 'platform ports vibey-bootstrap primitives; it depends on no layer.',
      severity: 'error',
      from: { path: '^packages/platform/' },
      to: { path: '^packages/(domain|application|infrastructure)/' },
    },
    {
      name: 'onion-layers',
      comment: 'Inner layers never import outer ones or apps.',
      severity: 'error',
      from: { path: '^packages/(domain|application|infrastructure)/' },
      to: { path: '^apps/' },
    },
    {
      name: 'interfaces-declare-only',
      comment:
        'An interfaces/ module declares types; it imports only other interfaces or domain types.',
      severity: 'error',
      from: { path: '/interfaces/' },
      to: {
        pathNot: ['/interfaces/', '^packages/domain/'],
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'default'] },
    exclude: { path: '(^|/)(test|node_modules|coverage|dist|\\.next)/' },
  },
};
