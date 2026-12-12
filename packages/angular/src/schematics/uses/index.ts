import { chain, type Rule, type Tree } from '@angular-devkit/schematics';
import {
  addWorkspaceDependency,
  assertUsesAllowed,
  domainMayUse,
  domainPackage,
  readDomainRules,
  SchematicsException,
  type WorkspacePackage,
} from '../../kit';
import { domainContext, format, type DomainContext } from '../common';

export interface UsesOptions {
  domain: string;
  uses: string;
}

/**
 * Makes a domain depend on another (its `package.json` dependency, which is what Sheriff's domain
 * rule reads), after checking the rules allow it: no cycle, and a shared domain never uses a
 * business one.
 */
export function uses(options: UsesOptions): Rule {
  return chain([
    (tree: Tree) => {
      declareUse(tree, domainContext(tree, options.domain), options.uses);
    },
    format(),
  ]);
}

export default uses;

/** Makes a domain depend on another (its `package.json` dependency), refused when the rules forbid it. */
export function declareUse(tree: Tree, ctx: DomainContext, to: string): void {
  const target = usedDomain(ctx, to);
  assertUsesAllowed(readDomainRules(tree, ctx.ws), ctx.domain, to);
  addWorkspaceDependency(tree, ctx.dir, target.name);
}

/**
 * Lets a domain import another, for code about to: nothing to do when it already depends on it;
 * otherwise the dependency is added as `declareUse` does, or refused.
 */
export function ensureUse(tree: Tree, ctx: DomainContext, to: string): void {
  usedDomain(ctx, to);
  if (domainMayUse(readDomainRules(tree, ctx.ws), ctx.domain, to)) return;
  declareUse(tree, ctx, to);
}

function usedDomain(ctx: DomainContext, to: string): WorkspacePackage {
  const target = domainPackage(ctx.packages, to);
  if (!target) throw new SchematicsException(`No domain "${to}" to use.`);
  return target;
}
