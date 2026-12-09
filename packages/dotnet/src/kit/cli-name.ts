import { commandName } from '@cpdevtools/schematics-kit';

/**
 * The command to name in messages: `dotnet-schematics`, or the command running these schematics
 * through a collection that extends them (`acme-schematics init`).
 */
export function cliName(): string {
  return commandName('dotnet-schematics');
}
