import { chain, type Rule, type SchematicContext, type Tree } from '@angular-devkit/schematics';
import {
  addWorkspaceDependency,
  domainPackage,
  openSheriffConfig,
  syncSpecClosure,
  workspace,
  workspacePackages,
} from '../../kit';
import { format } from '../../schematics/common';

/**
 * 0.1.2-alpha.31: which domain uses which is the domains' `package.json` dependencies, no longer a
 * `uses` table in `sheriff.config.ts`. Each pair of the table gets its dependency if it lacks one,
 * then the table goes and `domainRules` is given the packages folder instead.
 */
export function domainRulesFromDependencies(): Rule {
  return chain([
    (tree: Tree, context: SchematicContext) => {
      const ws = workspace(tree);
      if (!tree.exists(ws.sheriffConfig)) return;
      const editor = openSheriffConfig(tree, ws);
      const packages = workspacePackages(tree, ws);
      const added: string[] = [];
      for (const [from, uses] of Object.entries(editor.legacyUses())) {
        const pkg = domainPackage(packages, from);
        for (const to of uses) {
          const target = domainPackage(packages, to);
          if (!pkg || !target) {
            context.logger.warn(`uses: ${from} → ${to} names no domain package; dropped.`);
            continue;
          }
          const declared =
            pkg.packageJson.dependencies?.[target.name] ??
            pkg.packageJson.peerDependencies?.[target.name];
          if (declared) continue;
          addWorkspaceDependency(tree, pkg.dir, target.name);
          added.push(`${pkg.name} → ${target.name}`);
        }
      }
      editor.dropUsesTable(ws.packages);
      if (editor.dirty) tree.overwrite(ws.sheriffConfig, editor.text);

      if (added.length > 0) {
        for (const pkg of workspacePackages(tree, ws)) {
          if (pkg.kind === 'domain' && tree.exists(`${pkg.dir}/tsconfig.spec.json`)) {
            syncSpecClosure(tree, ws, pkg);
          }
        }
        context.logger.info(
          `Dependencies the uses table had and package.json lacked, now added:\n  ${added.join('\n  ')}`,
        );
      }
      context.logger.info(
        'An import of a shared domain now needs its dependency too: `check.boundaries` names any that lack one.',
      );
    },
    format(),
  ]);
}

export default domainRulesFromDependencies;
