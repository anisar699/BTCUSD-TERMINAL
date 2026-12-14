# Restore the pre-Quantum terminal

The public btcusd-terminal Worker served version `85182d04-d08f-4cd3-bb34-d959da9c1098` at 100% before Quantum. The matching GitHub tag is `rollback/pre-quantum-7e7c48c` on commit `7e7c48c7c917de65201e7b2ca5bec81dd5a752e5`. Its terminal bundle was terminal-B3Z6PcX7.js.

If requested, use Workers deployment rollback to that version when retained and compatible with current bindings. For a durable source rollback, revert the Quantum release commit on cloudflare-staging, test, and deploy with the existing guest build trigger. Preserve later unrelated commits. Verify /terminal and /demo. No migrations, database restore, payment changes or force push are needed.

The first Cyber Quantum release is also retained at tag `rollback/quantum-v1-2004f14`, Worker version `5a3e4ec4-48cc-4cb9-8578-ab4a878949b0`. Reverting only the visual polish restores this first Quantum release. Use the pre-Quantum tag above to return to the original design.

Cyber Quantum V2 is saved as `rollback/quantum-v2-de64b9c` on `de64b9cb2fd4f5a190184b3e849972b9415e987e`, Worker version `805c2877-850a-4af4-af59-eb7d450041ec`. This is the default target if asked to return from Obsidian Gold to Quantum. Revert the Obsidian release on the deployment branch, preserving subsequent changes, or use the retained Worker version for immediate rollback. Release tags identify the full source trees, including dependencies and assets.

Obsidian Gold v1 uses the release tag `design/obsidian-gold-v1`. Each subsequent design should have its own immutable Git tag after testing. Before changing a live design, record the active Cloudflare version and the exact source tag. Keep the tags even after a rollback. No account or payment data belongs in the source backup.

Obsidian Gold v1 was live at Worker version `f3bcd5ce-00d7-42e5-b4d6-59c925073f16` on commit `b1ca6bed7c849a4af647105d9ac73e3109e93db2`. To restore just the previous homepage and branding, revert the commit tagged `design/obsidian-gold-v2` on cloudflare-staging. Run tests and the guest build, then deploy and check /, /guide, /legal, /terminal and /demo. To return fully to Quantum, revert v2 first and then v1.

Before Binance order flow and perpetual metrics the live Worker was `ae129cc9-3191-425a-9729-77c90bba6a9a` on `design/obsidian-gold-v2` (73c85c4). Revert the commit tagged `release/binance-flow-v1` for a source rollback, then test and run the guest build. No schema or binding change is needed.

Before Flow lab, `release/binance-flow-v1` (98a4a30) was deployed at Worker version `15bfe40e-01d4-4f67-805d-41a6c3ea0bf3`. Revert the change tagged `release/flow-lab-v1` to restore phases 1 and 2. Test and deploy the guest build. No migration or account changes are involved.

Before Binance confirmation research, the live Worker was `3e2c5589-8bcd-4a7f-aeb6-d91b9cdcf86e` at tag `release/flow-lab-v1` (48afa2c). Revert the commit tagged `release/confirmation-v1`, run tests and deploy the guest build for a source rollback. No schema, account, payment or journal changes are needed.
