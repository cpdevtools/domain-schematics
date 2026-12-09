import { chain, type Rule, type Tree } from '@angular-devkit/schematics';
import {
  addWorkspaceDependency,
  assertUsesAllowed,
  domainMayUse,
  domainPackage,
  editSheriffConfig,
  readSheriffConfig,
  syncSpecClosure,
  SchematicsException,
  type WorkspacePackage,
} from '../../kit';
import { domainContext, format, type DomainContext } from '../common';

export interface UsesOptions {
  domain: string;
  uses: string;
}

/** Adds a domain to another's `uses` line, after checking it makes no cycle. */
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
 * Declares that a domain uses another, refused when the rules forbid it: the `uses` line, the
 * dependency, and the spec `paths` of every domain whose closure grew.
 */
export function declareUse(tree: Tree, ctx: DomainContext, to: string): void {
  const target = usedDomain(ctx, to);
  assertUsesAllowed(readSheriffConfig(tree, ctx.ws), ctx.domain, to);
  editSheriffConfig(tree, ctx.ws, (c) => c.addUses(ctx.domain, to));
  addDomainDependency(tree, ctx, target);
}

/**
 * Lets a domain import another, for code about to: a shared domain or a declared use needs only
 * the dependency; anything else is declared as `declareUse` does, or refused.
 */
export function ensureUse(tree: Tree, ctx: DomainContext, to: string): void {
  const target = usedDomain(ctx, to);
  if (domainMayUse(readSheriffConfig(tree, ctx.ws), ctx.domain, to)) {
    addDomainDependency(tree, ctx, target);
  } else {
    declareUse(tree, ctx, to);
  }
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
