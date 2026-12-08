#!/usr/bin/env node
/**
 * `dotnet-schematics <schematic> [<arg>...] [--<option> <value>...] [--dry-run]`
 *
 * Runs a schematic of the collection in the current folder, the workspace root. Positional
 * arguments fill the options the schematic's schema takes from argv (`init Acme.Orders`);
 * `--root-namespace Acme.Orders` and `--root-namespace=Acme.Orders` set an option by name.
 */
import { runCli } from '@cpdevtools/schematics-kit';
import { join } from 'node:path';

void runCli({ name: 'dotnet-schematics', collection: join(__dirname, 'collection.json') }).then(
  (code) => (process.exitCode = code),
);
