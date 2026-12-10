import type { Tree } from '@angular-devkit/schematics';
import { domain } from '../domain';
import { extractDomain } from '../extract-domain';
import { move, performMove, planFromOptions } from './index';
import { loadTsWorkspace, workspace, workspacePackages } from '../../kit';
import { fakeWorkspace, run } from '../../testing/workspace';

/** cart: data holds a service and a type the ui needs; feature uses both; products uses cart's model. */
async function layered(): Promise<Tree> {
  let tree = await fakeWorkspace();
  tree = await run(domain({ name: 'cart', layers: 'provide,feature,ui,data,model' }), tree);
  tree = await run(
    domain({ name: 'products', layers: 'provide,feature,ui,data,model', deps: 'cart' }),
    tree,
  );
  tree.create(
    'packages/cart/data/replay/replay.service.ts',
    `import { Injectable } from '@angular/core';

/** What a replay adds up to. */
export interface ReplaySummary {
  readonly id: string;
  readonly kills: number;
}

export type ReplayId = string;

@Injectable({ providedIn: 'root' })
export class ReplayService {
  summary(id: ReplayId): ReplaySummary {
    return { id, kills: 0 };
  }
}
`,
  );
  tree.overwrite('packages/cart/data/index.ts', "export * from './replay/replay.service';\n");
  tree.create(
    'packages/cart/ui/score/score-table.ts',
    `import { Component, input } from '@angular/core';
import type { ReplaySummary } from '../../data';

@Component({ selector: 'acme-score-table', template: '' })
export class ScoreTable {
  readonly summary = input.required<ReplaySummary>();
}
`,
  );
  tree.overwrite('packages/cart/ui/index.ts', "export * from './score/score-table';\n");
  tree.create(
    'packages/cart/feature/replay-page/replay-page.ts',
    `import { Component, inject } from "@angular/core";
import { type ReplaySummary, ReplayService } from "../../data";
import { ScoreTable } from "../../ui";

@Component({ selector: 'acme-replay-page', imports: [ScoreTable], template: '' })
export class ReplayPage {
  private readonly replays = inject(ReplayService);
  summary: ReplaySummary = this.replays.summary('1');
}
`,
  );
  tree.create('packages/cart/feature/replay-page/index.ts', "export * from './replay-page';\n");
  tree.overwrite('packages/cart/feature/index.ts', "export * from './replay-page';\n");
  tree.create(
    'packages/products/data/pricing.ts',
    `import type { ReplaySummary } from '@acme/cart/data';

export function price(summary: ReplaySummary): number {
  return summary.kills;
}
`,
  );
  tree.overwrite('packages/products/data/index.ts', "export * from './pricing';\n");
  tree.create(
    'apps/web/src/app/widget.ts',
    `import { ReplayService } from '@acme/cart/data';

export const service = ReplayService;
`,
  );
  return tree;
}

/**
 * An app as it was before Sheriff: home deep-imports files of shared, whose barrel exports only
 * some of them (through `export *` chains and a named re-export).
 */
async function deepImports(): Promise<Tree> {
  const tree = await fakeWorkspace();
  tree.create(
    'apps/web/src/app/shared/index.ts',
    "export * from './a';\nexport { C, type CKind } from './c';\n",
  );
  tree.create('apps/web/src/app/shared/a.ts', "export * from './more';\nexport const A = 1;\n");
  tree.create('apps/web/src/app/shared/more.ts', 'export const More = 2;\n');
  tree.create(
    'apps/web/src/app/shared/b.ts',
    "export const B = 3;\nexport type BKind = 'b';\nexport default B;\n",
  );
  tree.create(
    'apps/web/src/app/shared/c.ts',
    "export const C = 4;\nexport type CKind = 'c';\nexport const NotC = 5;\n",
  );
  tree.create(
    'apps/web/src/app/home/home.ts',
    `import '../shared/b';
import '../shared/more';
import { B } from '../shared/b';
import type { BKind } from '../shared/b';
import Bee from '../shared/b';
import * as bits from '../shared/b';
import { A } from '../shared/a';
import { More } from '../shared/more';
import { C, NotC, type CKind } from '../shared/c';

export const all = [A, B, Bee, bits, C, More, NotC];
export const kinds: [BKind, CKind] = ['b', 'c'];
export const load = () => import('../shared/b');
`,
  );
  tree.create('apps/web/src/app/other.ts', 'export const other = 0;\n');
  return tree;
}

/**
 * A workspace from before the domain packages: an old library (`libs/cart-data`, its entry
 * `src/public-api.ts` behind the path alias `cart-data`), a legacy package outside the three folders,
 * an install inside the library, and the `cart` domain with an empty `data` layer to move it into.
 */
async function oldLibrary(): Promise<Tree> {
  let tree = await fakeWorkspace();
  tree.overwrite(
    'pnpm-workspace.yaml',
    "packages:\n  - 'apps/*'\n  - 'libs/*'\n  - 'packages/*'\n  - 'legacy/*'\n",
  );
  tree.create(
    'libs/cart-data/package.json',
    JSON.stringify({ name: 'cart-data', version: '0.0.1' }),
  );
  tree.create('libs/cart-data/src/public-api.ts', "export * from './lib';\n");
  tree.create('libs/cart-data/src/lib/index.ts', "export * from './cart.store';\n");
  tree.create('libs/cart-data/src/lib/cart.store.ts', 'export class CartStore {}\n');
  tree.create('libs/cart-data/node_modules/cart-data-dep/index.ts', 'export const dep = 1;\n');
  tree.create(
    'legacy/orders/package.json',
    JSON.stringify({ name: 'legacy-orders', version: '0.0.1' }),
  );
  tree.create(
    'legacy/orders/src/orders.ts',
    "import { CartStore } from 'cart-data';\nimport { other } from './other';\n\nexport const orders = [CartStore, other];\n",
  );
  tree.create('legacy/orders/src/other.ts', 'export const other = 0;\n');
  tree.create(
    'apps/web/src/app/cart.routes.ts',
    "export const loadCart = () => import('cart-data').then((m) => m.CartStore);\n",
  );
  tree = await run(domain({ name: 'cart', layers: 'data' }), tree);
  const tsconfig = tree.readText('tsconfig.json');
  tree.overwrite(
    'tsconfig.json',
    tsconfig.replace(
      '"paths": {',
      '"paths": {\n      "cart-data": ["./libs/cart-data/src/public-api.ts"],',
    ),
  );
  return tree;
}

describe('move', () => {
  it('leaves the imports of files the move does not touch as they are', async () => {
    const tree = await deepImports();
    const before = tree.readText('apps/web/src/app/home/home.ts');
    performMove(tree, {
      files: { 'apps/web/src/app/other.ts': 'apps/web/src/app/misc/other.ts' },
      symbols: [],
    });
    expect(tree.readText('apps/web/src/app/home/home.ts')).toBe(before);
  });

  it('rewrites an import of a moved file to the barrel when the barrel exports its names, splitting off the rest', async () => {
    const tree = await deepImports();
    performMove(tree, {
      files: { 'apps/web/src/app/shared/c.ts': 'apps/web/src/app/shared/c/c.ts' },
      symbols: [],
    });
    const home = tree.readText('apps/web/src/app/home/home.ts');
    expect(home).toContain(
      "import { C, type CKind } from '../shared';\nimport { NotC } from '../shared/c/c';",
    );
    // The imports of files that did not move stay as they were.
    expect(home).toContain("import '../shared/b';");
    expect(home).toContain("import { B } from '../shared/b';");
    expect(home).toContain("import { A } from '../shared/a';");
    expect(home).toContain("import { More } from '../shared/more';");
    expect(home).toContain("import('../shared/b')");
  });

  it('moves a symbol to another layer and repoints every importer, splitting statements', async () => {
    const tree = await layered();
    const report = performMove(tree, {
      files: {},
      symbols: [
        {
          name: 'ReplaySummary',
          from: 'packages/cart/data/replay/replay.service.ts',
          to: 'packages/cart/model/replay-summary.ts',
        },
      ],
    });
    const model = tree.readText('packages/cart/model/replay-summary.ts');
    expect(model).toContain('export interface ReplaySummary');
    expect(model).toContain('/** What a replay adds up to. */');
    const service = tree.readText('packages/cart/data/replay/replay.service.ts');
    expect(service).not.toContain('interface ReplaySummary');
    expect(service).toContain("import type { ReplaySummary } from '../../model';");
    expect(tree.readText('packages/cart/model/index.ts')).toContain(
      "export * from './replay-summary';",
    );
    // ui: the type now comes from model, not data.
    expect(tree.readText('packages/cart/ui/score/score-table.ts')).toContain(
      "import type { ReplaySummary } from '../../model';",
    );
    // feature: one import became two, the type modifier kept, double quotes kept.
    const page = tree.readText('packages/cart/feature/replay-page/replay-page.ts');
    expect(page).toContain('import { ReplayService } from "../../data";');
    expect(page).toContain('import type { ReplaySummary } from "../../model";');
    // another package: the entry point changes.
    expect(tree.readText('packages/products/data/pricing.ts')).toContain(
      "import type { ReplaySummary } from '@acme/cart/model';",
    );
    expect(report.violations).toEqual([]);
    expect(report.rewrites.length).toBeGreaterThanOrEqual(3);
  });

  it('moves a folder to another domain, follows the exports and rewrites the entry points', async () => {
    let tree = await layered();
    tree = await run(domain({ name: 'scores', layers: 'ui,model', deps: 'cart' }), tree);
    tree = await run(
      move({ from: 'packages/cart/ui/score', to: 'packages/scores/ui/score' }),
      tree,
    );
    expect(tree.exists('packages/cart/ui/score/score-table.ts')).toBe(false);
    expect(tree.readText('packages/scores/ui/index.ts')).toContain(
      "export * from './score/score-table';",
    );
    expect(tree.readText('packages/cart/ui/index.ts')).not.toContain('score-table');
    // The moved file now imports cart's type by entry point; the page imports scores' ui.
    expect(tree.readText('packages/scores/ui/score/score-table.ts')).toContain(
      "import type { ReplaySummary } from '@acme/cart/data';",
    );
    // Formatted by the workspace's prettier (single quotes), as every changed file is.
    expect(tree.readText('packages/cart/feature/replay-page/replay-page.ts')).toContain(
      "import { ScoreTable } from '@acme/scores/ui';",
    );
  });

  it('keeps the files of a moved sub-module behind its own barrel', async () => {
    let tree = await layered();
    tree = await run(domain({ name: 'scores', layers: 'feature', deps: 'cart' }), tree);
    tree = await run(
      move({
        from: 'packages/cart/feature/replay-page',
        to: 'packages/scores/feature/replay-page',
      }),
      tree,
    );
    expect(tree.readText('packages/scores/feature/replay-page/index.ts')).toBe(
      "export * from './replay-page';\n",
    );
    expect(tree.readText('packages/scores/feature/index.ts')).not.toContain('replay-page');
  });

  it('loads the sources of packages outside the three folders, never those of an install', async () => {
    const tree = await oldLibrary();
    const ws = workspace(tree);
    const tsws = loadTsWorkspace({ tree, ws, packages: workspacePackages(tree, ws) });
    expect(tsws.project.getSourceFile('/legacy/orders/src/orders.ts')).toBeDefined();
    expect(tsws.project.getSourceFile('/libs/cart-data/src/lib/cart.store.ts')).toBeDefined();
    expect(
      tsws.project.getSourceFile('/libs/cart-data/node_modules/cart-data-dep/index.ts'),
    ).toBeUndefined();
  });

  it('moves an old library into a layer and repoints its path-alias imports, dynamic ones and legacy ones too', async () => {
    const tree = await oldLibrary();
    const plan = planFromOptions(tree, {
      from: 'libs/cart-data/src/lib',
      to: 'packages/cart/data',
    });
    performMove(tree, {
      files: {
        ...plan.files,
        'libs/cart-data/src/public-api.ts': 'packages/cart/data/public-api.ts',
      },
      symbols: [],
    });
    // The generated empty barrel gave way to the library's own.
    expect(tree.readText('packages/cart/data/index.ts')).toBe("export * from './cart.store';\n");
    expect(tree.exists('packages/cart/data/cart.store.ts')).toBe(true);
    expect(tree.readText('legacy/orders/src/orders.ts')).toBe(
      "import { CartStore } from '@acme/cart/data';\nimport { other } from './other';\n\nexport const orders = [CartStore, other];\n",
    );
    expect(tree.readText('apps/web/src/app/cart.routes.ts')).toContain("import('@acme/cart/data')");
  });

  it('never routes a value import through a barrel that loads the importer', async () => {
    const tree = await oldLibrary();
    // items/ is a sub-module; its store extends a base class that sits in the layer's own module,
    // whose barrel re-exports items/.
    tree.overwrite(
      'libs/cart-data/src/lib/index.ts',
      "export * from './cart.store';\nexport * from './store-base';\nexport * from './items';\n",
    );
    tree.create('libs/cart-data/src/lib/store-base.ts', 'export class StoreBase {}\n');
    tree.create('libs/cart-data/src/lib/items/index.ts', "export * from './item.store';\n");
    tree.create(
      'libs/cart-data/src/lib/items/item.store.ts',
      "import { StoreBase } from '../store-base';\nimport type { CartStore } from '../cart.store';\n\nexport class ItemStore extends StoreBase {\n  cart?: CartStore;\n}\n",
    );
    const plan = planFromOptions(tree, {
      from: 'libs/cart-data/src/lib',
      to: 'packages/cart/data',
    });
    performMove(tree, { files: plan.files, symbols: [] });
    const store = tree.readText('packages/cart/data/items/item.store.ts');
    // The value import names its file; the type import may use the barrel (erased at run time).
    expect(store).toContain("import { StoreBase } from '../store-base';");
    expect(store).toContain("import type { CartStore } from '..';");
  });

  it('never routes a value import through a barrel that loads the importer by importing it', async () => {
    const tree = await oldLibrary();
    // The barrel does not re-export items/; it re-exports a view that imports the store.
    tree.overwrite(
      'libs/cart-data/src/lib/index.ts',
      "export * from './cart.store';\nexport * from './store-base';\nexport * from './cart-view';\n",
    );
    tree.create('libs/cart-data/src/lib/store-base.ts', 'export class StoreBase {}\n');
    tree.create(
      'libs/cart-data/src/lib/cart-view.ts',
      "import { ItemStore } from './items';\n\nexport const view = ItemStore;\n",
    );
    tree.create('libs/cart-data/src/lib/items/index.ts', "export * from './item.store';\n");
    tree.create(
      'libs/cart-data/src/lib/items/item.store.ts',
      "import { StoreBase } from '../store-base';\n\nexport class ItemStore extends StoreBase {}\n",
    );
    const plan = planFromOptions(tree, {
      from: 'libs/cart-data/src/lib',
      to: 'packages/cart/data',
    });
    performMove(tree, { files: plan.files, symbols: [] });
    expect(tree.readText('packages/cart/data/items/item.store.ts')).toContain(
      "import { StoreBase } from '../store-base';",
    );
  });

  it('repoints re-exports, and imports of a library moved below a layer to its sub-module barrel', async () => {
    const tree = await oldLibrary();
    // A second old library, moved into a folder of the layer, not onto it.
    tree.create(
      'libs/cart-extras/package.json',
      JSON.stringify({ name: 'cart-extras', version: '0.0.1' }),
    );
    tree.create('libs/cart-extras/src/public-api.ts', "export * from './lib';\n");
    tree.create(
      'libs/cart-extras/src/lib/index.ts',
      "export { CartStore } from 'cart-data';\nexport * from './extra';\n",
    );
    tree.create('libs/cart-extras/src/lib/extra.ts', 'export const extra = 1;\n');
    tree.create(
      'legacy/orders/src/reexports.ts',
      "export { CartStore } from 'cart-data';\nexport * from 'cart-extras';\n",
    );
    tree.create(
      'apps/web/src/app/extras.ts',
      "import { extra } from 'cart-extras';\n\nexport const value = extra;\n",
    );
    tree.overwrite(
      'tsconfig.json',
      tree
        .readText('tsconfig.json')
        .replace(
          '"paths": {',
          '"paths": {\n      "cart-extras": ["./libs/cart-extras/src/public-api.ts"],',
        ),
    );
    const data = planFromOptions(tree, {
      from: 'libs/cart-data/src/lib',
      to: 'packages/cart/data',
    });
    performMove(tree, {
      files: {
        ...data.files,
        'libs/cart-data/src/public-api.ts': 'packages/cart/data/public-api.ts',
        'libs/cart-extras/src/lib/index.ts': 'packages/cart/data/extras/index.ts',
        'libs/cart-extras/src/lib/extra.ts': 'packages/cart/data/extras/extra.ts',
        'libs/cart-extras/src/public-api.ts': 'packages/cart/data/extras/public-api.ts',
      },
      symbols: [],
    });
    // Inside the package: the layer's barrel, kept although it points outside the sub-module.
    expect(tree.readText('packages/cart/data/extras/index.ts')).toBe(
      "export { CartStore } from '..';\nexport * from './extra';\n",
    );
    expect(tree.readText('legacy/orders/src/reexports.ts')).toBe(
      "export { CartStore } from '@acme/cart/data';\nexport * from '@acme/cart/data/extras';\n",
    );
    expect(tree.readText('apps/web/src/app/extras.ts')).toContain(
      "import { extra } from '@acme/cart/data/extras';",
    );
  });

  it('splits a library across layers, each name imported from where it is declared', async () => {
    const tree = await oldLibrary();
    // cart-data's entry and barrel stay in data; its store moves to a feature sub-module. The
    // manifest lists the entry (which re-exports every name) after the store.
    tree.overwrite(
      'libs/cart-data/src/lib/index.ts',
      "export * from './cart.store';\nexport * from './cart.token';\n",
    );
    tree.create('libs/cart-data/src/lib/cart.token.ts', "export const CART_TOKEN = 'cart';\n");
    tree.overwrite(
      'legacy/orders/src/orders.ts',
      "import { CartStore, CART_TOKEN } from 'cart-data';\n\nexport const orders = [CartStore, CART_TOKEN];\n",
    );
    tree.create('packages/cart/feature/index.ts', 'export {};\n');
    tree.create('packages/cart/feature/cart-page/index.ts', "export * from './cart.store';\n");
    performMove(tree, {
      files: {
        'libs/cart-data/src/lib/cart.store.ts': 'packages/cart/feature/cart-page/cart.store.ts',
        'libs/cart-data/src/lib/cart.token.ts': 'packages/cart/data/cart.token.ts',
        'libs/cart-data/src/lib/index.ts': 'packages/cart/data/index.ts',
        'libs/cart-data/src/public-api.ts': 'packages/cart/data/public-api.ts',
      },
      symbols: [],
    });
    const orders = tree.readText('legacy/orders/src/orders.ts');
    expect(orders).toContain("import { CartStore } from '@acme/cart/feature/cart-page';");
    expect(orders).toContain("import { CART_TOKEN } from '@acme/cart/data';");
  });

  it('imports a name no barrel exports through the package alias, never a relative path into another package', async () => {
    const tree = await oldLibrary();
    // The library's barrel exports the store, not the view; a file left behind and the legacy
    // package deep-import the view.
    tree.create('libs/cart-data/src/lib/cart.view.ts', 'export class CartView {}\n');
    tree.create(
      'libs/cart-data/src/left/uses-view.ts',
      "import { CartView } from '../lib/cart.view';\n\nexport const view = CartView;\n",
    );
    tree.create(
      'legacy/orders/src/view.ts',
      "import { CartView } from '../../../libs/cart-data/src/lib/cart.view';\n\nexport const view = CartView;\n",
    );
    const plan = planFromOptions(tree, {
      from: 'libs/cart-data/src/lib',
      to: 'packages/cart/data',
    });
    performMove(tree, { files: plan.files, symbols: [] });
    expect(tree.readText('libs/cart-data/src/left/uses-view.ts')).toContain(
      "import { CartView } from '@acme/cart/data/cart.view';",
    );
    expect(tree.readText('legacy/orders/src/view.ts')).toContain(
      "import { CartView } from '@acme/cart/data/cart.view';",
    );
  });

  it('refuses a target that exists and is more than an empty barrel', async () => {
    const tree = await oldLibrary();
    tree.overwrite('packages/cart/data/index.ts', 'export const x = 1;\n');
    expect(() =>
      planFromOptions(tree, { from: 'libs/cart-data/src/lib', to: 'packages/cart/data' }),
    ).toThrow(/already exists/);
  });

  it('reports what the rules still forbid after a move', async () => {
    const tree = await layered();
    // A ui file that imports a service from data breaks the layer rule.
    const report = performMove(tree, {
      files: {
        'packages/cart/feature/replay-page/replay-page.ts':
          'packages/cart/ui/replay-page/replay-page.ts',
      },
      symbols: [],
    });
    expect(report.violations.map((v) => v.message)).toEqual([
      expect.stringMatching(/replay-page\.ts: '\.\.\/\.\.\/data' .* ui may not import data/),
    ]);
  });

  it('refuses a missing source and a target that exists', async () => {
    const tree = await layered();
    await expect(
      run(move({ from: 'packages/cart/nope.ts', to: 'packages/cart/ui/nope.ts' }), tree),
    ).rejects.toThrow(/does not exist/);
    await expect(
      run(
        move({
          from: 'packages/cart/ui/score/score-table.ts',
          to: 'packages/cart/data/replay/replay.service.ts',
        }),
        tree,
      ),
    ).rejects.toThrow(/already exists/);
  });
});

describe('extract-domain', () => {
  it('moves an app folder into a new domain and repoints the app', async () => {
    let tree = await fakeWorkspace();
    tree.create(
      'apps/web/src/app/orders/orders-page.ts',
      `import { Component } from '@angular/core';
import { OrdersService } from './orders.service';

@Component({ selector: 'acme-orders-page', template: '' })
export class OrdersPage {
  constructor(readonly orders: OrdersService) {}
}
`,
    );
    tree.create(
      'apps/web/src/app/orders/orders.service.ts',
      `import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class OrdersService {}
`,
    );
    tree.overwrite(
      'apps/web/src/app/app.routes.ts',
      `import type { Routes } from '@angular/router';
import { OrdersPage } from './orders/orders-page';

export const routes: Routes = [{ path: 'orders', component: OrdersPage }];
`,
    );
    tree = await run(extractDomain({ name: 'orders', from: 'apps/web/src/app/orders' }), tree);
    expect(tree.exists('apps/web/src/app/orders/orders-page.ts')).toBe(false);
    expect(tree.readText('packages/orders/feature/orders-page.ts')).toContain(
      "import { OrdersService } from './orders.service';",
    );
    expect(tree.readText('packages/orders/feature/index.ts')).toBe(
      "export * from './orders-page';\nexport * from './orders.service';\n",
    );
    expect(tree.readText('apps/web/src/app/app.routes.ts')).toContain(
      "import { OrdersPage } from '@acme/orders/feature';",
    );
    expect(tree.readText('sheriff.config.ts')).toContain("orders: ['feature']");
  });

  it('exports a moved sub-module through its barrel', async () => {
    let tree = await fakeWorkspace();
    tree.create(
      'apps/web/src/app/orders/history/history-page.ts',
      `import { Component } from '@angular/core';

@Component({ selector: 'acme-history-page', template: '' })
export class HistoryPage {}
`,
    );
    tree.create('apps/web/src/app/orders/history/index.ts', "export * from './history-page';\n");
    tree = await run(extractDomain({ name: 'orders', from: 'apps/web/src/app/orders' }), tree);
    expect(tree.readText('packages/orders/feature/index.ts')).toBe("export * from './history';\n");
  });

  it('exports a nested sub-module through its own barrel, never its files', async () => {
    let tree = await fakeWorkspace();
    tree.create(
      'apps/web/src/app/orders/pages/summary/summary.ts',
      `import { Component } from '@angular/core';

@Component({ selector: 'acme-summary', template: '' })
export class Summary {}
`,
    );
    tree.create('apps/web/src/app/orders/pages/summary/index.ts', "export * from './summary';\n");
    tree.overwrite(
      'apps/web/src/app/app.routes.ts',
      `import type { Routes } from '@angular/router';
import { Summary } from './orders/pages/summary';

export const routes: Routes = [{ path: 'summary', component: Summary }];
`,
    );
    tree = await run(extractDomain({ name: 'orders', from: 'apps/web/src/app/orders' }), tree);
    expect(tree.readText('packages/orders/feature/index.ts')).toBe(
      "export * from './pages/summary';\n",
    );
    expect(tree.readText('packages/orders/feature/pages/summary/index.ts')).toBe(
      "export * from './summary';\n",
    );
    expect(tree.readText('apps/web/src/app/app.routes.ts')).toContain(
      "import { Summary } from '@acme/orders/feature';",
    );
  });

  it('exports a file in a plain folder of a sub-module through the sub-module', async () => {
    let tree = await fakeWorkspace();
    tree.create(
      'apps/web/src/app/orders/pages/summary/summary.ts',
      `import { Component } from '@angular/core';

@Component({ selector: 'acme-summary', template: '' })
export class Summary {}
`,
    );
    tree.create('apps/web/src/app/orders/pages/index.ts', "export * from './summary/summary';\n");
    tree = await run(extractDomain({ name: 'orders', from: 'apps/web/src/app/orders' }), tree);
    expect(tree.readText('packages/orders/feature/index.ts')).toBe("export * from './pages';\n");
  });
});
