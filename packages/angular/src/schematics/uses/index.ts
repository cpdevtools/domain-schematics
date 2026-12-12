import { chain, type Rule, type Tree } from '@angular-devkit/schematics';
import {
  addWorkspaceDependency,
  assertUsesAllowed,
  domainMayUse,
  domainPackage,
  readDomainRules,
  syncSpecClosure,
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

/**
 * Makes a domain depend on another, refused when the rules forbid it: the dependency, and the
 * spec `paths` of every domain whose closure grew.
 */
export function declareUse(tree: Tree, ctx: DomainContext, to: string): void {
  const target = usedDomain(ctx, to);
  assertUsesAllowed(readDomainRules(tree, ctx.ws), ctx.domain, to);
  addDomainDependency(tree, ctx, target);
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

function addDomainDependency(tree: Tree, ctx: DomainContext, target: WorkspacePackage): void {
  addWorkspaceDependency(tree, ctx.dir, target.name);
  // The closure of every domain that depends on this one grew with it.
  for (const pkg of ctx.packages) {
    if (pkg.kind === 'domain' && tree.exists(`${pkg.dir}/tsconfig.spec.json`))
      syncSpecClosure(tree, ctx.ws, pkg);
  }
}
