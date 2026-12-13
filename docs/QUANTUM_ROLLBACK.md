# Restore the pre-Quantum terminal

The public btcusd-terminal Worker served version `85182d04-d08f-4cd3-bb34-d959da9c1098` at 100% before Quantum. The matching GitHub tag is `rollback/pre-quantum-7e7c48c` on commit `7e7c48c7c917de65201e7b2ca5bec81dd5a752e5`. Its terminal bundle was terminal-B3Z6PcX7.js.

If requested, use Workers deployment rollback to that version when retained and compatible with current bindings. For a durable source rollback, revert the Quantum release commit on cloudflare-staging, test, and deploy with the existing guest build trigger. Preserve later unrelated commits. Verify /terminal and /demo. No migrations, database restore, payment changes or force push are needed.
