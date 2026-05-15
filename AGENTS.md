<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Deployment Rules

After every `vercel --prod --yes` command, verify the deployment succeeded before reporting done:

1. Check the output contains `"readyState": "READY"` or `Production: https://... [Ns]` with no error.
2. If the output contains `"readyState": "ERROR"` or `Build Failed`, fetch the build logs immediately:

```bash
# List recent deployments to find the failed one
vercel list mangastudio-v0

# Get the error from the failed deployment's events
vercel api "/v2/deployments/<dpl_id>/events" | grep -E "error|Error|Module not found|Type error|Cannot"
```

3. Fix the root cause, commit, push, and redeploy — do not stop at "it works locally".

## Common deploy failures seen in this project

- **`Module not found: Can't resolve '@some/package'`** — package was installed locally with `npm install` but not saved to `package.json`. Fix: `npm install <package> --save` then commit `package.json` + `package-lock.json`.
- **Turbopack build error on dynamic imports** — use explicit static named imports (see `src/stages/index.ts`).
